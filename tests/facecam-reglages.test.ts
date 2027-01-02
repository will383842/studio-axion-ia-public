/** Registre unique des réglages face caméra (fiche A-01). Aucune base : la lecture des réglages est remplacée. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REGLAGES_FACECAM, reglageAllume, trouverReglageFacecam } from "@/domaine/facecam-reglages";

const base = new Map<string, unknown>();
let enPanne = false;
vi.mock("server-only", () => ({}));
vi.mock("@/services/_commun", () => ({
  lireParametre: async (id: string, defaut: unknown) => {
    if (enPanne) throw new Error("base illisible");
    return base.get(id) ?? defaut;
  },
}));

const { lireReglageFacecam } = await import("@/services/reglages-facecam");

beforeEach(() => {
  base.clear();
  enPanne = false;
});

const liste = (texte: string) => texte.trim().split(/\s+/).map((x) => x.split(":") as [string, string]);

/** clé:fiche — interrupteurs neufs préfixés `facecam.`. */
const NEUFS = liste(`
  renduSurPiste:A-09a recalculCoupes:A-11c controleCommun:A-13 unifie:A-15b chat.confirmation:A-15b coutNonBloquant:X-03
  relanceAuto:X-06 executionSeparee:X-07a suppressionComplete:X-18a casLimites:X-27 controlePlace:X-27b relevesExploitation:X-40
  arretClair:B-06 gardesVisage:C-05 hauteurUtile:C-08a passeParMorceaux:C-08b avisLog:C-10 avisPrise:C-13 zoneSureUnique:C-14
  bilanImage:C-17 mouvementUni:D-02 texteDerriere:X-24b imagesInternet:X-25a sousTitresMaison:D-03 animation.incrustation:D-08
  bruitages:D-11 captures:D-13 animation.exemples:D-14 relectureDeuxPasses:D-15 animation.sceneOriginale:D-16
  expliquer.ecranEnGrand:X-23a expliquer.captureTelephone:X-23b expliquer.jaugeChiffre:X-23c ecranUnique:D-17
  chat.ordresHabillage:D-23 chat.ordresMontage:D-24 retours:X-19a compteRendu:X-20 listeVersions:X-21 apercuRapide:X-22c
  ouvertureForte:X-33 styleApprend:X-34 rythmeControle:X-35 vosMots:X-36 animation.temoin:X-37 extraitsCourts:X-38 animation.etape:A-10a cartesIvoire:D-08b
`).map(([cle, fiche]) => [`facecam.${cle}`, fiche] as const);
const NEUFS_SANS_PREFIXE = liste(`rendu.jetonCommun:X-07b logosOutils.actif:D-12 habillage.finDeMarque:X-17`);
const INTERRUPTEURS = [...NEUFS, ...NEUFS_SANS_PREFIXE];

const DONNEES: [string, unknown, string][] = [
  ["facecam.styleVerrouille", null, "A-02"],
  ["facecam.attentesMontage", {}, "X-06"],
  ["facecam.seuilAlerteCentimes", 10, "A-05"],
  ["facecam.imagesClaude", "aucune", "X-01a"],
  ["facecam.bruitagesVolume", 0, "D-11"],
  ["facecam.monMateriel", [], "D-18"],
  ["logosOutils.decisions", [], "D-12"],
  ["facecam.vosMots.liste", [], "X-36"],
  ["formats.masques", [], "A-14a"],
  ["facecam.modele.*", null, "A-05"],
  ["facecam.effort.*", null, "A-05"],
  ["facecam.gardeJours.*", null, "X-18b"],
  ["facecam.remarques.*", null, "X-19b"],
];

