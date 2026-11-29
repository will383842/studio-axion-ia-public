/**
 * V1c-b : bornes de la vidéo d'épingle — `raisonsVideoEpingle` de `fournisseurs/types`.
 * Ratio 9:16 à ± 1 % des deux côtés, mesures absentes ou non finies (0, négatif, NaN, Infinity),
 * bornes exactes acceptées, et messages de refus mot pour mot. Aucun mock, aucun réseau.
 */
import { describe, expect, it } from "vitest";
import { raisonsVideoEpingle, type VideoEpingle } from "@/fournisseurs/types";

const GO = 1_073_741_824;
const RATIO = 9 / 16;
const VIDEO: VideoEpingle = { mime: "video/mp4", largeur: 1080, hauteur: 1920, dureeSec: 10, taille: 5 * 1024 * 1024 };
const video = (p: Partial<VideoEpingle> = {}): VideoEpingle => ({ ...VIDEO, ...p });

/** Vidéo dont le ratio (largeur / hauteur) vaut 9:16 × `facteur`. */
const videoRatio = (facteur: number): VideoEpingle => video({ largeur: 1080, hauteur: 1080 / (RATIO * facteur) });
/** Vidéo dont le ratio (largeur / hauteur) vaut 9:16 ÷ `facteur` (l'autre côté de la borne). */
const videoRatioInverse = (facteur: number): VideoEpingle => video({ largeur: 1080, hauteur: 1080 / (RATIO / facteur) });

describe("V1c-b · vidéo conforme", () => {
  it("n'oppose aucune raison", () => {
    expect(raisonsVideoEpingle(VIDEO)).toEqual([]);
  });
});

describe("V1c-b · ratio 9:16 à ± 1 % des deux côtés", () => {
  it("accepte un écart de 0,9 % au-dessus et en dessous de 9:16", () => {
    expect(raisonsVideoEpingle(videoRatio(1.009))).toEqual([]);
    expect(raisonsVideoEpingle(videoRatioInverse(1.009))).toEqual([]);
  });

  it("refuse un écart de 1,1 % au-dessus et en dessous de 9:16", () => {
    expect(raisonsVideoEpingle(videoRatio(1.011))).not.toEqual([]);
    expect(raisonsVideoEpingle(videoRatioInverse(1.011))).not.toEqual([]);
  });
});

describe("V1c-b · taille absente ou hors borne", () => {
  it("refuse une taille inconnue : 0, -1, NaN", () => {
    for (const taille of [0, -1, Number.NaN]) {
      expect(raisonsVideoEpingle(video({ taille }))).toContain("la taille de la vidéo est inconnue");
    }
  });

  it("refuse une taille non finie : Infinity", () => {
    expect(raisonsVideoEpingle(video({ taille: Number.POSITIVE_INFINITY }))).toContain("la taille de la vidéo est inconnue");
  });

  it("refuse 1 Go + 1 octet avec « 1 Go »", () => {
    const raisons = raisonsVideoEpingle(video({ taille: GO + 1 }));
    expect(raisons).toHaveLength(1);
    expect(raisons[0]).toContain("1 Go");
  });

  it("accepte la borne exacte de 1 Go", () => {
    expect(raisonsVideoEpingle(video({ taille: GO }))).toEqual([]);
  });
});

describe("V1c-b · durée absente ou hors bornes", () => {
  it("refuse une durée nulle ou illisible : 0 et NaN", () => {
    expect(raisonsVideoEpingle(video({ dureeSec: 0 }))).toContain("la vidéo doit durer de 4 secondes à 5 minutes");
    expect(raisonsVideoEpingle(video({ dureeSec: Number.NaN }))).toContain("la durée de la vidéo est inconnue");
  });

  it("refuse une durée non finie : Infinity", () => {
    expect(raisonsVideoEpingle(video({ dureeSec: Number.POSITIVE_INFINITY }))).toContain("la durée de la vidéo est inconnue");
  });

  it("refuse 3 s et 301 s avec « 4 secondes à 5 minutes »", () => {
    expect(raisonsVideoEpingle(video({ dureeSec: 3 }))[0]).toContain("4 secondes à 5 minutes");
    expect(raisonsVideoEpingle(video({ dureeSec: 301 }))[0]).toContain("4 secondes à 5 minutes");
  });

  it("accepte les bornes exactes de 4 s et 300 s", () => {
    expect(raisonsVideoEpingle(video({ dureeSec: 4 }))).toEqual([]);
    expect(raisonsVideoEpingle(video({ dureeSec: 300 }))).toEqual([]);
  });
});

describe("V1c-b · largeur et hauteur absentes ou non finies", () => {
  it("refuse largeur 0, NaN et Infinity", () => {
    expect(raisonsVideoEpingle(video({ largeur: 0, hauteur: 1920 }))).not.toEqual([]);
    for (const largeur of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(raisonsVideoEpingle(video({ largeur, hauteur: 1920 }))).toContain("les dimensions de la vidéo sont inconnues");
    }
  });

  it("refuse largeur et hauteur toutes deux infinies", () => {
    expect(raisonsVideoEpingle(video({ largeur: Number.POSITIVE_INFINITY, hauteur: Number.POSITIVE_INFINITY }))).toContain(
      "les dimensions de la vidéo sont inconnues",
    );
  });

  it("refuse hauteur 0", () => {
    expect(raisonsVideoEpingle(video({ hauteur: 0 }))).not.toEqual([]);
  });

  it("refuse hauteur NaN et Infinity", () => {
    expect(raisonsVideoEpingle(video({ hauteur: Number.NaN }))).toContain("les dimensions de la vidéo sont inconnues");
    expect(raisonsVideoEpingle(video({ hauteur: Number.POSITIVE_INFINITY }))).toContain("les dimensions de la vidéo sont inconnues");
  });

  it("refuse une largeur sous 1 080 px avec le message « 1 080 px »", () => {
    const raisons = raisonsVideoEpingle(video({ largeur: 1079, hauteur: 1918 }));
    expect(raisons).toHaveLength(1);
    expect(raisons[0]).toContain("1 080 px");
  });
});
