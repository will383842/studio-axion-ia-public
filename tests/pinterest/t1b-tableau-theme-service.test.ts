/**
 * T1b · thème d'article → tableau Pinterest : lecture/écriture du réglage `pinterest.tableaux_par_theme` et ligne de
 * lot fournie à l'import EXISTANT. Dépôts en mémoire, aucun appel réel (fetch remplacé rejette), noms de tableaux
 * FICTIFS. Aucun client Zernio ni Pinterest.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { CanalPublication } from "@/fournisseurs/types";
import type { DepsLot } from "@/services/epingles/import-lot";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

/** Session simulée : le drapeau permet de faire passer ou échouer `exigerSession` (même geste que pr6-actions-session). */
const etatSession = vi.hoisted(() => ({ active: true }));
vi.mock("@/services/auth", () => ({
  exigerSession: async () => {
    if (!etatSession.active) throw new Error("SESSION_REQUISE");
    return { id: "ses-t1b" };
  },
}));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre, ErreurStudio, sousVerrou } = await import("@/services/_commun");
const { analyserLot } = await import("@/services/epingles/import-lot");
const { CLE_TABLEAUX_PAR_THEME, cleTheme, lireCorrespondanceTexte } = await import("@/domaine/epingles/tableau-theme");
const { definirTableauxParTheme, ligneLotDepuisTheme, lireTableauxParTheme } = await import("@/services/epingles/tableau-theme");

/* --- Images factices : en-tête PNG 1000 × 1500 (recopie de tests/pinterest/pr6-import-lot.test.ts) --- */
function png(l: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, l);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

const COMPTE = "compte-pin";
const CANAUX: CanalPublication[] = [
  { id: `${COMPTE}:pin:111`, organisationId: "zernio", nom: "Compte · Idées IA", service: "pinterest", genre: "tableau", deconnecte: false },
];

let images: Record<string, { cle: string; debut: Uint8Array; taille: number; sha256: string }>;
const fetchInterdit = vi.fn(() => Promise.reject(new Error("aucun appel réel dans ce test")));

const saisie = (json: string) => ({ json, compte: COMPTE, jourDepart: "2099-01-05", heures: ["08:30", "12:30", "17:30", "21:00"] });

function deps(): DepsLot {
  const d = depots();
  return {
    maintenant: () => "2098-12-01T08:00:00.000Z",
    domaineSite: async () => "axion-ia.com",
    canaux: async () => CANAUX,
    heuresCadence: async () => ({ heures: ["08:30", "12:30", "17:30", "21:00"], ecartMinMinutes: 210 }),
    image: async (nom: string) => images[nom] ?? null,
    appliquerLot: async () => undefined,
    verrou: sousVerrou,
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}

/** Table lue comme le service la lit (cleTheme), à partir d'un texte « Thème = Tableau ». */
function tableDepuis(texte: string) {
  const lu = lireCorrespondanceTexte(texte);
  if (!lu.ok) throw new Error(`correspondance de test invalide : ${lu.erreurs.join(" ; ")}`);
  return lu.table;
}

/** Erreur levée par une promesse (ou undefined si elle réussit). */
async function capturer(f: () => Promise<unknown>): Promise<unknown> {
  try {
    await f();
    return undefined;
  } catch (e) {
    return e;
  }
}

beforeEach(() => {
  reinitialiserDepots();
  images = {};
  etatSession.active = true;
  fetchInterdit.mockClear();
  vi.stubGlobal("fetch", fetchInterdit);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("T1b · lireTableauxParTheme", () => {
  it("réglage absent : ok, table vide", async () => {
    const r = await lireTableauxParTheme();
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.table.size).toBe(0);
  });

  it("valeur valide en base : la table est rendue (clé normalisée)", async () => {
    await ecrireParametre(CLE_TABLEAUX_PAR_THEME, { Comptabilité: "Idées IA", Juridique: "Tableau Fantôme" });
    const r = await lireTableauxParTheme();
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.table.get(cleTheme("comptabilite"))?.tableau).toBe("Idées IA");
      expect(r.table.get(cleTheme("Juridique"))?.tableau).toBe("Tableau Fantôme");
      expect(r.table.size).toBe(2);
    }
  });

  it("valeur fausse en base (tableau vide) : refus, jamais une table vide silencieuse", async () => {
    await ecrireParametre(CLE_TABLEAUX_PAR_THEME, []);
    const r = await lireTableauxParTheme();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.length).toBeGreaterThan(0);
  });

  it("lecture qui lève : refus « illisible »", async () => {
    const r = await lireTableauxParTheme(async () => {
      throw new Error("panne de la base");
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs).toEqual(["Réglage des tableaux Pinterest illisible : aucune épingle d'article."]);
  });
});