/** Réglages déjà lus par le studio, avec le défaut relevé chez leur lecteur. */
const EXISTANTS: [string, unknown][] = [
  ["facecam.aligneur.reel", true],
  ["facecamAnimee.calageAuMot", true],
  ["facecamAnimee.finDouce", true],
  ["facecamAnimee.garderMaster", true],
  ["planScenes.facecam", true],
  ["planScenes.facecamAnimee", true],
  ["planScenes.facecamDessin", true],
  ["rythmeVideo.facecam", true],
  ["rythmeVideo.facecam-animee", true],
  ["dosageMotion.actif", true],
  ["retoucheChat.facecamAnimee", true],
  ["retoucheChat.facecamAnimeeLecteur", true],
  ["facecam.multicamera", null],
  ["facecam.decorIa", null],
  ["facecam.effetRealiste", {}],
  ["facecamAnimee.ameliorerPrise", false],
  ["facecamAnimee.accordEssaiReel", false],
  ["facecamAnimee.extraitsMaison", false],
  ["facecamAnimee.telephoneVideo", false],
  ["facecamAnimee.zoomGratuit", false],
  ["facecam.habitudes", []],
  ["facecam.look", null],
  ["facecam.plafondVersionUsd", 1.5],
  ["facecamAnimee.plafondVideosUsd", 0.6],
  ["facecamAnimee.plafondClaudeUsd", 4],
  ["dosageMotion.defauts", {}],
  ["facecam.fil.*", []],
  ["facecam.effetsRealistes.*", []],
];

const ANNULEES = ["facecam.coupesSon", "plafondReprisesUsd", "facecam.plafondReprisesUsd", "facecam.imageV2", "facecam.cadence30", "facecam.animation.plafondUsd"];

describe("registre face caméra : contenu", () => {
  it("chaque interrupteur neuf est présent, éteint, avec sa fiche et sa phrase", () => {
    for (const [cle, fiche] of INTERRUPTEURS) {
      const r = trouverReglageFacecam(cle);
      expect(r, cle).toMatchObject({ cle, genre: "interrupteur", defaut: false, fiche });
      expect(r!.existant, cle).toBeUndefined();
      expect(r!.phrase.length, cle).toBeGreaterThan(10);
    }
  });

  it("chaque donnée neuve est présente avec son défaut, sa fiche et sa phrase", () => {
    for (const [cle, defaut, fiche] of DONNEES) {
      const r = trouverReglageFacecam(cle);
      expect(r, cle).toMatchObject({ cle, genre: "donnee", fiche });
      expect(r!.defaut, cle).toEqual(defaut);
      expect(r!.motif, cle).toBe(cle.endsWith(".*") ? true : undefined);
      expect(r!.phrase.length, cle).toBeGreaterThan(10);
    }
  });

  it("chaque réglage existant est inscrit avec le défaut de son lecteur", () => {
    for (const [cle, defaut] of EXISTANTS) {
      const r = trouverReglageFacecam(cle);
      expect(r, cle).toMatchObject({ cle, existant: true });
      expect(r!.defaut, cle).toEqual(defaut);
      expect(r!.phrase.length, cle).toBeGreaterThan(10);
    }
  });

  it("rien d'autre dans le registre, et aucun doublon", () => {
    const cles = REGLAGES_FACECAM.map((r) => r.cle);
    expect(new Set(cles).size).toBe(cles.length);
    expect([...cles].sort()).toEqual([...INTERRUPTEURS.map(([c]) => c), ...DONNEES.map(([c]) => c), ...EXISTANTS.map(([c]) => c)].sort());
  });

  it("les clés annulées sont refusées", async () => {
    for (const cle of ANNULEES) {
      expect(trouverReglageFacecam(cle), cle).toBeUndefined();
      await expect(lireReglageFacecam(cle)).rejects.toThrow(cle);
    }
  });

  it("une donnée neuve qui porte un montant le compte en centimes", () => {
    const montants = REGLAGES_FACECAM.filter((r) => !r.existant && r.genre === "donnee" && /plafond|seuil|prix|montant|budget|cout|usd|eur/i.test(r.cle));
    expect(montants.map((r) => r.cle)).toEqual(["facecam.seuilAlerteCentimes"]);
    for (const r of montants) expect(r.cle.endsWith("Centimes"), r.cle).toBe(true);
  });

  it("motifs : la clé exacte d'abord, puis le motif, jamais avec une fin vide", () => {
    expect(trouverReglageFacecam("facecam.modele.montage")?.cle).toBe("facecam.modele.*");
    expect(trouverReglageFacecam("facecam.fil.vid-1")?.cle).toBe("facecam.fil.*");
    expect(trouverReglageFacecam("facecam.modele.")).toBeUndefined();
    expect(trouverReglageFacecam("facecam.inconnu")).toBeUndefined();
    expect(trouverReglageFacecam("facecam.vosMots.liste")?.cle).toBe("facecam.vosMots.liste");
  });
});

