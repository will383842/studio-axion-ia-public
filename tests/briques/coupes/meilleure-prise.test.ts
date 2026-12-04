import { describe, expect, it } from "vitest";
import type { MotHorodate } from "@/domaine/types";
import { choisirMeilleurEssai, MEILLEURE_PRISE_ACTIVE, noterEssai, SEUIL_PAUSE_SEC, type Essai } from "@/briques/coupes/meilleure-prise";

/** Mots de 0,3 s posés à la suite : chaque couple est un mot, suivi du blanc qui le sépare du suivant. */
function dire(debut: number, suite: [string, number][]): MotHorodate[] {
  const mots: MotHorodate[] = [];
  let t = debut;
  for (const [mot, blanc] of suite) {
    mots.push({ mot, debutSec: +t.toFixed(3), finSec: +(t + 0.3).toFixed(3) });
    t += 0.3 + blanc;
  }
  return mots;
}

/** La phrase de base « un deux trois quatre » : mots de 0,3 s séparés de 0,1 s (aucune pause). */
const base = (blanc = 0.1): [string, number][] => [["un", blanc], ["deux", blanc], ["trois", blanc], ["quatre", 0]];

/** Un essai dont la plage est exactement celle de ses mots. */
function essai(mots: MotHorodate[], couverture = 1): Essai {
  return { debutSec: mots[0].debutSec, finSec: mots[mots.length - 1].finSec, couverture };
}

/** Départ du second essai : toujours plus tard, jamais dans la plage du premier. */
const B = 20;

describe("noterEssai", () => {
  it("ne compte que les mots entièrement dans la plage de l'essai", () => {
    const mots = dire(0, [["euh", 0.1], ["un", 0.1], ["deux", 0.1], ["trois", 0.1], ["impor-", 0.1], ["quatre", 0]]);
    expect(noterEssai(essai(mots.slice(1, 4)), mots)).toEqual({ hesitations: 0, inacheves: 0, pauses: 0 });
    expect(noterEssai(essai(mots), mots)).toEqual({ hesitations: 1, inacheves: 1, pauses: 0 });
  });

  it("compte chaque mot d'hésitation et chaque mot inachevé", () => {
    const mots = dire(0, [["euh", 0.1], ["hum", 0.1], ["un", 0.1], ["ré…", 0.1], ["deux-", 0]]);
    expect(noterEssai(essai(mots), mots)).toEqual({ hesitations: 2, inacheves: 2, pauses: 0 });
  });

  it("compte une pause par blanc de plus de 0,25 s entre deux mots consécutifs", () => {
    const mots = dire(0, [["un", 0.4], ["deux", 0.1], ["trois", 0.1], ["quatre", 0]]);
    expect(noterEssai(essai(mots), mots)).toEqual({ hesitations: 0, inacheves: 0, pauses: 1 });
  });

  it("un blanc de 0,25 s exactement n'est pas une pause, 0,26 s en est une", () => {
    const avecBlanc = (blanc: number): MotHorodate[] => [
      { mot: "un", debutSec: 0, finSec: 0.3 },
      { mot: "deux", debutSec: +(0.3 + blanc).toFixed(3), finSec: +(0.6 + blanc).toFixed(3) },
    ];
    expect(SEUIL_PAUSE_SEC).toBe(0.25);
    expect(noterEssai(essai(avecBlanc(0.25)), avecBlanc(0.25)).pauses).toBe(0);
    expect(noterEssai(essai(avecBlanc(0.26)), avecBlanc(0.26)).pauses).toBe(1);
  });
});

