/**
 * COUPES-MEILLEURE-PRISE, pièce 2 : la règle `meilleurePrise` branchée dans le choix des occurrences du mode texte.
 * ÉTEINTE par défaut : le dernier essai complet est gardé (comportement actuel). Allumée : le meilleur essai (qualité),
 * et les essais plus tardifs non choisis restent coupés.
 */
import { describe, expect, it } from "vitest";
import type { MotHorodate } from "@/domaine/types";
import { calculerCoupes, REGLES_COUPES_PAR_DEFAUT } from "@/briques/coupes/index";

const P1 = "Bonjour à tous les amis.";
const P2 = "Nous aidons les artisans chaque jour.";
const TEXTE = `${P1} ${P2}`;

/**
 * Pose des mots à la suite depuis `debut` (0,4 s par mot, 0,03 s entre deux) ; `pauseAvant[i]` ajoute un blanc avant le
 * mot d'indice i. Imite les mots fabriqués par `bords.test.ts`, en pouvant glisser un « euh » et une pause.
 */
function poser(mots: string[], debut: number, pauseAvant: Record<number, number> = {}): MotHorodate[] {
  const sortie: MotHorodate[] = [];
  let t = debut;
  mots.forEach((mot, i) => {
    if (i > 0) t += pauseAvant[i] ?? 0;
    sortie.push({ mot, debutSec: +t.toFixed(3), finSec: +(t + 0.4).toFixed(3) });
    t += 0.43;
  });
  return sortie;
}

/**
 * Prise : la phrase 1 dite deux fois en entier (1er essai net, 2e avec « euh » au milieu et une pause de 0,4 s), puis la
 * phrase 2 dite une fois.
 */
function prise() {
  const essai1 = poser(["Bonjour", "à", "tous", "les", "amis."], 1);
  const essai2 = poser(["Bonjour", "à", "tous", "euh", "les", "amis."], 3.8, { 4: 0.4 });
  const phrase2 = poser(["Nous", "aidons", "les", "artisans", "chaque", "jour."], 7.2);
  return { essai1, essai2, phrase2, mots: [...essai1, ...essai2, ...phrase2] };
}

const DUREE = 11;

const milieuGarde = (plan: ReturnType<typeof calculerCoupes>, m: MotHorodate) => {
  const t = (m.debutSec + m.finSec) / 2;
  return plan.gardes.some((g) => t >= g.debutSec && t <= g.finSec);
};

describe("COUPES-MEILLEURE-PRISE · la règle est éteinte par défaut", () => {
  it("REGLES_COUPES_PAR_DEFAUT.meilleurePrise vaut false", () => {
    expect(REGLES_COUPES_PAR_DEFAUT.meilleurePrise).toBe(false);
  });
});

describe("COUPES-MEILLEURE-PRISE · choix des occurrences du mode texte", () => {
  it("sans règle et avec { meilleurePrise: false }, plans égaux et la phrase 1 garde le 2e essai", () => {
    const { essai2, mots } = prise();
    const defaut = calculerCoupes({ mots, dureeSec: DUREE, texteValide: TEXTE });
    const eteinte = calculerCoupes({ mots, dureeSec: DUREE, texteValide: TEXTE, regles: { meilleurePrise: false } });
    expect(eteinte).toEqual(defaut);
    expect(defaut.phrases[0].debutSec).toBeCloseTo(essai2[0].debutSec, 3);
  });

  it("avec { meilleurePrise: true }, la phrase 1 prend le 1er essai et aucun mot du 2e essai n'est gardé", () => {
    const { essai1, essai2, mots } = prise();
    const plan = calculerCoupes({ mots, dureeSec: DUREE, texteValide: TEXTE, regles: { meilleurePrise: true } });
    expect(plan.phrases[0].debutSec).toBeCloseTo(essai1[0].debutSec, 3);
    expect(essai2.filter((m) => milieuGarde(plan, m))).toEqual([]);
    // La phrase 2 reste retrouvée : seule la phrase 1 change d'essai.
    expect(plan.phrases[1].debutSec).toBeCloseTo(7.2, 3);
  });

  it("deux essais de qualité identique : le dernier est choisi, comme éteint", () => {
    const essai1 = poser(["Bonjour", "à", "tous", "les", "amis."], 1);
    const essai2 = poser(["Bonjour", "à", "tous", "les", "amis."], 3.8);
    const mots = [...essai1, ...essai2];
    const defaut = calculerCoupes({ mots, dureeSec: 7, texteValide: P1 });
    const allumee = calculerCoupes({ mots, dureeSec: 7, texteValide: P1, regles: { meilleurePrise: true } });
    expect(allumee).toEqual(defaut);
    expect(allumee.phrases[0].debutSec).toBeCloseTo(essai2[0].debutSec, 3);
  });
});
