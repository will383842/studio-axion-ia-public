/** C-09 : trois ambiances de couleur (Intérieur, Extérieur, Aucune) à la place de noms techniques. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LUT_AUCUNE, LUTS_AXION } from "@/donnees/luts-axion";
import { ambianceConseillee, ambianceDeLut, INTENSITE_DEPART, lutPourAmbiance, NOMS_AMBIANCE } from "@/domaine/ambiance-image";
import type { MotHorodate } from "@/domaine/types";
import { habillageFacecam } from "@/moteurs/montage-facecam/habillage";
import { interditDemande } from "@/moteurs/montage-facecam/monteur/interdits";

describe("les trois ambiances", () => {
  it("noms, LUT et intensité de départ", () => {
    expect(NOMS_AMBIANCE).toEqual({ interieur: "Intérieur", exterieur: "Extérieur", aucune: "Aucune" });
    expect([lutPourAmbiance("interieur"), lutPourAmbiance("exterieur"), lutPourAmbiance("aucune")]).toEqual(["lut-axion-doux", "lut-axion-naturel", LUT_AUCUNE]);
    expect(INTENSITE_DEPART).toBe(40);
  });

  it("les deux LUT existent déjà", () => {
    const ids = LUTS_AXION.map((l) => l.id);
    expect(ids).toContain(lutPourAmbiance("interieur"));
    expect(ids).toContain(lutPourAmbiance("exterieur"));
  });

  it("l'ambiance d'une LUT ; une autre est « avancée », rien de choisi est null", () => {
    expect(["lut-axion-doux", "lut-axion-naturel", LUT_AUCUNE, "lut-axion-nuit"].map(ambianceDeLut)).toEqual(["interieur", "exterieur", "aucune", "avancee"]);
    expect([ambianceDeLut(null), ambianceDeLut(undefined)]).toEqual([null, null]);
  });

  it.each([
    [[80, 0, 8], "interieur"],
    [[80, 0, 20], "interieur"],
    [[80, 0, 3.9], "exterieur"],
    [[80, 0, -6], "exterieur"],
    [[80, 0, 4], null],
    [[80, 0, 7.9], null],
    [[80, 0], null],
    [[80, 0, Number.NaN], null],
  ] as const)("mur %j : conseil %s", (murLab, attendu) => {
    expect(ambianceConseillee({ murLab })).toBe(attendu);
  });

  it("sans mesure du mur : aucun conseil", () => expect(ambianceConseillee({})).toBeNull());
});

const reel = JSON.parse(readFileSync("tests/fixtures/img7747-v2-montage-reel.json", "utf-8")) as { mots: MotHorodate[] };

describe("la couleur reste sous l'habillage", () => {
  it("la demande d'habillage ne porte la LUT que pour les images d'illustration : l'orange de la charte ne bouge pas", () => {
    const base = { pisteMonteeCle: "facecam/v/montage.mov", dureeSec: 100, mots: reel.mots.filter((m) => m.finSec <= 100), prefixeCartes: "facecam/v/cartes" };
    const avec = habillageFacecam({ ...base, lookLutCle: "bibliotheque/essai.cube", lookLutIntensite: 0.4 }).entree as unknown as Record<string, unknown>;
    expect(avec.lookBroll).toEqual({ lutCle: "bibliotheque/essai.cube", intensite: 0.4 });
    const reste = Object.entries(avec).filter(([cle]) => cle !== "lookBroll");
    expect(JSON.stringify(reste)).not.toContain("essai.cube");
    expect(habillageFacecam(base).entree).not.toHaveProperty("lookBroll");
  });
});

describe("refus et permis", () => {
  it("les couleurs de film restent refusées ; les ambiances ne le sont pas", () => {
    expect(interditDemande("mets un look cinéma")).not.toBeNull();
    for (const demande of ["mets l'ambiance intérieur", "mets l'ambiance extérieur", "une teinte plus forte"]) expect(interditDemande(demande)).toBeNull();
  });
});
