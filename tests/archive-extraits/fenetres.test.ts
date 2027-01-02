import { describe, expect, it } from "vitest";
import {
  LECTEUR_FENETRES,
  fenetresFacecam,
  MARGE_FENETRE_SEC,
  fenetresDuFormat,
  fenetresInconnues,
  fenetresParPlans,
  fenetresV4,
} from "@/briques/archive-extraits/fenetres";
import type { PlanFacecamAnimee } from "@/domaine/facecam-animee/plan";

function planV4(): PlanFacecamAnimee {
  return {
    duree: 60,
    elementsV4: [
      { id: "a", debut: 10, fin: 14 },
      { id: "b", debut: 20, fin: 24 },
      { id: "c", debut: 30, fin: 33 },
    ],
    fin: { debut: 55 },
  } as unknown as PlanFacecamAnimee;
}

describe("fenetresV4", () => {
  it("interdits : accroche, plaquettes avec marge, carte de fin ; visage = complément exact", () => {
    const f = fenetresV4(planV4());
    expect(MARGE_FENETRE_SEC).toBe(0.3);
    expect(f.inconnues).toBe(false);
    expect(f.interdits.map((i) => [i.debutSec, i.finSec, i.raison])).toEqual([
      [0, 5, "accroche"],
      [9.7, 14.3, "plaquette"],
      [19.7, 24.3, "plaquette"],
      [29.7, 33.3, "plaquette"],
      [55, 60, "carte-fin"],
    ]);
    expect(f.avecVisage.map((i) => [i.debutSec, i.finSec])).toEqual([
      [5, 9.7],
      [14.3, 19.7],
      [24.3, 29.7],
      [33.3, 55],
    ]);
  });
  it("fusionne les intervalles qui se touchent", () => {
    const p = { duree: 30, elementsV4: [{ id: "a", debut: 2, fin: 7 }], fin: { debut: 29 } } as unknown as PlanFacecamAnimee;
    const f = fenetresV4(p);
    expect(f.interdits[0]).toMatchObject({ debutSec: 0, finSec: 7.3 });
  });
  it("null → inconnues, sans erreur", () => {
    expect(fenetresV4(null)).toEqual(fenetresInconnues());
    expect(fenetresInconnues()).toEqual({ interdits: [], avecVisage: [], inconnues: true });
  });
});

describe("fenetresParPlans", () => {
  const plans = [
    { debutSec: 0, finSec: 4, sourceImage: "double" },
    { debutSec: 4, finSec: 8, sourceImage: "illustration", illustration: { source: "banque", verrouille: false, candidats: [] } },
    { debutSec: 8, finSec: 12, sourceImage: "rush" },
    { debutSec: 12, finSec: 16, sourceImage: "illustration", illustration: { source: "generee-ia", verrouille: false, candidats: [] } },
    { debutSec: 16, finSec: 20, sourceImage: "illustration", illustration: { source: "bibliotheque", verrouille: false, candidats: [] } },
  ] as Parameters<typeof fenetresParPlans>[0];
  it("tiers et visage", () => {
    const f = fenetresParPlans(plans);
    expect(f.inconnues).toBe(false);
    expect(f.interdits).toEqual([
      { debutSec: 4, finSec: 8, raison: "tiers" },
      { debutSec: 12, finSec: 16, raison: "tiers" },
    ]);
    expect(f.avecVisage.map((i) => [i.debutSec, i.finSec])).toEqual([[0, 4], [8, 12]]);
  });
});

describe("fenetresDuFormat", () => {
  it("aiguille par format et ne lève jamais", () => {
    expect(Object.keys(LECTEUR_FENETRES).sort()).toEqual(["avocat", "facecam", "facecam-animee"]);
    expect(fenetresDuFormat("cas-concret", {})).toEqual(fenetresInconnues());
    expect(fenetresDuFormat("facecam-animee", null)).toEqual(fenetresInconnues());
    expect(fenetresDuFormat("avocat", "n'importe quoi")).toEqual(fenetresInconnues());
    expect(fenetresDuFormat("facecam", undefined)).toEqual(fenetresInconnues());
    expect(fenetresDuFormat("facecam-animee", planV4()).interdits.length).toBe(5);
  });
  it("déterministe", () => {
    expect(fenetresDuFormat("facecam-animee", planV4())).toEqual(fenetresDuFormat("facecam-animee", planV4()));
  });
});