describe("lecture des réglages face caméra", () => {
  it("reglageAllume : vrai seulement pour le booléen `true`", () => {
    expect(reglageAllume(true)).toBe(true);
    for (const v of ["true", 1, undefined, null, false, { actif: true }]) expect(reglageAllume(v)).toBe(false);
  });

  it("interrupteur neuf : absent, mal écrit ou illisible = éteint", async () => {
    for (const [cle] of INTERRUPTEURS) expect(await lireReglageFacecam(cle), cle).toBe(false);
    for (const v of ["true", 1, { actif: true }]) {
      base.set("facecam.unifie", v);
      expect(await lireReglageFacecam("facecam.unifie")).toBe(false);
    }
    base.set("facecam.unifie", true);
    expect(await lireReglageFacecam("facecam.unifie")).toBe(true);
    enPanne = true;
    expect(await lireReglageFacecam("facecam.unifie")).toBe(false);
  });

  it("donnée : la valeur, ou son défaut (copié : le registre ne peut pas être modifié par un appelant)", async () => {
    expect(await lireReglageFacecam("facecam.imagesClaude")).toBe("aucune");
    base.set("facecam.imagesClaude", "masquees");
    expect(await lireReglageFacecam("facecam.imagesClaude")).toBe("masquees");
    (await lireReglageFacecam<string[]>("facecam.monMateriel")).push("x");
    expect(await lireReglageFacecam("facecam.monMateriel")).toEqual([]);
    base.set("facecam.modele.montage", "m");
    expect(await lireReglageFacecam("facecam.modele.montage")).toBe("m");
  });

  it("réglage existant : valeur brute ou défaut inscrit, sans jamais appliquer reglageAllume", async () => {
    // `planScenes.facecam` s'allume par tout sauf `false` : la lecture ne doit rien juger.
    expect(await lireReglageFacecam("planScenes.facecam")).toBe(true);
    for (const v of ["oui", 0, false, { a: 1 }]) {
      base.set("planScenes.facecam", v);
      expect(await lireReglageFacecam("planScenes.facecam")).toEqual(v);
    }
    expect(await lireReglageFacecam("facecamAnimee.plafondClaudeUsd")).toBe(4);
  });

  it("clé inconnue : erreur claire", async () => {
    await expect(lireReglageFacecam("facecam.inconnu")).rejects.toThrow("Réglage face caméra inconnu : « facecam.inconnu »");
  });
});

/** Clés `facecam.` et `facecamAnimee.` écrites en chaîne (ou en gabarit) dans le code d'un fichier, commentaires exclus. */
function clesLues(texte: string): string[] {
  const code = texte
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");
  const re = /(["'`])(facecam(?:Animee)?\.(?:[\w.-]|\$\{[^}]*\})*)\1/g;
  // Une clé finie par un point est un début de clé (effacement par préfixe) : elle vaut le motif.
  return [...code.matchAll(re)].map((m) => m[2].replace(/\$\{[^}]*\}/g, "*").replace(/\.$/, ".*"));
}

const fichiers = (dossier: string): string[] =>
  readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return fichiers(chemin);
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [chemin] : [];
  });

const absentes = (cles: string[]) => [...new Set(cles)].filter((c) => !trouverReglageFacecam(c));

describe("balayage de src/", () => {
  it("toute clé face caméra écrite dans src/ est au registre", () => {
    const cles = fichiers("src").flatMap((f) => clesLues(readFileSync(f, "utf8")));
    expect(cles.length, "le balayage doit voir les clés existantes").toBeGreaterThan(15);
    expect(absentes(cles)).toEqual([]);
  });

  it("une clé inventée le fait rougir", () => {
    const faux = 'const A = "facecam.inventee";\nconst B = (id: string) => `facecamAnimee.inventee.${id}`;\n// "facecam.commentaire"';
    expect(absentes(clesLues(faux))).toEqual(["facecam.inventee", "facecamAnimee.inventee.*"]);
  });
});
