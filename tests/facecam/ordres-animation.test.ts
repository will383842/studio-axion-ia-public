/** D-23b, étapes 1 à 3 : la phrase dite, l'animation visée, les retouches préparées. PUR : aucun appel. */
import { describe, expect, it } from "vitest";
import { depuisElements, versTemps, type MotMonte } from "@/domaine/facecam-animation";
import { appliquerRetouches } from "@/moteurs/montage-facecam/animation-retouches";
import { animationsVues, lireOrdreAnimation, type LectureAnimation } from "@/moteurs/montage-facecam/monteur/ordres-animation";

/** Un mot par seconde pendant 60 s ; « devis » à 40, « 45 minutes » à 24, « 7 » dit deux fois. */
const DITS: Record<number, string> = { 24: "45", 25: "minutes", 40: "devis.", 50: "7", 55: "7" };
const mots: MotMonte[] = Array.from({ length: 60 }, (_, i) => ({ mot: DITS[i] ?? "boîte", debutSec: i, finSec: i + 0.8 }));
const bloc = depuisElements(
  [
    { id: "BadgeCompteur", debut: 12, fin: 14, motIndex: 12, mots: ["MINUTES"], nombre: 45 },
    { id: "CarteChecklist", debut: 31, fin: 34, motIndex: 31, mots: ["À FAIRE"], lignes: [{ texte: "Relancer", a: 31 }, { texte: "Noter", a: 32 }] },
    { id: "Interjection", debut: 47, fin: 48, motIndex: 47, mots: ["BOÎTE"] },
  ],
  mots,
  { moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 1 },
);
bloc.plaquettes[0].raison = "La durée se retient mieux écrite.";
const vues = animationsVues(bloc, mots);
const lire = (demande: string, x: Partial<Parameters<typeof lireOrdreAnimation>[1]> = {}): LectureAnimation =>
  lireOrdreAnimation(demande, { vues, mots, niveau: "equilibre", dureeSec: 60, occupes: [], ...x });
const retouches = (l: LectureAnimation) => (l && "retouches" in l ? l.retouches : []);
const dire = (l: LectureAnimation) => (l && "dire" in l ? l.dire : undefined);

describe("D-23b · ce qui est à l'écran", () => {
  it("un nom français, des instants, un texte, la raison", () => {
    expect(vues[0]).toEqual({ id: "p1", nom: "Badge compteur", debutSec: 12, finSec: 14, texte: "45 MINUTES", raison: "La durée se retient mieux écrite." });
    expect(vues.map((v) => v.id)).toEqual(["p1", "p2", "p3"]);
  });
});

describe("D-23b · retirer", () => {
  it("la bonne part : l'instant dit, le nom, l'instant du lecteur", () => {
    for (const d of ["Enlève l'animation à 0:32.", "retire la liste", "supprime la carte checklist"]) expect(retouches(lire(d)), d).toEqual([{ type: "retirer", id: "p2" }]);
    expect(retouches(lire("enlève cette animation", { instantSec: 47.5 }))).toEqual([{ type: "retirer", id: "p3" }]);
    expect(retouches(lire("enlève les deux premières"))).toEqual([{ type: "retirer", id: "p1" }, { type: "retirer", id: "p2" }]);
  });

  it("aucune à cet instant : rien, et c'est dit", () => {
    expect(dire(lire("enlève l'animation à 0:20"))).toContain("0:20");
  });

  it("deux possibles : une question, jamais au hasard", () => {
    const l = lire("enlève l'animation");
    expect(retouches(l)).toEqual([]);
    expect(dire(l)).toContain("Laquelle ?");
    expect(dire(l)).toContain("0:12");
  });

  it("remettre : la dernière retirée revient", () => {
    const apres = appliquerRetouches({ bloc, reserve: [], mots, retouches: [{ type: "retirer", id: "p2" }] }).bloc;
    const l = lire("remets l'animation", { vues: animationsVues(apres, mots), retirees: [bloc.plaquettes[1]] });
    const rendu = appliquerRetouches({ bloc: apres, reserve: [], mots, retouches: retouches(l) }).bloc;
    expect(rendu.plaquettes.map((p) => p.modele)).toEqual(["BadgeCompteur", "CarteChecklist", "Interjection"]);
    expect(dire(lire("remets l'animation"))).toBeTruthy();
  });
});

describe("D-23b · déplacer", () => {
  it("sur un mot dit, ou à un instant", () => {
    for (const d of ["déplace la liste sur « devis »", "déplace la liste sur devis", "déplace la liste quand je dis devis", "déplace la liste à 0:40"])
      expect(retouches(lire(d)), d).toEqual([{ type: "deplacer", id: "p2", mot: 40 }]);
  });

  it("mot absent, ou passage pris : dit, rien ne change", () => {
    expect(dire(lire("déplace la liste sur facture"))).toBe("Je n'entends pas « facture » dans la vidéo.");
    expect(dire(lire("déplace la liste à 0:12"))).toContain("déjà pris");
    expect(dire(lire("déplace la liste sur devis", { occupes: [{ debutSec: 39, finSec: 42 }] }))).toContain("déjà pris");
  });
});

