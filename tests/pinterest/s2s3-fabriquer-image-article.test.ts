/**
 * S2s-3 : fabrique l'image d'épingle d'un article (rendu 1000 × 1500, S2s-2), la range comme une image d'épingle
 * déposée (clé « /epingle/ », fiche Fichier prête avec empreinte) pour que l'import existant la lise. Aucun appel réel.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { Fichier } from "@/domaine/types";
import type { CanalPublication, DemandeRendu, EtatRendu, ServiceRendu } from "@/fournisseurs/types";
import type { DepsImageArticle } from "@/services/epingles/fabriquer-image-article";
import type { EntreeImageArticle } from "@/services/epingles/rendu-image-article";
import type { DepsLot } from "@/services/epingles/import-lot";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { sousVerrou } = await import("@/services/_commun");
const { analyserLot } = await import("@/services/epingles/import-lot");
const { EPINGLE_OCTETS_ENTETE } = await import("@/domaine/epingles/image");
const { NOM_IMAGE_EPINGLE } = await import("@/domaine/epingles/format-lot");
const {
  cleImageArticle,
  empreinteImageArticle,
  fabriquerImageArticle,
  idFichierImageArticle,
  ligneLotImageArticle,
  nomImageArticle,
} = await import("@/services/epingles/fabriquer-image-article");

/* --- Recopie des aides de tests/pinterest/pr6-import-lot.test.ts --- */
function png(l: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, l);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

const COMPTE = "compte-pin";
const CANAUX: CanalPublication[] = [
  { id: `${COMPTE}:pin:111`, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false },
  { id: `${COMPTE}:pin:333`, organisationId: "zernio", nom: "Compte · Guides", service: "pinterest", genre: "tableau", deconnecte: false },
];
const json = (...l: unknown[]) => JSON.stringify({ version: 1, epingles: l });
const saisie = (j: string, p: Record<string, unknown> = {}) => ({ json: j, compte: COMPTE, jourDepart: "2099-01-05", heures: ["08:30", "12:30", "17:30", "21:00"], ...p });

const entree: EntreeImageArticle = { titre: "Gagner une heure par jour sur vos devis", pied: "axion-ia.com" };

/* --- Faux stockage (Map cle → octets) et faux service de rendu --- */
interface OptionsContexte {
  renduLargeur?: number;
  renduHauteur?: number;
  mesures?: Record<string, number>;
  etat?: "termine" | "echec";
  confirmer?: (cle: string) => Promise<{ ok: boolean; sha256?: string; taille?: number }>;
  avecUrlDepot?: boolean;
  assurer?: (f: Fichier) => Promise<Fichier>;
}

function contexte(options: OptionsContexte = {}) {
  const objets = new Map<string, Uint8Array>();
  const largeur = options.renduLargeur ?? 1000;
  const hauteur = options.renduHauteur ?? 1500;

  const soumettre = vi.fn(async (demande: DemandeRendu) => {
    objets.set(demande.sortie.cle, png(largeur, hauteur));
    return { idRendu: demande.idRendu };
  });

  const etat = vi.fn(async (): Promise<EtatRendu> => {
    if (options.etat === "echec") return { statut: "echec", erreur: { code: "refuse", reessayable: false, message: "Le rendu a échoué." } };
    return { statut: "termine", sortieCle: "", mesures: options.mesures ?? { largeur: 1000, hauteur: 1500 } };
  });

  const rendu: ServiceRendu = { soumettre, etat };

  const stockage: DepsImageArticle["stockage"] = {
    urlDepotDuree: options.avecUrlDepot === false ? undefined : async (cle: string) => `https://depot.test/${cle}`,
    lireDebut: async (cle: string) => objets.get(cle) ?? new Uint8Array(),
    confirmerDepot:
      options.confirmer ??
      (async (cle: string) => {
        const octets = objets.get(cle);
        return octets ? { ok: true, taille: octets.length, sha256: createHash("sha256").update(octets).digest("hex") } : { ok: false };
      }),
  };

  const assurer = options.assurer ?? vi.fn(async (f: Fichier) => ({ ...f, sha256: f.sha256 ?? "a".repeat(64) }));

  const deps = (): DepsImageArticle => ({
    rendu: () => rendu,
    stockage,
    fichiers: depots().fichiers,
    assurerEmpreinte: assurer,
    verrou: sousVerrou,
    maintenant: () => "2098-12-01T08:00:00.000Z",
    segment: "dev",
    attendre: async () => {},
    horloge: () => 0,
  });

  return { objets, soumettre, etat, assurer, deps };
}

