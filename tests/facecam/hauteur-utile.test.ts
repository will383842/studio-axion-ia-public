/** Hauteur utile : l'échelle de la passe image, calculée sur ce que la vidéo finie peut montrer. Module pur. */
import { describe, expect, it } from "vitest";
import { echelleDeLaPasse, echelleInterdite, echelleSuffit, echelleUtile } from "@/moteurs/montage-facecam/hauteur-utile";

const VERTICALE_4K = { largeur: 2160, hauteur: 3840 };
const passe = (echelle?: unknown) => ({ id: "p", statut: "termine" as const, essais: 0, resultat: echelle === undefined ? {} : { echelle } });

describe("echelleUtile", () => {
  it("verticale 4K à 130 % : 2 496 px de haut", () => {
    const s = echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 130, cadresFormats: [] });
    expect(s).toBe(0.65);
    expect(s * 3840).toBeCloseTo(2496, 6);
  });
  it("suit la taille maximale, jamais les cadres réels du 9:16", () => {
    expect(echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 100, cadresFormats: [] })).toBe(0.5);
    expect(echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 115, cadresFormats: [] })).toBe(0.575);
  });
  it("une prise plus petite, ou à l'horizontale, n'est jamais agrandie ni réduite à 130 %", () => {
    for (const source of [{ largeur: 1080, hauteur: 1920 }, { largeur: 1920, hauteur: 1080 }, { largeur: 3840, hauteur: 2160 }])
      expect(echelleUtile({ source, tailleMaxPct: 130, cadresFormats: [] })).toBe(1);
  });
  it("un 16:9 tiré d'une prise verticale est borné par sa largeur", () => {
    const cadre = { x: 0, y: 1000, largeur: 2160, hauteur: 1214 };
    const s = echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 115, cadresFormats: [{ cadre, sortie: { largeur: 1920, hauteur: 1080 } }] });
    expect(s * 2160).toBeGreaterThanOrEqual(1920);
    expect(s).toBeLessThanOrEqual(1);
  });
  it("le cadre le plus étroit d'un format décide", () => {
    const sortie = { largeur: 1080, hauteur: 1080 };
    const cadresFormats = [2160, 1440].map((largeur) => ({ cadre: { x: 0, y: 0, largeur, hauteur: largeur }, sortie }));
    expect(echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 100, cadresFormats })).toBe(0.75);
  });
  it("jamais sous 0,3 (borne de la passe image)", () => {
    expect(echelleUtile({ source: { largeur: 8640, hauteur: 15360 }, tailleMaxPct: 100, cadresFormats: [] })).toBe(0.3);
  });
});

describe("échelle d'une passe faite", () => {
  it("un ancien conteneur (sans echelle) vaut 1", () => {
    expect(echelleDeLaPasse(undefined)).toBe(1);
    expect(echelleDeLaPasse(passe())).toBe(1);
    for (const v of ["0.5", 0, -1, 2, Number.NaN]) expect(echelleDeLaPasse(passe(v))).toBe(1);
    expect(echelleDeLaPasse(passe(0.65))).toBe(0.65);
  });
  it("tolérance de 0,005 ; style passé de 115 à 130 : passe à refaire", () => {
    expect(echelleSuffit(0.6476, 0.65)).toBe(true);
    expect(echelleSuffit(1, 0.65)).toBe(true);
    expect(echelleSuffit(0.575, 0.65)).toBe(false);
  });
});

describe("echelleInterdite", () => {
  const effet = { type: "effetRealisteIA", id: "e1", consigneVideo: "x", debutPriseSec: 1, finPriseSec: 3 };
  it("rien de demandé : permise", () => {
    expect(echelleInterdite({ entrees: {} })).toBe(false);
  });
  it("décor demandé : interdite", () => {
    expect(echelleInterdite({ entrees: { facecamDecorIa: true } })).toBe(true);
  });
  it("effet réaliste demandé : interdite", () => {
    expect(echelleInterdite({ entrees: { facecam: { passages: [{ id: "p1", type: "effet", debutSec: 1, finSec: 3, operation: effet }] } } })).toBe(true);
  });
});