describe("D-23b · ajouter", () => {
  it("un chiffre sur le mot dit", () => {
    const l = lire("ajoute un chiffre quand je dis 45");
    expect(retouches(l)).toMatchObject([{ type: "ajouter", plaquette: { modele: "BadgeCompteur", motDebut: 24, contenu: { nombre: 45, mots: ["minutes"] } } }]);
    const apres = appliquerRetouches({ bloc, reserve: [], mots, retouches: retouches(l) }).bloc;
    expect(apres.plaquettes).toHaveLength(4);
  });

  it("un nombre jamais dit : refus avec la raison", () => {
    expect(dire(lire("ajoute 80 %"))).toBe("Je n'entends pas « 80 » dans la vidéo.");
  });

  it("dit deux fois : on demande lequel ; l'instant tranche", () => {
    expect(dire(lire("ajoute un chiffre quand je dis 7"))).toMatch(/0:50.*0:55/);
    expect(retouches(lire("ajoute un chiffre quand je dis 7 à 0:55"))).toMatchObject([{ plaquette: { motDebut: 55 } }]);
  });

  it("sur une animation déjà posée : refus, avec l'instant", () => {
    const l = lire("ajoute un chiffre quand je dis 45", { occupes: [{ debutSec: 23, finSec: 27 }] });
    expect(retouches(l)).toEqual([]);
    expect(dire(l)).toContain("0:24");
  });
});

describe("D-23b · pourquoi, niveau coupé, le reste à Claude", () => {
  it("la raison gardée, sinon on le dit", () => {
    expect(dire(lire("pourquoi cette animation ?", { instantSec: 13 }))).toBe("La durée se retient mieux écrite.");
    expect(dire(lire("pourquoi la liste ?"))).toBe("Je n'ai pas gardé la raison de celle-ci.");
  });

  it("animations coupées", () => {
    expect(dire(lire("enlève la liste", { niveau: "aucun" }))).toBe("Les animations sont coupées : dites « plus d'animations » d'abord.");
  });

  it("la phrase entière ou rien", () => {
    for (const d of ["pourquoi le son est faible ?", "enlève la liste et fais une intro", "moins d'animations", "ajoute une liste à 0:30", "bruitages moins forts", "enlève les sous-titres", "coupe le début"]) expect([lire(d), lire(d, { niveau: "aucun" })], d).toEqual([null, null]);
  });
});

describe("RELECTURE-87 · ordres d'animation", () => {
  it("rien ne correspond et la phrase ne dit pas « animation » : Claude décide", () => {
    for (const d of ["enlève le titre", "retire la liste", "pourquoi la liste"]) expect(lire(d, { vues: [] }), d).toBeNull();
    expect(dire(lire("enlève l'animation", { vues: [] }))).toBe("Il n'y a aucune animation dans cette vidéo.");
  });

  it("un chiffre ajouté passe par la durée face caméra avant d'être posé", () => {
    // Débit rapide : « 45 » au mot 40 (8 s) ; sans adaptation la plaquette ne tenait qu'une fraction de seconde.
    const dits = Array.from({ length: 100 }, (_, i) => ({ mot: i === 40 ? "45" : i === 41 ? "%." : "boîte", debutSec: i * 0.2, finSec: i * 0.2 + 0.18 }));
    const lu = lire("Ajoute 45 %", { vues: [], mouvementUni: true, mots: dits, dureeSec: 20 });
    expect(dire(lu)).toBeUndefined();
    const [r] = retouches(lu);
    const p = r?.type === "ajouter" ? r.plaquette : undefined;
    const [e] = versTemps({ version: 1, moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 0, plaquettes: [p!] }, dits);
    expect(e.fin - e.debut).toBeGreaterThanOrEqual(2.2 - 1e-6);
  });
});

describe("D-16c · la scène a un nom", () => {
  it("« scène inventée », et « enlève l'animation à … » la retire aussi", () => {
    const mots = Array.from({ length: 12 }, (_, i) => ({ mot: `m${i}`, debutSec: i, finSec: i + 0.8 }));
    const b = depuisElements([{ id: "scene-inventee", debut: 2, fin: 6 }], mots, { moteur: "plaquettes-v4", niveau: "dynamique", numeroStyle: 0 });
    const vues = animationsVues(b, mots);
    expect(vues[0]!.nom).toBe("scène inventée");
    expect(lireOrdreAnimation("enlève l'animation à 0:03", { vues, mots, niveau: "dynamique", dureeSec: 12, occupes: [] })).toMatchObject({ retouches: [{ type: "retirer", id: "p1" }] });
  });
});
