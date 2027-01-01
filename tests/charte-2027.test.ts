import { describe, expect, it } from "vitest";
import { COULEURS_CHARTE, PALETTE, POLICE, contrasteWcag } from "../src/briques/charte/axion-2026";
import {
  CHARTE_2027,
  autoriserPaire2027,
  estCouleur2027,
  type CouleurCharte2027,
} from "../src/briques/charte/charte-2027";
import { defauts } from "./charte/garde-charte";

const VALEURS = {
  encre: "#14100E",
  ivoire: "#FAF8F3",
  texteClair: "#F7F3EA",
  contour: "#2A2520",
  orangeBrique: "#B23F16",
  corail: "#EB8560",
};

describe("charte 2027", () => {
  it("porte son nom, sa version, ses six couleurs, ses polices et ses règles", () => {
    expect(CHARTE_2027).toEqual({
      nom: "axion-2027",
      version: "1",
      couleurs: VALEURS,
      polices: { principale: "Manrope", graisses: { titre: 800, texte: 600 }, accentTitre: "Fraunces" },
      regles: { motsAccentParTitre: 1, corailSurFondSombreSeulement: true, flousAnimes: false },
    });
  });

  it("est figée, à tous les niveaux", () => {
    const { couleurs, polices, regles } = CHARTE_2027;
    for (const objet of [CHARTE_2027, couleurs, polices, polices.graisses, regles]) {
      expect(Object.isFrozen(objet)).toBe(true);
    }
  });

  it("reconnaît ses couleurs, quelle que soit la casse", () => {
    for (const hex of Object.values(VALEURS)) {
      expect(estCouleur2027(hex)).toBe(true);
      expect(estCouleur2027(hex.toLowerCase())).toBe(true);
    }
  });

  it("refuse un bleu, un turquoise et une valeur qui n'est pas une couleur", () => {
    for (const valeur of ["#0000FF", "#40E0D0", "encre", ""]) expect(estCouleur2027(valeur)).toBe(false);
  });

  it.each<[CouleurCharte2027, CouleurCharte2027]>([
    ["encre", "ivoire"],
    ["texteClair", "encre"],
    ["orangeBrique", "ivoire"],
    ["corail", "encre"],
    ["corail", "contour"],
  ])("permet %s sur %s (contraste d'au moins 4,5)", (avantPlan, fond) => {
    expect(contrasteWcag(VALEURS[avantPlan], VALEURS[fond])).toBeGreaterThanOrEqual(4.5);
    expect(() => autoriserPaire2027(avantPlan, fond)).not.toThrow();
  });

  it("refuse le corail hors fond sombre", () => {
    expect(() => autoriserPaire2027("corail", "ivoire")).toThrow(/fond encre ou contour/);
    // Contraste suffisant, mais fond ni encre ni contour : la règle du corail s'applique quand même.
    expect(() => autoriserPaire2027("corail", "corail")).toThrow(/fond encre ou contour/);
  });

  it("refuse une paire trop peu contrastée", () => {
    expect(() => autoriserPaire2027("ivoire", "texteClair")).toThrow(/contraste/);
    expect(() => autoriserPaire2027("encre", "contour")).toThrow(/contraste/);
    expect(() => autoriserPaire2027("encre", "orangeBrique")).toThrow(/contraste 3\.26/);
  });
});

describe("l'exception 2027 de la garde de charte", () => {
  const CHEMIN = "src/briques/charte/charte-2027.ts";
  const source = Object.values(VALEURS)
    .map((hex, i) => `const c${i} = "${hex}";`)
    .join("\n");
  const neuves = Object.values(VALEURS).filter((hex) => !COULEURS_CHARTE.includes(hex));

  it("accepte les couleurs 2027 dans le fichier de la charte 2027", () => {
    expect(defauts(source, CHEMIN)).toEqual([]);
  });

  it("les refuse dans tout autre fichier", () => {
    for (const autre of ["src/briques/charte/autre.ts", `ailleurs/${CHEMIN}`, ""]) {
      expect(defauts(source, autre)).toEqual(neuves.map((hex) => `couleur ${hex}`));
    }
  });

  it("refuse une septième couleur, même dans ce fichier", () => {
    expect(defauts(`${source}\nconst c6 = "#0000FF";`, CHEMIN)).toEqual(["couleur #0000FF"]);
  });
});

describe("la charte actuelle n'a pas bougé", () => {
  const PALETTE_ACTUELLE = {
    ivoire: "#FAF9F5",
    gris: "#E8E6DC",
    noir: "#141413",
    terracotta: "#B23F16",
    orange: "#D97757",
    grisSurNoir: "#B0AEA5",
    reussite: "#5E7050",
    blanc: "#FFFFFF",
    survol: "#8F3412",
    texteSecondaire: "#5E5D59",
    erreurFilet: "#B8341C",
  };

  it("garde sa palette, sa police et ses couleurs permises", () => {
    expect(PALETTE).toEqual(PALETTE_ACTUELLE);
    expect(POLICE).toBe("Manrope");
    expect(COULEURS_CHARTE).toEqual(Object.values(PALETTE_ACTUELLE));
  });

  it("n'accepte aucune couleur neuve de 2027", () => {
    const { orangeBrique, ...neuves } = VALEURS;
    expect(COULEURS_CHARTE).toContain(orangeBrique);
    for (const hex of Object.values(neuves)) expect(COULEURS_CHARTE).not.toContain(hex);
  });
});
