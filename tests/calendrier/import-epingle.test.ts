/**
 * Import manuel du calendrier, lot 8b : une épingle Pinterest importée passe par le lot d'épingles existant.
 * Dépôts en mémoire, faux stockage, aucun client Zernio, aucun réseau (fetch est espionné et ne doit jamais être appelé).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { Fichier } from "@/domaine/types";
import type { CanalPublication } from "@/fournisseurs/types";
import { FENETRE_CREATION_MS } from "@/domaine/fenetre-creation-envoi";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));

const etat = vi.hoisted(() => ({ pinterestOuvert: true, fichier: undefined as unknown, lectures: 0 }));
vi.mock("@/services/pinterest-zernio", () => ({ pinterestZernioActif: async () => etat.pinterestOuvert }));
vi.mock("@/services/fichiers", () => ({ fichiersEnvoyes: async () => [etat.fichier] }));

// PNG 1000 × 1500 : seul l'en-tête est lu.
const ENTETE = (() => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, 1000);
  new DataView(b.buffer).setUint32(20, 1500);
  return b;
})();
vi.mock("@/services/_commun", async (original) => ({
  ...(await original<typeof import("@/services/_commun")>()),
  fournisseur: async () => ({ lireDebut: async () => { etat.lectures++; return ENTETE; } }),
}));

// Le contrôle avant départ (porte existante de « programmer ») lit la page du lien : lecture factice, jamais le réseau.
vi.mock("@/services/epingles/controle-epingle-depart", async (original) => {
  const reel = await original<typeof import("@/services/epingles/controle-epingle-depart")>();
  return {
    ...reel,
    controlerCreneauEpingle: (id: string) =>
      reel.controlerCreneauEpingle(id, { lirePage: async () => ({ etat: "incertaine", raison: "test sans réseau" }), lireSitemaps: async () => undefined }),
  };
});

const COMPTE = "compte-pin";
const CANAUX: CanalPublication[] = [{ id: `${COMPTE}:pin:111`, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false }];
vi.mock("../../src/app/(studio)/calendrier/importer-epingles/deps-epingles", async () => {
  const { depots, appliquerLot } = await import("@/donnees/memoire");
  const { sousVerrou } = await import("@/services/_commun");
  return {
    depsEpingles: async () => {
      const d = depots();
      return {
        maintenant: () => new Date().toISOString(),
        domaineSite: async () => "axion-ia.com",
        canaux: async () => CANAUX,
        heuresCadence: async () => ({ heures: ["08:30"], ecartMinMinutes: 210 }),
        image: async () => null, // les dépôts du lot ne connaissent pas un fichier « entrée » : l'import doit lire le sien
        appliquerLot,
        verrou: sousVerrou,
        depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
      };
    },
  };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { lireParametre } = await import("@/services/_commun");
const { ajouterEntree } = await import("@/app/(studio)/calendrier/actions/ajouter");
type Saisie = import("@/app/(studio)/calendrier/actions/ajouter").SaisieEntree;

const FICHIER: Fichier = { id: "f-1", cleStockage: "studio/dev/entree/ent-1/f-1.png", nom: "f-1.png", mime: "image/png", taille: 400_000, sha256: "a".repeat(64), largeur: 1000, hauteur: 1500, origine: "depot", statut: "pret", creeLe: "2026-12-04T10:00:00.000Z" } as Fichier;
const TITRE = "IA : automatiser sa veille avec un agent simple";
const ALT = `Image verticale sur fond clair avec le titre « ${TITRE} », un schéma de trois étapes reliées par des flèches et l'adresse axion-ia.com en bas.`;
const SAISIE: Saisie = {
  jour: "2099-01-05",
  heure: "09:00",
  compteCible: COMPTE,
  reseau: "pinterest",
  fichierIds: ["f-1"],
  entiteId: "ent-1",
  format: "fil",
  textesAlternatifs: [ALT],
  textes: { pinterest: { texte: `${TITRE}\nUne description relue.`, premierCommentaire: "" } },
  epingle: { compte: COMPTE, jourDepart: "2099-01-05", url: "https://axion-ia.com/fr/blog/veille", tableau: "Idées", texteAlternatif: ALT, contenuIA: false },
  programmer: true,
  cle: "form-pin-1",
};

let fetchEspion: ReturnType<typeof vi.fn>;
beforeEach(() => {
  reinitialiserDepots();
  etat.pinterestOuvert = true;
  etat.fichier = FICHIER;
  etat.lectures = 0;
  fetchEspion = vi.fn(() => { throw new Error("appel réseau interdit"); });
  vi.stubGlobal("fetch", fetchEspion);
});
afterEach(() => vi.unstubAllGlobals());

describe("import manuel · épingle Pinterest (lot 8b)", () => {
  it("une épingle importée crée un seul créneau Pinterest, repris du lot d'épingles", async () => {
    const r = await ajouterEntree(SAISIE);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const creneaux = await depots().creneauxEditoriaux.lister();
    expect(creneaux).toHaveLength(1);
    expect(Object.keys(creneaux[0].heuresParReseau)).toEqual(["pinterest"]);
    expect(creneaux[0].id).toMatch(/^cre_vis_ep2-/);
    expect(creneaux[0].statut).toBe("valide");
    const visuels = await depots().visuels.lister();
    expect(visuels).toHaveLength(1);
    expect(visuels[0].famille).toBe("epingle");
    expect(visuels[0].epingle?.image?.cle).toBe(FICHIER.cleStockage);
    expect(fetchEspion).not.toHaveBeenCalled();
  });

  it("départ chez le diffuseur et « trop proche » se calculent sur l'heure du créneau repris, pas sur la saisie", async () => {
    const r = await ajouterEntree(SAISIE);
    if (!r.ok || !r.programme) throw new Error(JSON.stringify(r));
    const [creneau] = await depots().creneauxEditoriaux.lister();
    const instant = creneau.heuresParReseau.pinterest!;
    expect(instant).not.toBe(new Date("2099-01-05T08:00:00Z").toISOString()); // 09:00 saisi (Paris, hiver) = 08:00Z
    expect(r.programme.departDiffuseurLe).toBe(new Date(Date.parse(instant) - FENETRE_CREATION_MS).toISOString());
    expect(r.programme.tropProche).toBeUndefined();
  });

  it("rejeu avec la même clé : aucune seconde épingle", async () => {
    const a = await ajouterEntree(SAISIE);
    const b = await ajouterEntree(SAISIE);
    expect(a.ok, JSON.stringify(a)).toBe(true);
    expect(b.ok, JSON.stringify(b)).toBe(true);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(1);
    expect(await depots().visuels.lister()).toHaveLength(1);
    if (!a.ok || !b.ok) throw new Error("rejeu refusé");
    expect(b.donnees.id).toBe(a.donnees.id);
    expect(fetchEspion).not.toHaveBeenCalled();
  });

  it("interrupteur Pinterest fermé : message clair, rien créé", async () => {
    etat.pinterestOuvert = false;
    const r = await ajouterEntree(SAISIE);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("l'import aurait dû être refusé");
    expect(r.message).toMatch(/Pinterest n'est pas ouvert/);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(0);
    expect(await depots().visuels.lister()).toHaveLength(0);
    expect(etat.lectures).toBe(0);
    expect(fetchEspion).not.toHaveBeenCalled();
  });

  describe("anti-collision : une épingle existante n'est jamais reprise par un autre formulaire ou un autre compte", () => {
    it("même image et même lien sur un autre compte : refus, l'épingle du compte A est intacte", async () => {
      const a = await ajouterEntree({ ...SAISIE, programmer: false });
      if (!a.ok) throw new Error(JSON.stringify(a));
      const avant = await depots().creneauxEditoriaux.lister();
      const b = await ajouterEntree({
        ...SAISIE,
        cle: "form-pin-B",
        compteCible: "compte-b",
        epingle: { ...SAISIE.epingle!, compte: "compte-b" },
        textes: { pinterest: { texte: "Autre titre\nAutre description", premierCommentaire: "" } },
        programmer: true,
      });
      if (b.ok) throw new Error("l'import sur un autre compte aurait dû être refusé");
      expect(b.message).toMatch(/déjà une épingle du calendrier.*rien n'a été modifié/);
      const apres = await depots().creneauxEditoriaux.lister();
      expect(apres).toEqual(avant);
      expect(apres[0].statut).toBe("a_valider");
      expect(apres[0].textes?.pinterest?.texte).toBe("Une description relue.");
    });

    it("même compte mais autre clé de formulaire : refus, rien modifié ni programmé", async () => {
      const a = await ajouterEntree({ ...SAISIE, programmer: false });
      if (!a.ok) throw new Error(JSON.stringify(a));
      const avant = await depots().creneauxEditoriaux.lister();
      const b = await ajouterEntree({ ...SAISIE, cle: "form-pin-2", textes: { pinterest: { texte: "Titre bis\nDescription bis", premierCommentaire: "" } }, programmer: true });
      if (b.ok) throw new Error("l'import avec une autre clé aurait dû être refusé");
      expect(b.message).toMatch(/déjà une épingle du calendrier/);
      expect(await depots().creneauxEditoriaux.lister()).toEqual(avant);
      expect(await depots().visuels.lister()).toHaveLength(1);
    });

    it("épingle de A mise à la corbeille, formulaire B même compte : refus EPINGLE_DEJA_LA, mémo de B non écrit, rien de programmé", async () => {
      const a = await ajouterEntree({ ...SAISIE, programmer: false });
      if (!a.ok) throw new Error(JSON.stringify(a));
      const [visuelA] = await depots().visuels.lister();
      await depots().visuels.enregistrer({ ...visuelA, corbeilleLe: "2026-12-04T11:00:00.000Z" });
      const avant = await depots().creneauxEditoriaux.lister();
      const publicationsAvant = await depots().publications.lister();
      const b = await ajouterEntree({ ...SAISIE, cle: "form-pin-B", textes: { pinterest: { texte: "Titre B\nDescription B", premierCommentaire: "" } }, programmer: true });
      expect(b.ok).toBe(false);
      expect(b.ok ? "" : b.message).toMatch(/déjà une épingle du calendrier/);
      expect(await lireParametre("epingle:form-pin-B", null)).toBeNull();
      const apres = await depots().creneauxEditoriaux.lister();
      expect(apres).toEqual(avant);
      expect(apres[0].statut).toBe("a_valider");
      expect(await depots().envoisPlanifies.lister()).toHaveLength(0);
      expect(await depots().publications.lister()).toEqual(publicationsAvant);
    });

    it("deux formulaires en concurrence sur la même image et le même lien : un seul accepté, l'autre refusé sans mémo ni écrasement des textes", async () => {
      const [x, y] = await Promise.all([
        ajouterEntree({ ...SAISIE, cle: "form-X", textes: { pinterest: { texte: "Titre X\nDescription X", premierCommentaire: "" } }, programmer: false }),
        ajouterEntree({ ...SAISIE, cle: "form-Y", textes: { pinterest: { texte: "Titre Y\nDescription Y", premierCommentaire: "" } }, programmer: false }),
      ]);
      expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
      const gagnant = x.ok ? "X" : "Y";
      const perdant = x.ok ? "Y" : "X";
      const creneaux = await depots().creneauxEditoriaux.lister();
      expect(creneaux).toHaveLength(1);
      expect(creneaux[0].textes?.pinterest?.texte).toBe(`Description ${gagnant}`);
      expect(await lireParametre(`epingle:form-${perdant}`, null)).toBeNull();
      expect(await lireParametre(`epingle:form-${gagnant}`, null)).toBe(creneaux[0].id);
    });

    it("même formulaire rejoué (double clic) : même créneau, pas de doublon", async () => {
      const a = await ajouterEntree({ ...SAISIE, programmer: false });
      const b = await ajouterEntree({ ...SAISIE, programmer: false });
      if (!a.ok || !b.ok) throw new Error(JSON.stringify({ a, b }));
      expect(b.donnees.id).toBe(a.donnees.id);
      expect(await depots().creneauxEditoriaux.lister()).toHaveLength(1);
      expect(await depots().visuels.lister()).toHaveLength(1);
    });
  });
});