/** Dépendances de l'import, avec `image` qui recopie EXACTEMENT la recherche d'actions.ts (lignes 40-46). */
function depsLot(objets: Map<string, Uint8Array>): DepsLot {
  const d = depots();
  const lireDebut = async (cle: string, octets: number) => (objets.get(cle) ?? new Uint8Array()).slice(0, octets);
  return {
    maintenant: () => "2098-12-01T08:00:00.000Z",
    domaineSite: async () => "axion-ia.com",
    canaux: async () => CANAUX,
    heuresCadence: async () => ({ heures: ["08:30", "12:30", "17:30", "21:00"], ecartMinMinutes: 210 }),
    image: async (nom: string) => {
      const [f] = (await d.fichiers.lister((x) => x.nom === nom && x.statut === "pret" && x.cleStockage.includes("/epingle/"))).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
      if (!f || !f.sha256) return null;
      return { cle: f.cleStockage, debut: await lireDebut(f.cleStockage, EPINGLE_OCTETS_ENTETE), taille: f.taille, sha256: f.sha256 };
    },
    verrou: sousVerrou,
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}

let fetchAppele: ReturnType<typeof vi.fn>;

beforeEach(() => {
  reinitialiserDepots();
  fetchAppele = vi.fn(() => Promise.reject(new Error("aucun appel réel dans ce test")));
  vi.stubGlobal("fetch", fetchAppele);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("S2s-3 · fabrication de l'image d'épingle d'article", () => {
  it("cas nominal : un rendu, fiche prête, clé /epingle/, nom conforme, empreinte, origine fabrication", async () => {
    const { deps, soumettre } = contexte();
    const r = await fabriquerImageArticle(entree, deps());
    expect(soumettre).toHaveBeenCalledTimes(1);
    const emp = empreinteImageArticle(entree);
    expect(r).toEqual({ nom: nomImageArticle(emp), fichierId: idFichierImageArticle(emp), prete: true, deja: false });

    const fiche = await depots().fichiers.obtenir(r.fichierId);
    expect(fiche?.statut).toBe("pret");
    expect(fiche?.cleStockage).toBe(cleImageArticle("dev", emp));
    expect(fiche?.cleStockage).toContain("/epingle/");
    expect(fiche?.nom).toMatch(NOM_IMAGE_EPINGLE);
    expect(fiche?.sha256).toBeTruthy();
    expect(fiche?.origine).toBe("fabrication");
    expect(fiche?.largeur).toBe(1000);
    expect(fiche?.hauteur).toBe(1500);
  });

  it("bout en bout à blanc : l'import existant lit l'image fabriquée, la ligne est « prête », rien n'est écrit", async () => {
    const { deps, objets } = contexte();
    const nom = (await fabriquerImageArticle(entree, deps())).nom;
    const ligne = ligneLotImageArticle(
      { titre: entree.titre, description: "Une méthode simple à appliquer", url: "https://axion-ia.com/article", tableau: "Idées", texteAlternatif: "Une astuce pour vos devis", contenuIA: false },
      nom,
    );
    const rapport = await analyserLot(depsLot(objets), saisie(json(ligne)));
    expect(rapport.ok).toBe(true);
    expect(rapport.lignes[0].statut).toBe("pret");
    expect(rapport.lignes[0].raisons).toEqual([]);
    expect(rapport.imagesAttendues).toEqual([]);
    expect(await depots().visuels.lister()).toHaveLength(0);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(0);
  });

  it("rejeu : même texte → même nom et même fiche, aucun rendu de plus", async () => {
    const { deps, soumettre } = contexte();
    const premier = await fabriquerImageArticle(entree, deps());
    const second = await fabriquerImageArticle(entree, deps());
    expect(second).toEqual({ nom: premier.nom, fichierId: premier.fichierId, prete: true, deja: true });
    expect(soumettre).toHaveBeenCalledTimes(1);
  });

  it("l'identifiant de rendu passé à soumettre contient le début de l'empreinte (jamais une constante)", async () => {
    const { deps, soumettre } = contexte();
    await fabriquerImageArticle(entree, deps());
    const emp = empreinteImageArticle(entree);
    const demande = soumettre.mock.calls[0][0];
    expect(demande.idRendu).toContain(emp.slice(0, 24));
  });

  it("un autre titre → nom et clé différents, deux fiches, l'ancienne intacte", async () => {
    const { deps, soumettre } = contexte();
    const premier = await fabriquerImageArticle(entree, deps());
    const autre: EntreeImageArticle = { titre: "Préparer un chantier sans mauvaise surprise", pied: "axion-ia.com" };
    const second = await fabriquerImageArticle(autre, deps());

    const empPremier = empreinteImageArticle(entree);
    const empAutre = empreinteImageArticle(autre);
    expect(second.nom).toBe(nomImageArticle(empAutre));
    expect(second.nom).not.toBe(premier.nom);
    expect(second.fichierId).not.toBe(premier.fichierId);
    expect(soumettre).toHaveBeenCalledTimes(2);

    const fiches = await depots().fichiers.lister((f) => f.nom.startsWith("article-"));
    expect(fiches).toHaveLength(2);
    const nouvelle = await depots().fichiers.obtenir(second.fichierId);
    expect(nouvelle?.cleStockage).toBe(cleImageArticle("dev", empAutre));
    expect(nouvelle?.cleStockage).not.toBe(cleImageArticle("dev", empPremier));

    const ancienne = await depots().fichiers.obtenir(premier.fichierId);
    expect(ancienne?.statut).toBe("pret");
    expect(ancienne?.nom).toBe(nomImageArticle(empPremier));
    expect(ancienne?.cleStockage).toBe(cleImageArticle("dev", empPremier));
    expect(ancienne?.sha256).toBeTruthy();
  });

  it("fiche existante hors « pret » avec empreinte → prete: false (l'import ne la lirait pas)", async () => {
    const { deps } = contexte();
    const emp = empreinteImageArticle(entree);
    const id = idFichierImageArticle(emp);
    await depots().fichiers.enregistrer({
      id,
      cleStockage: cleImageArticle("dev", emp),
      nom: nomImageArticle(emp),
      mime: "image/png",
      taille: 33,
      largeur: 1000,
      hauteur: 1500,
      sha256: "b".repeat(64),
      origine: "fabrication",
      statut: "en_attente",
      creeLe: "2098-12-01T08:00:00.000Z",
      modifieLe: "2098-12-01T08:00:00.000Z",
    });
    const r = await fabriquerImageArticle(entree, deps());
    expect(r.fichierId).toBe(id);
    expect(r.prete).toBe(false);
    const relue = await depots().fichiers.obtenir(id);
    expect(relue?.statut).toBe("en_attente");
  });

  it("concurrence : deux appels simultanés → un seul rendu, une seule fiche", async () => {
    const { deps, soumettre } = contexte();
    const [a, b] = await Promise.all([fabriquerImageArticle(entree, deps()), fabriquerImageArticle(entree, deps())]);
    expect(soumettre).toHaveBeenCalledTimes(1);
    expect(a.fichierId).toBe(b.fichierId);
    expect(await depots().fichiers.lister((f) => f.id === a.fichierId)).toHaveLength(1);
  });

  it("image rendue 1080 × 1920 → refusée (format 2:3), aucune fiche", async () => {
    const { deps, soumettre } = contexte({ renduLargeur: 1080, renduHauteur: 1920 });
    await expect(fabriquerImageArticle(entree, deps())).rejects.toThrow(/2:3/);
    expect(soumettre).toHaveBeenCalledTimes(1);
    expect(await depots().fichiers.lister((f) => f.nom.startsWith("article-"))).toHaveLength(0);
  });

  it("dépôt non confirmé → erreur, aucune fiche ; rendu en échec → erreur, aucune fiche", async () => {
    const echecDepot = contexte({ confirmer: async () => ({ ok: false }) });
    await expect(fabriquerImageArticle(entree, echecDepot.deps())).rejects.toThrow(/non confirmée/);
    expect(echecDepot.soumettre).toHaveBeenCalledTimes(1);
    expect(await depots().fichiers.lister((f) => f.nom.startsWith("article-"))).toHaveLength(0);

    const echecRendu = contexte({ etat: "echec" });
    await expect(fabriquerImageArticle(entree, echecRendu.deps())).rejects.toThrow(/a échoué/);
    expect(await depots().fichiers.lister((f) => f.nom.startsWith("article-"))).toHaveLength(0);
  });

  it("prix fictif ou ville interdite → refus AVANT tout rendu", async () => {
    const { deps, soumettre } = contexte();
    const montant = "12" + " " + "€";
    await expect(fabriquerImageArticle({ titre: `Une astuce pour ${montant}`, pied: "axion-ia.com" }, deps())).rejects.toThrow(/prix interdit/);
    const ville = ["Gre", "noble"].join("");
    await expect(fabriquerImageArticle({ titre: `Vivre à ${ville}`, pied: "axion-ia.com" }, deps())).rejects.toThrow(/mot interdit/);
    expect(soumettre).not.toHaveBeenCalled();
  });

  it("stockage sans dépôt signé → erreur « dépôt signé », aucun rendu", async () => {
    const { deps, soumettre } = contexte({ avecUrlDepot: false });
    await expect(fabriquerImageArticle(entree, deps())).rejects.toThrow(/dépôt signé/);
    expect(soumettre).not.toHaveBeenCalled();
  });

  it("confirmerDepot sans sha256 : assurerEmpreinte est appelée une fois, HORS verrou", async () => {
    let dansVerrou = false;
    const verrou = async <T,>(f: () => Promise<T>): Promise<T> => {
      dansVerrou = true;
      try {
        return await f();
      } finally {
        dansVerrou = false;
      }
    };
    const assurer = vi.fn(async (f: Fichier) => {
      expect(dansVerrou).toBe(false);
      return f;
    });
    const { deps, soumettre } = contexte({ confirmer: async () => ({ ok: true, taille: 33 }), assurer });
    const d = deps();
    d.verrou = verrou;
    const r = await fabriquerImageArticle(entree, d);
    expect(soumettre).toHaveBeenCalledTimes(1);
    expect(assurer).toHaveBeenCalledTimes(1);
    expect(r.prete).toBe(false);
  });

  it("assurerEmpreinte qui lève : prete false, aucune erreur", async () => {
    const assurer = vi.fn(async () => {
      throw new Error("lecture impossible");
    });
    const { deps } = contexte({ confirmer: async () => ({ ok: true, taille: 33 }), assurer });
    const r = await fabriquerImageArticle(entree, deps());
    expect(assurer).toHaveBeenCalledTimes(1);
    expect(r.prete).toBe(false);
  });

  it("empreinte, nom, id, clé déterministes ; ligne de lot sans contrôle", () => {
    const emp = empreinteImageArticle(entree);
    expect(emp).toMatch(/^[0-9a-f]{64}$/);
    expect(nomImageArticle(emp)).toBe(`article-${emp.slice(0, 24)}.png`);
    expect(idFichierImageArticle(emp)).toBe(`fep-${emp.slice(0, 24)}`);
    expect(cleImageArticle("dev", emp)).toBe(`studio/dev/epingle/article-${emp.slice(0, 24)}/fep-${emp.slice(0, 24)}.png`);
    expect(cleImageArticle("prod", emp)).toContain("studio/prod/epingle/");
    expect(ligneLotImageArticle({ titre: "Titre", description: "Desc", url: "https://axion-ia.com/x", tableau: "Idées", texteAlternatif: "Alt", contenuIA: true, cle: "a-1" }, "image.png")).toEqual({
      cle: "a-1",
      titre: "Titre",
      description: "Desc",
      url: "https://axion-ia.com/x",
      tableau: "Idées",
      texteAlternatif: "Alt",
      contenuIA: true,
      image: "image.png",
    });
  });

  it("le fichier source n'importe ni studio-rendu, ni l'import ; aucun appel réseau", async () => {
    const source = readFileSync(join(process.cwd(), "src/services/epingles/fabriquer-image-article.ts"), "utf8");
    expect(source).not.toMatch(/studio-rendu\//);
    expect(source).not.toMatch(/import-lot/);
    expect(source).not.toMatch(/actions\.ts/);

    const { deps } = contexte();
    await fabriquerImageArticle(entree, deps());
    expect(fetchAppele).not.toHaveBeenCalled();
  });
});
