/** D-13 : la règle pure des captures (lecture, validation, placement sur les mots) et les zones cachées. */
import { describe, expect, it } from "vitest";
import { zoneEnPixels } from "@/components/facecam/parcours/masquer-capture";
import { CAPTURES_MAX, lireCaptures, lireZone, placerCaptures, type CaptureFacecam } from "@/domaine/captures-facecam";

const capture = (id: string, x: Partial<CaptureFacecam> = {}): CaptureFacecam => ({ id, fichierId: `f-${id}`, nom: "Capture 1", phrase: "", largeur: 100, hauteur: 200, rienACacher: false, zonesCachees: 1, valideLe: "2026-01-01T00:00:00.000Z", ...x });
const mots = (texte: string) => texte.split(" ").map((mot, k) => ({ mot, debutSec: k, finSec: k + 0.5 }));

describe("D-13 · lire les captures", () => {
  it("une capture illisible, non validée ou retirée est écartée", () => {
    const brut = [capture("a"), capture("b", { valideLe: "" }), capture("c", { zonesCachees: 0 }), capture("d", { zonesCachees: 0, rienACacher: true }), { ...capture("e"), retireLe: "2026-01-02" }, capture("f", { largeur: 0 }), null, "x"];
    expect(lireCaptures(brut).map((c) => c.id)).toEqual(["a", "d"]);
    expect(lireCaptures(undefined)).toEqual([]);
    expect(CAPTURES_MAX).toBe(6);
  });
});

describe("D-10 · la zone à regarder", () => {
  it("facultative ; illisible : absente, la capture reste", () => {
    const zone = { x: 0.1, y: 0.2, l: 0.5, h: 0.3 };
    expect(lireCaptures([capture("a", { zone })])[0].zone).toEqual(zone);
    for (const mauvaise of [null, "x", { x: 0, y: 0, l: 0, h: 1 }, { x: 0.8, y: 0, l: 0.5, h: 1 }, { x: -0.1, y: 0, l: 0.5, h: 1 }, { x: 0, y: 0, l: 0.5 }]) {
      const lues = lireCaptures([{ ...capture("a"), zone: mauvaise }]);
      expect(lues).toHaveLength(1);
      expect(lues[0].zone).toBeUndefined();
    }
  });
});

describe("D-13 · placer les captures sur les mots dits", () => {
  const dits = mots("Voici mon tableau de bord, et voici le tableau de bord du soir.");

  it("phrase entière, accents et ponctuation ignorés, première occurrence", () => {
    expect(placerCaptures([capture("a", { phrase: "TABLEAU de bord" })], dits).placees).toEqual([{ id: "a", mot: 2, debutSec: 2 }]);
  });

  it("sinon la plus longue suite d'au moins trois mots", () => {
    expect(placerCaptures([capture("a", { phrase: "regardez le tableau de bord bleu" })], dits).placees).toEqual([{ id: "a", mot: 7, debutSec: 7 }]);
  });

  it("phrase introuvable ou vide : dite introuvable, jamais placée au hasard", () => {
    const r = placerCaptures([capture("a", { phrase: "mon agenda partagé" }), capture("b", { phrase: "" }), capture("c", { phrase: "bord bleu" })], dits);
    expect(r).toEqual({ placees: [], introuvables: ["a", "b", "c"] });
  });

  it("deux captures au même moment : la seconde est introuvable", () => {
    const r = placerCaptures([capture("a", { phrase: "mon tableau" }), capture("b", { phrase: "mon tableau" })], dits);
    expect(r.placees.map((p) => p.id)).toEqual(["a"]);
    expect(r.introuvables).toEqual(["b"]);
  });
});

describe("D-13 · zones cachées", () => {
  it("agrandies de 4 px de chaque côté, sans sortir de l'image", () => {
    expect(zoneEnPixels({ x: 0.1, y: 0.2, l: 0.5, h: 0.1 }, 1000, 1000)).toEqual({ x: 96, y: 196, l: 508, h: 108 });
    expect(zoneEnPixels({ x: 0, y: 0, l: 1, h: 1 }, 300, 200)).toEqual({ x: 0, y: 0, l: 300, h: 200 });
  });
});

describe("X-23d · lire une zone", () => {
  it("juste : rendue ; hors de l'image, vide ou illisible : rien", () => {
    expect(lireZone({ x: 0, y: 0, l: 1, h: 1 })).toEqual({ x: 0, y: 0, l: 1, h: 1 });
    for (const z of [null, "a", { x: -0.1, y: 0, l: 0.5, h: 0.5 }, { x: 0, y: 0, l: 0, h: 0.5 }]) expect(lireZone(z)).toBeUndefined();
  });
});
