/** X-23a · la carte « écran en grand » et ses ordres (pur). Noms et textes inventés, aucune image. */
import { describe, expect, it } from "vitest";
import type { CaptureFacecam } from "@/domaine/captures-facecam";
import { miseEnPage } from "@/briques/motion";
import { preparerExpliquer, REFERENCE_CAPTURE, type CarteExpliquer } from "@/briques/motion/expliquer";
import { appliquerExpliquer, expliquerEncorePermis, ordresExpliquer, zoneDite } from "@/moteurs/montage-facecam/monteur/expliquer";
import { reglagesMonteurVides, type EtatMonteur, type PassageMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { MotMonteur } from "@/moteurs/montage-facecam/monteur/temps";

const capture = (id: string, x: Partial<CaptureFacecam> = {}): CaptureFacecam => ({
  id, fichierId: `f-${id}`, nom: `Capture ${id}`, phrase: "mon tableau de bord", largeur: 1920, hauteur: 1080,
  rienACacher: true, zonesCachees: 0, valideLe: "2026-01-01T00:00:00.000Z", ...x,
});
const PHRASE = "bonjour à tous voici mon tableau de bord et il change tout pour votre devis chaque matin avant de partir au travail avec les équipes";
const mots: MotMonteur[] = PHRASE.split(" ").map((mot, index) => ({ index, mot, debutPriseSec: index, finPriseSec: index + 0.4, monteeSec: index }));
const possibles = new Set<CarteExpliquer["sorte"]>(["ecran-en-grand"]);
const ordres = (demande: string, x: { captures?: CaptureFacecam[]; passages?: PassageMonteur[]; possibles?: ReadonlySet<CarteExpliquer["sorte"]> } = {}) =>
  ordresExpliquer(demande, { mots, captures: x.captures ?? [capture("a")], passages: x.passages ?? [], possibles: x.possibles ?? possibles });
const vide = (): EtatMonteur => ({ facecam: lireEntreesFacecam({}), reglages: reglagesMonteurVides() });
let n = 0;
const ctx = { mots, nouvelId: (p: string) => `${p}-${++n}` };
const poser = (demande: string, etat = vide(), captures = [capture("a")]) => {
  const r = ordres(demande, { captures, passages: etat.facecam.passages as PassageMonteur[] });
  if (!r || !("ordre" in r)) throw new Error(JSON.stringify(r));
  return appliquerExpliquer(etat, r.ordre, ctx);
};
const etatDe = (r: ReturnType<typeof poser>) => {
  if ("refus" in r) throw new Error(r.refus);
  return r;
};

describe("X-23a · poser", () => {
  it("sur la phrase enregistrée avec la capture, 5 secondes, à droite", () => {
    const r = ordres("montre ma capture en grand");
    expect(r).toMatchObject({ ordre: { type: "poser", debutMot: 4, carte: { sorte: "ecran-en-grand", captureId: "a", cote: "droite" } } });
    const p = etatDe(poser("montre ma capture en grand")).etat.facecam.passages[0] as PassageMonteur;
    expect(p).toMatchObject({ debutSec: 4, finSec: 9, operation: { type: "ajouterCarte", modele: null, html: null, textes: [], disposition: "plein-ecran", description: "Écran en grand : capture « Capture a »" } });
    expect(p.expliquer).toMatchObject({ captureId: "a" });
  });
  it("« quand je dis » et « à 0:12 »", () => {
    expect(ordres("montre ma capture en grand quand je dis « devis »")).toMatchObject({ ordre: { debutMot: 14 } });
    expect(ordres("montre ma capture en grand à 0:12")).toMatchObject({ ordre: { debutMot: 12 } });
    expect(ordres("montre ma capture en grand quand je dis « girafe »")).toMatchObject({ dire: expect.stringContaining("girafe") });
  });
  it("aucune capture, plusieurs captures, nom donné", () => {
    expect(ordres("montre ma capture en grand", { captures: [] })).toEqual({ dire: "Ajoutez d'abord une capture, dans « J'envoie »." });
    const deux = [capture("a"), capture("b")];
    expect(ordres("montre ma capture en grand", { captures: deux })).toEqual({ dire: "Laquelle ? « Capture a », « Capture b »." });
    expect(ordres("montre la capture b en grand", { captures: deux })).toMatchObject({ ordre: { carte: { captureId: "b" } } });
  });
  it("la légende ne vient que des guillemets, six mots au plus ; jamais inventée", () => {
    expect(ordres("montre ma capture en grand")).not.toHaveProperty("ordre.carte.legende");
    expect(ordres("montre ma capture en grand avec la légende « vos devis en un clic »")).toMatchObject({ ordre: { carte: { legende: "vos devis en un clic" } } });
    expect(ordres("montre ma capture en grand quand je dis « devis »")).not.toHaveProperty("ordre.carte.legende");
  });
  it("capacité absente : « Pas encore possible »", () => {
    expect(ordres("montre ma capture en grand", { possibles: new Set() })).toEqual({ dire: "Pas encore possible : l'écran en grand arrive avec la prochaine mise à jour." });
  });
  it("écran d'ordinateur entier : c'est dit ; avec une zone : non", () => {
    expect(etatDe(poser("montre ma capture en grand")).phrase).toContain("Le texte sera trop petit");
    expect(etatDe(poser("montre ma capture en grand, en haut à gauche")).phrase).not.toContain("trop petit");
  });
  it("passage déjà pris : refus avec l'instant", () => {
    const etat = etatDe(poser("montre ma capture en grand")).etat;
    const r = poser("montre ma capture en grand à 0:06", etat);
    expect(r).toMatchObject({ refus: expect.stringContaining("0:04") });
  });
  it("le reste du chat n'est pas pris", () => {
    for (const t of ["affiche le titre en grand", "mets le chiffre en grand à l'écran", "mets-moi à droite", "enlève la musique", "plus longtemps", "divise l'écran", "enlève-la"]) expect(ordres(t), t).toBeNull();
  });
});

describe("X-23a · régler et retirer", () => {
  const pose = () => etatDe(poser("montre ma capture en grand")).etat;
  const passages = (e: EtatMonteur) => e.facecam.passages as PassageMonteur[];
  it("plus longtemps, bornée à 8 s", () => {
    let e = pose();
    for (let i = 0; i < 6; i++) e = etatDe(poser("plus longtemps", e)).etat;
    expect(passages(e)[0].finSec - passages(e)[0].debutSec).toBe(8);
    for (let i = 0; i < 9; i++) e = etatDe(poser("moins longtemps", e)).etat;
    expect(passages(e)[0].finSec - passages(e)[0].debutSec).toBe(3);
  });
  it("côté et zone", () => {
    const e = etatDe(poser("montre le haut à droite", etatDe(poser("à gauche", pose())).etat)).etat;
    expect(passages(e)[0].expliquer).toMatchObject({ cote: "gauche", zone: { x: 2 / 3, y: 0, l: 1 / 3, h: 1 / 3 } });
  });
  it("enlève-la", () => {
    expect(passages(etatDe(poser("enlève-la", pose())).etat)).toEqual([]);
  });
  it("zoneDite : une case sur neuf", () => {
    expect(zoneDite("au milieu")).toEqual({ x: 1 / 3, y: 1 / 3, l: 1 / 3, h: 1 / 3 });
    expect(zoneDite("en bas à gauche")).toEqual({ x: 0, y: 2 / 3, l: 1 / 3, h: 1 / 3 });
    expect(zoneDite("à gauche")).toBeNull();
  });
});

describe("X-23a · expliquerEncorePermis", () => {
  const carte = { expliquer: { sorte: "ecran-en-grand", captureId: "a", largeur: 10, hauteur: 10, cote: "droite" } as CarteExpliquer };
  const autre = { expliquer: undefined };
  it("sans carte « expliquer » : le même objet", () => {
    const l = [autre];
    expect(expliquerEncorePermis(l, { mots: [] })).toBe(l);
    expect(expliquerEncorePermis(undefined, { mots: [] })).toBeUndefined();
  });
  it("capture retirée, ou lecture en panne : cette carte part, les autres restent", () => {
    expect(expliquerEncorePermis([carte, autre], { captures: [{ id: "a" }], mots: [] })).toHaveLength(2);
    expect(expliquerEncorePermis([carte, autre], { captures: [], mots: [] })).toEqual([autre]);
    expect(expliquerEncorePermis([carte, autre], { mots: [] })).toEqual([autre]);
  });
});

describe("X-23a · la place", () => {
  const tailles = [[1920, 1080], [1180, 2556], [800, 800], [3000, 600], [320, 240], [1080, 1920], [2560, 1440]];
  type P = { src: string; cadre: { x: number; y: number; l: number; h: number }; image: { x: number; y: number; l: number; h: number }; legende?: { x: number; y: number; l: number; h: number } };
  const props = (largeur: number, hauteur: number, ratio: "9:16" | "4:5" | "1:1", x: Partial<Extract<CarteExpliquer, { sorte: "ecran-en-grand" }>> = {}, ligne = 72) =>
    preparerExpliquer({ sorte: "ecran-en-grand", captureId: "a", largeur, hauteur, cote: "droite", ...x }, miseEnPage(ratio, "plein-ecran", 5), { ligneSousTitresPct: ligne }).parametres!.proprietes as unknown as P & { largeur: number; hauteur: number };
  it("rien ne déborde, rien n'est déformé, la référence et jamais une adresse", () => {
    for (const [l, h] of tailles) for (const zone of [undefined, zoneDite("au milieu")!]) for (const ratio of ["9:16", "4:5", "1:1"] as const) {
      const p = props(l, h, ratio, { zone });
      expect(p.src).toBe(`${REFERENCE_CAPTURE}a`);
      expect(p.cadre.x).toBeGreaterThanOrEqual(0);
      expect(p.cadre.y).toBeGreaterThanOrEqual(0);
      expect(p.cadre.x + p.cadre.l).toBeLessThanOrEqual(p.largeur);
      expect(p.cadre.y + p.cadre.h).toBeLessThanOrEqual(p.hauteur);
      expect(Math.abs(p.image.l / p.image.h / (l / h) - 1)).toBeLessThan(0.02);
    }
  });
  it("9:16 : jamais sous la personne (les deux côtés), ni sur les sous-titres", () => {
    for (const [l, h] of tailles) for (const cote of ["gauche", "droite"] as const) for (const ligne of [55, 62, 72]) {
      const p = props(l, h, "9:16", { cote, legende: "vos devis" }, ligne);
      expect(p.cadre.y).toBeGreaterThanOrEqual(192 + 405);
      expect(p.cadre.y + p.cadre.h).toBeLessThanOrEqual(Math.min(1267, (ligne / 100) * 1920 - 100));
      expect(p.cadre.l).toBeLessThanOrEqual(1000);
      expect(p.cadre.h).toBeLessThanOrEqual(630);
      const personne = cote === "gauche" ? [54, 378] : [702, 1026];
      expect(p.legende!.x + p.legende!.l <= personne[0] || p.legende!.x >= personne[1]).toBe(true);
    }
  });
});

describe("X-23d · le cadre dessiné à l'ajout", () => {
  const zone = { x: 0.1, y: 0.2, l: 0.4, h: 0.3 };
  const dessinee = () => [capture("a", { zone })];
  it("« montre ma capture en grand » l'emploie", () => {
    expect(ordres("montre ma capture en grand", { captures: dessinee() })).toMatchObject({ ordre: { carte: { zone, cote: "droite" } } });
    expect(ordres("montre ma capture en grand, à gauche", { captures: dessinee() })).toMatchObject({ ordre: { carte: { zone, cote: "gauche" } } });
  });
  it("la zone DITE gagne", () => {
    expect(ordres("montre ma capture en grand, en haut à droite", { captures: dessinee() })).toMatchObject({ ordre: { carte: { zone: zoneDite("en haut a droite") } } });
  });
});
