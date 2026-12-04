/**
 * COUPES-MOTS-MAL-PRONONCES, pièce 2 : la règle `motsMalPrononces` branchée dans `calculerCoupes`.
 * ÉTEINTE par défaut : le plan est identique à avant, sans clé `motsSuspects`. Allumée : chaque phrase du texte est
 * comparée à la transcription libre et les mots non entendus tels quels sont SIGNALÉS — aucune coupe ne change.
 */
import { describe, expect, it } from "vitest";
import type { MotHorodate } from "@/domaine/types";
import { calculerCoupes, REGLES_COUPES_PAR_DEFAUT } from "@/briques/coupes/index";

const P1 = "Bonjour à tous les amis.";
const P2 = "Nous aidons les artisans chaque jour.";
const TEXTE = `${P1} ${P2}`;
const DUREE = 6.5;

/** Pose des mots à la suite depuis `debut` (0,4 s par mot, 0,03 s entre deux). */
function poser(mots: string[], debut: number): MotHorodate[] {
  const sortie: MotHorodate[] = [];
  let t = debut;
  mots.forEach((mot, i) => {
    if (i > 0) t += 0.03;
    sortie.push({ mot, debutSec: +t.toFixed(3), finSec: +(t + 0.4).toFixed(3) });
    t += 0.4;
  });
  return sortie;
}

/** Prise alignée sur le texte : phrase 1 à 1 s, phrase 2 à 3,5 s. */
function prise(): MotHorodate[] {
  return [...poser(["Bonjour", "à", "tous", "les", "amis."], 1), ...poser(["Nous", "aidons", "les", "artisans", "chaque", "jour."], 3.5)];
}

/** Transcription libre qui entend tout le texte tel quel. */
const libresEntendus = (): MotHorodate[] => prise();

/** Transcription libre où « artisans » (phrase 2) est entendu « clients ». */
function libresAvecRemplacement(): MotHorodate[] {
  return [...poser(["Bonjour", "à", "tous", "les", "amis."], 1), ...poser(["Nous", "aidons", "les", "clients", "chaque", "jour."], 3.5)];
}

const plan = (regles: { motsMalPrononces: boolean }, motsLibres?: MotHorodate[]) =>
  calculerCoupes({ mots: prise(), dureeSec: DUREE, texteValide: TEXTE, ...(motsLibres ? { motsLibres } : {}), regles });

describe("COUPES-MOTS-MAL-PRONONCES · la règle est éteinte par défaut", () => {
  it("REGLES_COUPES_PAR_DEFAUT.motsMalPrononces vaut false", () => {
    expect(REGLES_COUPES_PAR_DEFAUT.motsMalPrononces).toBe(false);
  });
});

describe("COUPES-MOTS-MAL-PRONONCES · règle éteinte ou sans transcription libre", () => {
  it("éteinte avec une transcription libre : plan identique à avant, sans clé motsSuspects", () => {
    const avant = plan({ motsMalPrononces: false });
    const eteinte = plan({ motsMalPrononces: false }, libresAvecRemplacement());
    expect(eteinte).toEqual(avant);
    expect("motsSuspects" in eteinte).toBe(false);
  });

  it("allumée sans transcription libre : plan identique à avant, sans clé motsSuspects", () => {
    const avant = plan({ motsMalPrononces: false });
    const allumeeSansLibres = plan({ motsMalPrononces: true });
    expect(allumeeSansLibres).toEqual(avant);
    expect("motsSuspects" in allumeeSansLibres).toBe(false);
  });
});

describe("COUPES-MOTS-MAL-PRONONCES · signalement phrase par phrase", () => {
  it("un mot remplacé dans la phrase 2 : un seul signalement { phrase: 1, mots: [attendu, entendu, temps] }", () => {
    const allumee = plan({ motsMalPrononces: true }, libresAvecRemplacement());
    expect(allumee.motsSuspects).toEqual([{ phrase: 1, mots: [{ attendu: "artisans", entendu: "clients", debutSec: 4.79, finSec: 5.19 }] }]);
  });

  it("tout entendu : pas de clé motsSuspects", () => {
    const allumee = plan({ motsMalPrononces: true }, libresEntendus());
    expect("motsSuspects" in allumee).toBe(false);
  });
});

describe("COUPES-MOTS-MAL-PRONONCES · signal seulement, aucune coupe", () => {
  it("les coupes et les gardes sont identiques allumé / éteint", () => {
    const eteinte = plan({ motsMalPrononces: false }, libresAvecRemplacement());
    const allumee = plan({ motsMalPrononces: true }, libresAvecRemplacement());
    expect(allumee.coupes).toEqual(eteinte.coupes);
    expect(allumee.gardes).toEqual(eteinte.gardes);
    expect(allumee.motsSuspects).toBeDefined();
  });
});