describe("T1b · definirTableauxParTheme", () => {
  it("sans session : erreur AVANT toute écriture", async () => {
    etatSession.active = false;
    const e = await capturer(() => definirTableauxParTheme("Comptabilité = Idées IA"));
    expect((e as Error).message).toBe("SESSION_REQUISE");
    expect(await depots().parametres.obtenir(CLE_TABLEAUX_PAR_THEME)).toBeNull();
  });

  it("texte invalide (ligne sans « = ») : ErreurStudio « rien n'a été enregistré », ancienne valeur intacte", async () => {
    await definirTableauxParTheme("Comptabilité = Idées IA");
    const avant = await depots().parametres.obtenir(CLE_TABLEAUX_PAR_THEME);
    const e = await capturer(() => definirTableauxParTheme("Comptabilité = Idées IA\nsans egal"));
    expect(e).toBeInstanceOf(ErreurStudio);
    if (e instanceof ErreurStudio) {
      expect(e.code).toBe("TABLEAUX_THEME");
      expect(e.message).toContain("rien n'a été enregistré");
      expect(e.message).toContain("ligne 2");
    }
    expect(await depots().parametres.obtenir(CLE_TABLEAUX_PAR_THEME)).toEqual(avant);
  });

  it("texte valide : valeur relue égale, et une ligne de journal", async () => {
    const avantJournal = (await depots().evenements.lister((ev) => ev.type === "reglages")).length;
    const r = await definirTableauxParTheme("Comptabilité = Idées IA\nJuridique = Tableau Fantôme");
    expect(r).toEqual({ themes: 2 });
    expect((await depots().parametres.obtenir(CLE_TABLEAUX_PAR_THEME))?.valeur).toEqual({
      Comptabilité: "Idées IA",
      Juridique: "Tableau Fantôme",
    });
    const lu = await lireTableauxParTheme();
    expect(lu.ok).toBe(true);
    if (lu.ok) {
      expect(lu.table.get(cleTheme("Comptabilité"))?.tableau).toBe("Idées IA");
      expect(lu.table.get(cleTheme("Juridique"))?.tableau).toBe("Tableau Fantôme");
    }
    expect((await depots().evenements.lister((ev) => ev.type === "reglages")).length).toBe(avantJournal + 1);
  });

  it("rejeu du même texte : même valeur en base, aucune erreur", async () => {
    const texte = "Comptabilité = Idées IA\nJuridique = Tableau Fantôme";
    await definirTableauxParTheme(texte);
    const une = (await depots().parametres.obtenir(CLE_TABLEAUX_PAR_THEME))?.valeur;
    await expect(definirTableauxParTheme(texte)).resolves.toEqual({ themes: 2 });
    expect((await depots().parametres.obtenir(CLE_TABLEAUX_PAR_THEME))?.valeur).toEqual(une);
  });

  it("concurrence : deux enregistrements simultanés, le dernier gagne, valeur complète et valide", async () => {
    const [a, b] = await Promise.all([
      definirTableauxParTheme("Comptabilité = Idées IA"),
      definirTableauxParTheme("Comptabilité = Guides pratiques\nJuridique = Tableau Fantôme"),
    ]);
    expect([a.themes, b.themes].sort()).toEqual([1, 2]);
    const lu = await lireTableauxParTheme();
    expect(lu.ok).toBe(true);
    if (lu.ok) {
      // La valeur finale est l'une des deux écritures COMPLÈTES, jamais un mélange.
      if (lu.table.size === 2) expect(lu.table.get(cleTheme("Juridique"))?.tableau).toBe("Tableau Fantôme");
      else expect(lu.table.get(cleTheme("Comptabilité"))?.tableau).toBe("Idées IA");
      expect(lu.table.size === 1 || lu.table.size === 2).toBe(true);
    }
  });

  it("texte vide : enregistre {} (0 thème), la façon de tout effacer", async () => {
    await definirTableauxParTheme("Comptabilité = Idées IA");
    await expect(definirTableauxParTheme("")).resolves.toEqual({ themes: 0 });
    expect((await depots().parametres.obtenir(CLE_TABLEAUX_PAR_THEME))?.valeur).toEqual({});
    const lu = await lireTableauxParTheme();
    expect(lu.ok).toBe(true);
    if (lu.ok) expect(lu.table.size).toBe(0);
  });

  it("texte non-chaîne : ErreurStudio, rien n'est écrit", async () => {
    for (const v of [12, null, undefined, ["Comptabilité = Idées IA"]] as unknown[]) {
      const e = await capturer(() => definirTableauxParTheme(v));
      expect(e).toBeInstanceOf(ErreurStudio);
      if (e instanceof ErreurStudio) expect(e.message).toContain("rien n'a été enregistré");
    }
    expect(await depots().parametres.obtenir(CLE_TABLEAUX_PAR_THEME)).toBeNull();
  });

  it("texte de plus de 20 000 signes : ErreurStudio, rien n'est écrit", async () => {
    const e = await capturer(() => definirTableauxParTheme("Comptabilité = Idées IA\n".padEnd(20_001, " ")));
    expect(e).toBeInstanceOf(ErreurStudio);
    expect(await depots().parametres.obtenir(CLE_TABLEAUX_PAR_THEME)).toBeNull();
  });
});