describe("fenetresFacecam (X-42)", () => {
  const projet = {
    elements: [
      { sorte: "carte", id: "c1", debutSec: 10, finSec: 14, etat: "pose" },
      { sorte: "effet", id: "e1", debutSec: 20, finSec: 22, etat: "pose" },
      { sorte: "carte", id: "c2", debutSec: 40, finSec: 44, etat: "rate" },
    ],
    reprise: { dureeSec: 60 },
  };
  const bornes = (l: { debutSec: number; finSec: number }[]) => l.map((i) => [i.debutSec, i.finSec]);

  it("accroche et éléments posés interdits, avec la marge ; le reste est avec visage", () => {
    const f = fenetresFacecam(projet);
    expect(f.inconnues).toBe(false);
    expect(bornes(f.interdits)).toEqual([[0, 5], [9.7, 14.3], [19.7, 22.3]]);
    expect(bornes(f.avecVisage)).toEqual([[5, 9.7], [14.3, 19.7], [22.3, 60]]);
  });
  it("sans elements : les cartes automatiques posées", () => {
    const f = fenetresFacecam({ cartesAuto: [{ id: "a", etat: "posee", debutSec: 10, finSec: 14 }, { id: "b", etat: "ecartee", debutSec: 30, finSec: 34 }], reprise: { dureeSec: 60 } });
    expect(f.inconnues).toBe(false);
    expect(bornes(f.interdits)).toEqual([[0, 5], [9.7, 14.3]]);
  });
  it("ni elements ni cartes, ou projet illisible : fenêtres inconnues", () => {
    for (const p of [undefined, null, {}, { reprise: { dureeSec: 60 } }, { cartesAuto: [] }, "x"]) expect(fenetresFacecam(p)).toEqual(fenetresInconnues());
  });
  it("une version sans éléments posés ne garde que l'accroche", () => {
    expect(bornes(fenetresFacecam({ elements: [], reprise: { dureeSec: 30 } }).interdits)).toEqual([[0, 5]]);
  });
  it("durée absente : les interdits restent, rien n'est affirmé sur le visage", () => {
    const f = fenetresFacecam({ elements: projet.elements });
    expect(f.inconnues).toBe(true);
    expect(f.avecVisage).toEqual([]);
    expect(f.interdits.length).toBe(3);
  });
  it("le format face caméra passe par ce lecteur", () => {
    expect(fenetresDuFormat("facecam", projet)).toEqual(fenetresFacecam(projet));
  });
});

describe("fenetresFacecam : plaquettes d'animation (X-42b)", () => {
  const animation = {
    posees: [{ id: "a", debut: 10, fin: 14 }],
    formats: { "16:9": { posees: [{ id: "a", debut: 30, fin: 33 }] } },
  };
  const projet = (x: Record<string, unknown>) => ({ reprise: { dureeSec: 60, animation }, elements: [], ...x });
  const bornes = (f: ReturnType<typeof fenetresFacecam>) => f.interdits.map((i) => [i.debutSec, i.finSec, i.raison]);

  it("absentes de `elements` : interdites, pour tous les formats", () => {
    const f = fenetresFacecam(projet({}));
    expect(bornes(f)).toEqual([
      [0, 5, "accroche"],
      [9.7, 14.3, "plaquette"],
      [29.7, 33.3, "plaquette"],
    ]);
    expect(f.avecVisage.map((i) => [i.debutSec, i.finSec])).toEqual([[5, 9.7], [14.3, 29.7], [33.3, 60]]);
    expect(f.inconnues).toBe(false);
  });
  it("`elements` les a déjà : pas de seconde lecture", () => {
    const f = fenetresFacecam(projet({ elements: [{ sorte: "animation", id: "a", debutSec: 10, finSec: 14, etat: "pose" }] }));
    expect(bornes(f)).toEqual([[0, 5, "accroche"], [9.7, 14.3, "animation"]]);
  });
  it("seules les plaquettes sont connues : interdites, mais rien d'affirmé sur le reste", () => {
    const f = fenetresFacecam({ reprise: { dureeSec: 60, animation } });
    expect(f.inconnues).toBe(true);
    expect(f.avecVisage).toEqual([]);
    expect(f.interdits.length).toBe(3);
  });
  it("sans animation, ou illisible : résultat d'avant", () => {
    const avant = { interdits: [{ debutSec: 0, finSec: 5, raison: "accroche" }], avecVisage: [{ debutSec: 5, finSec: 60, raison: "visage" }], inconnues: false };
    for (const a of [undefined, null, "x", 3, {}, { posees: "x" }, { posees: [null, { debut: "1" }], formats: 2 }]) {
      expect(fenetresFacecam({ reprise: { dureeSec: 60, animation: a }, elements: [] })).toEqual(avant);
    }
    expect(fenetresFacecam({ reprise: { dureeSec: 60, animation: {} } })).toEqual(fenetresInconnues());
  });
});
