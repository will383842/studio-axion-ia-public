/** D-07 : la règle pure qui rend une plaquette conforme au face caméra, ou dit pourquoi elle est écartée. */
import { describe, expect, it } from "vitest";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { HORS_FACE_CAMERA, LIMITES, adapterPlaquette, dureeMinimale } from "@/moteurs/montage-facecam/plaquettes-face-camera";

const el = (id: string, x: Partial<ElementV4Plan> = {}): ElementV4Plan => ({ id, debut: 10, fin: 11.8, ...x });
const lignes = (n: number) => Array.from({ length: n }, (_, k) => ({ texte: `point ${k + 1}`, a: 10 + k * 0.2 }));
const gardee = (e: ElementV4Plan, borne = 60): ElementV4Plan => {
  const r = adapterPlaquette(e, borne);
  if (!("element" in r)) throw new Error(`écartée : ${r.ecartee}`);
  return r.element;
};

describe("D-07 · adapterPlaquette", () => {
  it("le bandeau de nom ne revient pas", () => {
    expect(HORS_FACE_CAMERA).toEqual(["BadgeProfil"]);
    expect(adapterPlaquette(el("BadgeProfil"), 60)).toEqual({ ecartee: "hors-face-camera" });
  });

  it("limites du plan", () => {
    expect(LIMITES).toEqual({ elements: 3, motsParLigne: 2, motsEnTete: 3, poseMinSec: 1.2, poseChiffreSec: 0.5 });
    expect(Object.isFrozen(LIMITES)).toBe(true);
  });

  it.each(["CarteChecklist", "CarteStatuts", "RangeePastilles"])("%s : une liste de quatre ou cinq est écartée, jamais tronquée", (id) => {
    for (const n of [4, 5]) expect(adapterPlaquette(el(id, { lignes: lignes(n) }), 60)).toEqual({ ecartee: "trop-d-elements" });
    expect(gardee(el(id, { lignes: lignes(3), fin: 12.4 })).lignes).toHaveLength(3);
  });

  it("un texte long est gardé tel quel : c'est le dessin qui l'ajuste", () => {
    const e = el("EtiquetteTete", { fin: 12, mots: ["une ligne de beaucoup plus de deux mots"] });
    expect(gardee(e)).toBe(e);
  });

  it("1 s demandée : la fin est repoussée pour 1,2 s de pose", () => {
    const e = el("EtiquetteTete", { fin: 11 });
    const r = gardee(e);
    expect(r.fin - r.debut).toBeCloseTo(dureeMinimale(e), 6);
    expect(dureeMinimale(e)).toBeGreaterThanOrEqual(LIMITES.poseMinSec + 0.4);
    expect(e.fin).toBe(11); // l'élément reçu n'est pas modifié
  });

  it("place insuffisante avant la borne : écartée", () => {
    expect(adapterPlaquette(el("EtiquetteTete", { fin: 11 }), 11.2)).toEqual({ ecartee: "trop-court" });
  });

  it("plus long que la durée haute de la fiche : écartée", () => {
    // EtiquetteTete : 2 s au plus ; sa seconde ligne n'arrive qu'à 1,8 s.
    expect(adapterPlaquette(el("EtiquetteTete", { instants: [10, 11.8] }), 60)).toEqual({ ecartee: "trop-long" });
  });

  it("un chiffre arrêté reste posé 36 images avant la sortie", () => {
    // Chrono : le défilement part à 1,5 s et dure 14 images ; 36 images de pose puis 6 de sortie.
    const e = el("Chrono", { nombre: 120, instants: [11.5] });
    expect(dureeMinimale(e)).toBeCloseTo((45 + 14 + 36 + 6) / 30, 6);
    const jauge = el("JaugePourcentage", { nombre: 40, instants: [10.2, 11.9] });
    expect(dureeMinimale(jauge)).toBeGreaterThanOrEqual(1.9 + 1.2 + 0.2 - 1e-9);
  });

  it.each([
    ["EtiquetteTete", { mots: ["a"] }, 10 + 36 + 9],
    ["MotSaute", { mots: ["a"] }, 14 + 36 + 9],
    // Arrivée de la sur-étiquette à l'image 23, posée à la 33.
    ["MotSaute", { mots: ["a", "sur"] }, 33 + 36 + 9],
    ["RangeePastilles", { lignes: lignes(3) }, 22 + 36 + 15],
    ["CarteChecklist", { lignes: lignes(3) }, 32 + 36 + 6],
  ])("%s : entrée, 36 images de pose, puis sa sortie", (id, x, images) => {
    expect(dureeMinimale(el(id, x))).toBeCloseTo(images / 30, 6);
  });

  it("en mode uni seulement, la durée haute monte jusqu'au minimum", () => {
    // MotSaute : 1,8 s au plus à la fiche, 2,6 s nécessaires avec la sur-étiquette.
    const e = el("MotSaute", { mots: ["a", "sur"] });
    expect(adapterPlaquette(e, 60)).toEqual({ ecartee: "trop-long" });
    expect(adapterPlaquette(e, 60, false)).toEqual({ ecartee: "trop-long" });
    const r = adapterPlaquette(e, 60, true);
    expect("element" in r && r.element.fin - r.element.debut).toBeCloseTo(78 / 30, 6);
    expect(adapterPlaquette(e, 12, true)).toEqual({ ecartee: "trop-court" });
  });

  it("une plaquette hors des neuf n'est pas touchée (D-08 à D-10 les reprennent)", () => {
    const e = el("Interjection", { fin: 10.8 });
    expect(gardee(e)).toBe(e);
  });
});