describe("T1b · ligneLotDepuisTheme (pure)", () => {
  const table = tableDepuis("Comptabilité = Idées IA");
  const base = {
    theme: "Comptabilité",
    titre: "Titre de l'article",
    description: "Description de l'article",
    url: "https://axion-ia.com/article",
    texteAlternatif: "Texte alternatif",
    contenuIA: false,
  };

  it("thème connu écrit autrement : ligne avec le bon tableau, image = nomImage", () => {
    const r = ligneLotDepuisTheme({ ...base, theme: "  COMPTABILITÉ  " }, "article-a.png", table);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.ligne).toEqual({
        titre: "Titre de l'article",
        description: "Description de l'article",
        url: "https://axion-ia.com/article",
        tableau: "Idées IA",
        texteAlternatif: "Texte alternatif",
        contenuIA: false,
        image: "article-a.png",
      });
    }
  });

  it("thème inconnu : refus, AUCUNE ligne produite", () => {
    const r = ligneLotDepuisTheme({ ...base, theme: "Jardinage" }, "article-a.png", table);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.raison).toContain("Jardinage");
    expect("ligne" in r).toBe(false);
  });

  it("thème absent : refus", () => {
    const r = ligneLotDepuisTheme({ ...base, theme: undefined }, "article-a.png", table);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.raison).toBe("thème de l'article manquant : aucune épingle");
  });
});

describe("T1b · bout en bout à blanc avec l'import existant", () => {
  function ligneOuEchec(r: ReturnType<typeof ligneLotDepuisTheme>) {
    if (!r.ok) throw new Error(`ligne refusée : ${r.raison}`);
    return r.ligne;
  }

  it("Comptabilité passe le contrôle du tableau ; Juridique est refusée ; l'analyse n'écrit rien", async () => {
    // Chaîne complète : le réglage est ÉCRIT puis RELU, la table relue fabrique les lignes.
    await definirTableauxParTheme("Comptabilité = Idées IA\nJuridique = Tableau Fantôme");
    const lu = await lireTableauxParTheme();
    expect(lu.ok).toBe(true);
    if (!lu.ok) throw new Error(lu.erreurs.join(" ; "));
    const table = lu.table;

    const l1 = ligneLotDepuisTheme(
      {
        theme: "Comptabilité",
        titre: "Gagner du temps sur les devis",
        description: "Une méthode simple pour aller plus vite.",
        url: "https://axion-ia.com/devis",
        texteAlternatif: "Une image de guide",
        contenuIA: false,
      },
      "article-a.png",
      table,
    );
    const l2 = ligneLotDepuisTheme(
      {
        theme: "Juridique",
        titre: "Comprendre une clause",
        description: "Un guide clair pour vos contrats.",
        url: "https://axion-ia.com/clause",
        texteAlternatif: "Une image de contrat",
        contenuIA: false,
      },
      "article-b.png",
      table,
    );
    images["article-a.png"] = { cle: "epingles/pinterest/2x3/article-a.png", debut: png(1000, 1500), taille: 4000, sha256: "a".repeat(64) };
    images["article-b.png"] = { cle: "epingles/pinterest/2x3/article-b.png", debut: png(1000, 1500), taille: 4000, sha256: "b".repeat(64) };

    const json = JSON.stringify({ version: 1, epingles: [ligneOuEchec(l1), ligneOuEchec(l2)] });

    const avant = {
      visuels: (await depots().visuels.lister()).length,
      creneaux: (await depots().creneauxEditoriaux.lister()).length,
      evenements: (await depots().evenements.lister()).length,
      parametres: (await depots().parametres.lister()).length,
    };

    const rapport = await analyserLot(deps(), saisie(json));
    expect(rapport.ok).toBe(true);
    expect(rapport.lus).toBe(2);

    // Ligne « Comptabilité » : le tableau public est trouvé, pas de raison « tableau … inconnu ».
    expect(rapport.lignes[0].tableauId).toBe(`${COMPTE}:pin:111`);
    expect(rapport.lignes[0].raisons.join(" ")).not.toContain("inconnu ou non public pour ce compte");

    // Ligne « Juridique » : tableau fictif absent des canaux → refusée avec la raison exacte de l'import.
    expect(rapport.lignes[1].statut).toBe("refusee");
    expect(rapport.lignes[1].raisons).toContain("tableau « Tableau Fantôme » inconnu ou non public pour ce compte");

    // analyserLot n'écrit rien.
    expect(await depots().visuels.lister()).toHaveLength(avant.visuels);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(avant.creneaux);
    expect(await depots().evenements.lister()).toHaveLength(avant.evenements);
    expect(await depots().parametres.lister()).toHaveLength(avant.parametres);
    expect(fetchInterdit).not.toHaveBeenCalled();
  });
});

describe("T1b · garde du fichier source", () => {
  it("n'importe ni import-lot, ni les actions d'import, ni Zernio ; aucun fetch", () => {
    const source = readFileSync("src/services/epingles/tableau-theme.ts", "utf8");
    const specifieurs = [...source.matchAll(/(?:from\s+|import\s+)["']([^"']+)["']/g)].map((m) => m[1]);
    expect(specifieurs.length).toBeGreaterThan(0);
    for (const s of specifieurs) expect(s).not.toMatch(/import-lot|importer-epingles|zernio/);
    expect(fetchInterdit).not.toHaveBeenCalled();
  });
});
