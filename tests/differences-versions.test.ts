/** X-21 · Ce qui a changé entre une version et son parent. Fonction pure. */
import { describe, expect, it } from "vitest";
import type { CompteRendu } from "@/domaine/compte-rendu-montage";
import { differencesVersions, type VersionComparable } from "@/domaine/differences-versions";
import { IMAGE_FACECAM_PAR_DEFAUT } from "@/domaine/facecam";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { reglagesMonteurVides } from "@/moteurs/montage-facecam/monteur/appliquer";

const compte = (p: Partial<CompteRendu> = {}): CompteRendu => ({ coupe: { nombre: 2, gagneSec: 4, avantSec: 60, apresSec: 56, details: [], aVerifier: 0 }, ajoute: [], pasPuFaire: [], inconnu: [], cout: null, phrase: "", aSurveiller: [], ...p });
const version = (p: Partial<VersionComparable> = {}): VersionComparable => ({ compteRendu: compte(), reglages: structuredClone(STYLE_NEUTRE), image: { ...IMAGE_FACECAM_PAR_DEFAUT }, monteur: reglagesMonteurVides(), formats: [], ...p });
const coupe = (nombre: number, apresSec = 56) => compte({ coupe: { nombre, gagneSec: 60 - apresSec, avantSec: 60, apresSec, details: [], aVerifier: 0 } });
const elements = (n: Partial<Record<"carte" | "animation", number>>) =>
  compte({ ajoute: Object.entries(n).map(([sorte, k]) => ({ sorte: sorte as "carte", libelle: "", instantsSec: Array.from({ length: k! }, (_, i) => i) })) });
const diff = (a: Partial<VersionComparable>, b: Partial<VersionComparable>) => differencesVersions(version(a), version(b));

describe("differencesVersions", () => {
  it("rien de changé : rien à dire", () => {
    expect(diff({}, {})).toEqual([]);
  });
  it("coupes : en plus, en moins, changées au-delà de 0,3 s", () => {
    expect(diff({}, { compteRendu: coupe(4) })).toEqual(["2 coupes en plus"]);
    expect(diff({}, { compteRendu: coupe(1) })).toEqual(["1 coupe en moins"]);
    expect(diff({}, { compteRendu: coupe(2, 55) })).toEqual(["coupes changées"]);
    expect(diff({}, { compteRendu: coupe(2, 55.9) })).toEqual([]);
  });
  it("éléments : par sorte, singulier et pluriel", () => {
    expect(diff({ compteRendu: elements({ carte: 1, animation: 3 }) }, { compteRendu: elements({ carte: 2, animation: 1 }) })).toEqual(["1 carte en plus", "2 animations retirées"]);
    expect(diff({ compteRendu: elements({ carte: 1 }) }, { compteRendu: elements({}) })).toEqual(["1 carte retirée"]);
  });
  it("réglages et image", () => {
    const style = structuredClone(STYLE_NEUTRE);
    style.couleurs.intensite = 10;
    style.visage.retouche = "soigne";
    style.plans.densite = "vif";
    expect(diff({}, { reglages: style })).toEqual(["couleurs changées", "visage : soigné", "plans : vif"]);
    expect(diff({}, { image: { ...IMAGE_FACECAM_PAR_DEFAUT, couleurs: "plus" } })).toEqual(["couleurs changées"]);
    expect(diff({}, { monteur: { ...reglagesMonteurVides(), teinte: "plus-chaud" } })).toEqual(["couleurs changées"]);
  });
  it("sous-titres corrigés et formats", () => {
    expect(diff({}, { monteur: { ...reglagesMonteurVides(), correctionsSousTitres: [{ ancien: "a", nouveau: "b" }] } })).toEqual(["sous-titres changés"]);
    expect(diff({}, { formats: ["1:1"] })).toEqual(["carré ajouté"]);
    expect(diff({ formats: ["1:1"] }, {})).toEqual(["carré retiré"]);
  });
  it("ordre : coupes, éléments, réglages, sous-titres, formats", () => {
    const style = structuredClone(STYLE_NEUTRE);
    style.visage.retouche = "soigne";
    expect(diff({}, { compteRendu: compte({ coupe: coupe(3).coupe, ajoute: elements({ carte: 1 }).ajoute }), reglages: style, monteur: { ...reglagesMonteurVides(), correctionsSousTitres: [{ ancien: "a", nouveau: "b" }] }, formats: ["16:9"] })).toEqual(["1 coupe en plus", "1 carte en plus", "visage : soigné", "sous-titres changés", "horizontal ajouté"]);
  });
  it("une ancienne version sans éléments : coupes et réglages seulement, jamais « 0 carte »", () => {
    const ancienne = compte({ coupe: coupe(1).coupe, inconnu: ["Cartes, effets, bruitages et animations : non mesuré pour cette version."] });
    const lignes = diff({ compteRendu: ancienne, formats: [] }, { compteRendu: elements({ carte: 2 }), formats: ["1:1"] });
    expect(lignes).toEqual(["1 coupe en plus"]);
    expect(lignes.join(" ")).not.toMatch(/carte|(^|\s)0\s/);
  });
});