describe("choisirMeilleurEssai · règle éteinte (comportement actuel)", () => {
  it("liste vide : −1, allumée ou éteinte", () => {
    expect(choisirMeilleurEssai([], [])).toBe(-1);
    expect(choisirMeilleurEssai([], [], false)).toBe(-1);
    expect(choisirMeilleurEssai([], [], true)).toBe(-1);
  });

  it("un seul essai : 0", () => {
    const mots = dire(0, base());
    const essais = [essai(mots, 0.4)];
    expect(choisirMeilleurEssai(essais, mots)).toBe(0);
    expect(choisirMeilleurEssai(essais, mots, false)).toBe(0);
    expect(choisirMeilleurEssai(essais, mots, true)).toBe(0);
  });

  it("éteinte : le DERNIER essai, même nettement moins bon", () => {
    const premier = dire(0, base());
    const dernier = dire(B, [["un", 0.4], ["deux", 0.1], ["euh", 0.1], ["impor-", 0]]);
    const mots = [...premier, ...dernier];
    const essais = [essai(premier, 1), essai(dernier, 0.2)];
    expect(choisirMeilleurEssai(essais, mots)).toBe(1);
    expect(choisirMeilleurEssai(essais, mots, false)).toBe(1);
    // Allumée, la même prise désigne le premier essai (couverture 1 contre 0,2).
    expect(choisirMeilleurEssai(essais, mots, true)).toBe(0);
  });
});

describe("choisirMeilleurEssai · allumée : un critère par départage, dans l'ordre", () => {
  it("1. la couverture la plus haute, même avec des défauts que l'autre n'a pas", () => {
    const a = dire(0, [...base(), ["euh", 0], ["impor-", 0]]);
    const b = dire(B, base());
    const essais = [essai(a, 0.9), essai(b, 0.5)];
    expect(noterEssai(essais[0], [...a, ...b])).toEqual({ hesitations: 1, inacheves: 1, pauses: 0 });
    expect(choisirMeilleurEssai(essais, [...a, ...b], true)).toBe(0);
  });

  it("2. puis le moins d'inachevés, même avec plus d'hésitations", () => {
    const a = dire(0, [...base(), ["euh", 0], ["euh", 0]]);
    const b = dire(B, [...base(), ["impor-", 0]]);
    const essais = [essai(a, 0.5), essai(b, 0.5)];
    expect(choisirMeilleurEssai(essais, [...a, ...b], true)).toBe(0);
  });

  it("3. puis le moins d'hésitations, même avec plus de pauses", () => {
    const a = dire(0, [["un", 0.4], ["deux", 0.1], ["trois", 0.1], ["quatre", 0]]);
    const b = dire(B, [...base(), ["euh", 0]]);
    const essais = [essai(a, 0.5), essai(b, 0.5)];
    expect(choisirMeilleurEssai(essais, [...a, ...b], true)).toBe(0);
  });

  it("4. puis le moins de pauses, même en étant le plus tôt", () => {
    const a = dire(0, base());
    const b = dire(B, [["un", 0.4], ["deux", 0.1], ["trois", 0.1], ["quatre", 0]]);
    const essais = [essai(a, 0.5), essai(b, 0.5)];
    expect(choisirMeilleurEssai(essais, [...a, ...b], true)).toBe(0);
  });

  it("5. égalité totale : le plus TARD (comportement actuel)", () => {
    const a = dire(0, base());
    const b = dire(B, base());
    const essais = [essai(a, 1), essai(b, 1)];
    expect(choisirMeilleurEssai(essais, [...a, ...b], true)).toBe(1);
  });
});

describe("meilleure prise · éteinte et pure", () => {
  it("l'interrupteur est éteint", () => {
    expect(MEILLEURE_PRISE_ACTIVE).toBe(false);
  });

  it("ne modifie ni les essais ni les mots (même donnés dans le désordre)", () => {
    const a = dire(0, [...base(), ["euh", 0], ["impor-", 0]]);
    const b = dire(B, [["un", 0.4], ["deux", 0.1], ["trois", 0.1], ["quatre", 0]]);
    const mots = [...b, ...a];
    const essais = [essai(a, 0.9), essai(b, 0.5)];
    const avantMots = JSON.stringify(mots);
    const avantEssais = JSON.stringify(essais);
    expect(choisirMeilleurEssai(essais, mots, true)).toBe(0);
    noterEssai(essais[0], mots);
    expect(JSON.stringify(mots)).toBe(avantMots);
    expect(JSON.stringify(essais)).toBe(avantEssais);
  });
});
