/** C-12 · les mots forts (emphase, chiffre, début d'idée) et les densités de plans. PUR. */
import { describe, expect, it } from "vitest";
import { debutsIdee, DENSITES_PLANS, motsForts, NOMS_DENSITE, PLAN_AJOUTE_MIN_SEC } from "@/briques/realisation/mots-forts";
import type { MotHorodate } from "@/domaine/types";

/** Un mot toutes les 0,5 s. */
const dits = (texte: string): MotHorodate[] => texte.split(" ").map((mot, i) => ({ mot, debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
const forts = (mots: MotHorodate[], emphase: string[] = [], blocs?: string[]) => motsForts(mots, { emphase }, debutsIdee(mots, blocs)).map((m) => [m.mot, m.raison]);

describe("C-12 · mots forts", () => {
  it("la longueur ne compte plus", () => {
    expect(forts(dits("il faut naturellement une organisation solide"))).toEqual([]);
  });

  it("un chiffre ; plusieurs chiffres de suite : le premier", () => {
    expect(forts(dits("nous gagnons 32 % de temps"))).toEqual([["32", "chiffre"]]);
    expect(forts(dits("il y a 67 000 dossiers"))).toEqual([["67", "chiffre"]]);
  });

  it("un mot mis en valeur, même derrière une apostrophe ; une expression : son premier mot", () => {
    expect(forts(dits("voici l'entreprise et son devis signé"), ["entreprise"])).toEqual([["l'entreprise", "emphase"]]);
    expect(forts(dits("un gain de temps et de place"), ["Gain de temps"])).toEqual([["gain", "emphase"]]);
    expect(forts(dits("un gain de place"), ["gain de temps"])).toEqual([]);
  });

  it("début de bloc, retrouvé dans l'ordre par ses trois premiers mots ; jamais le premier mot de la vidéo", () => {
    const mots = dits("bonjour à tous voici la méthode voici la suite enfin");
    const blocs = ["Bonjour à tous.", "Voici la méthode.", "Voici la suite, enfin."];
    expect(debutsIdee(mots, blocs)).toEqual([3, 6]);
    expect(forts(mots, [], blocs)).toEqual([["voici", "idee"], ["voici", "idee"]]);
  });

  it("sans script : ponctuation forte ET blanc d'au moins 0,4 s", () => {
    const mots: MotHorodate[] = [
      { mot: "fini.", debutSec: 0, finSec: 0.4 },
      { mot: "ensuite", debutSec: 0.9, finSec: 1.2 },
      { mot: "ceci.", debutSec: 1.3, finSec: 1.5 },
      { mot: "collé", debutSec: 1.6, finSec: 1.9 },
      { mot: "puis", debutSec: 2.5, finSec: 2.8 },
    ];
    expect(debutsIdee(mots)).toEqual([1]);
  });

  it("une seule raison par mot, la première de la table ; l'horodatage est gardé", () => {
    const mots = dits("alors 40 clients");
    expect(motsForts(mots, { emphase: ["40"] }, [1])).toEqual([{ ...mots[1], raison: "emphase" }]);
  });

  it("les densités et leurs noms", () => {
    expect(NOMS_DENSITE).toEqual({ calme: "Calme", normal: "Normal", vif: "Vif" });
    expect(DENSITES_PLANS).toEqual({
      calme: { min: 3, vise: 4.5, haut: 6, max: 6, rythme: "sobre" },
      normal: { min: 2, vise: 2.5, haut: 3, max: 6, rythme: "equilibre" },
      vif: { min: 1.2, vise: 1.75, haut: 2, max: 4, rythme: "dynamique" },
    });
    expect(PLAN_AJOUTE_MIN_SEC).toBe(1.2);
  });
});
