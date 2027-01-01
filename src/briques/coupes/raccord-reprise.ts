/**
 * BRIQUE COUPES — raccord d'une reprise partielle, phrase improvisée (B-09b). PUR, sans importer `index.ts`.
 *
 * Pas encore branché : à n'appliquer que lorsque la règle `reprisesAvecTexte` est allumée. Dans le doute, on garde.
 * `texteValide` n'est à passer que si le texte a été retrouvé (`mode === "texte"`).
 */
import type { MotHorodate } from "@/domaine/types";
import { estRepetitionVoulue } from "./repetitions-voulues";
import { estHesitation, finitPhrase, memeMot, tokens } from "./texte";

export const RACCORD_BLANC_SEC = 0.25;
export const RACCORD_MOTS_MAX = 8;
export const MOTS_NEUFS_MIN = 3;

/** Mots gardés regardés après un passage pour y chercher ses mots (même portée que `garderCeQuiNEstPasRedit`). */
const PORTEE_SUITE = 40;
/** En dessous, une reprise à cheval sur une fin de phrase est un doute. */
const MOTS_APRES_FIN_DE_PHRASE = 3;
const EPS = 1e-9;

/** La suite de formes `a` est-elle écrite deux fois de suite dans le texte ? */
function ecriteDeuxFois(a: string[], texte: string[]): boolean {
  const n = a.length;
  return texte.some((_, p) => p + 2 * n <= texte.length && a.every((f, k) => memeMot(f, texte[p + k]) && memeMot(f, texte[p + n + k])));
}

/**
 * `gardes` : index des mots encore gardés, dans l'ordre. Deux suites séparées par un blanc : les `n` derniers mots avant
 * sont les `n` premiers après (`n` le plus grand, de 8 à 1, hésitations ignorées). La PREMIÈRE fois est désignée, à
 * retirer ou à vérifier. Chaque passage rendu : les index gardés de son premier à son dernier mot.
 */
export function reprisesPartielles(mots: readonly MotHorodate[], gardes: readonly number[], texteValide: string | undefined): { retirer: number[][]; doutes: number[][] } {
  const retirer: number[][] = [];
  const doutes: number[][] = [];
  const texte = texteValide?.trim() ? tokens(texteValide) : null;
  const dits = gardes.filter((i) => !estHesitation(mots[i].mot) && tokens(mots[i].mot).length);
  const formes = (i: number) => tokens(mots[i].mot);
  const pareil = (a: number, b: number) => {
    const x = formes(a);
    const y = formes(b);
    return x.length === y.length && x.every((f, k) => memeMot(f, y[k]));
  };
  const passage = (idx: number[]) => gardes.slice(gardes.indexOf(idx[0]), gardes.indexOf(idx[idx.length - 1]) + 1);
  const douter = (idx: number[]) => {
    const nouveau = passage(idx);
    if (!doutes.some((d) => d.join() === nouveau.join())) doutes.push(nouveau);
  };

  for (let p = 1; p < dits.length; p++) {
    if (mots[dits[p]].debutSec - mots[dits[p - 1]].finSec < RACCORD_BLANC_SEC - EPS) continue;
    let n = Math.min(RACCORD_MOTS_MAX, p, dits.length - p);
    while (n > 0 && !Array.from({ length: n }, (_, k) => k).every((k) => pareil(dits[p - n + k], dits[p + k]))) n--;
    if (!n) continue;
    const premiere = dits.slice(p - n, p);
    if (texte && ecriteDeuxFois(premiere.flatMap(formes), texte)) continue;
    if (n === 1 && !texte) {
      if (estRepetitionVoulue(dits.map((i) => mots[i]), p - 1) !== "voulue") douter(premiere);
      continue;
    }
    if (finitPhrase(mots[dits[p - 1]].mot) && n < MOTS_APRES_FIN_DE_PHRASE) {
      douter(premiere);
      continue;
    }
    retirer.push(passage(premiere));
    dits.splice(p - n, n);
    // On revient sur le nouveau raccord : l'essai d'avant peut encore y être redit.
    p = Math.max(0, p - n - 1);
  }
  return { retirer, doutes };
}

/**
 * Parmi des passages que le montage couperait comme repris, ceux qu'il faut GARDER : ils finissent une phrase et portent
 * au moins 3 mots neufs (hors hésitations, absents des 40 mots gardés qui suivent).
 */
export function passagesImprovises(mots: readonly MotHorodate[], passages: readonly number[][], gardes: readonly number[]): number[][] {
  return passages.filter((passage) => {
    if (!passage.length) return false;
    const dits = passage.filter((i) => !estHesitation(mots[i].mot) && tokens(mots[i].mot).length);
    if (!dits.length || !finitPhrase(mots[dits[dits.length - 1]].mot)) return false;
    const fin = passage[passage.length - 1];
    const suite = gardes
      .filter((i) => i > fin && !estHesitation(mots[i].mot) && tokens(mots[i].mot).length)
      .slice(0, PORTEE_SUITE)
      .flatMap((i) => tokens(mots[i].mot));
    const neufs = dits.filter((i) => !tokens(mots[i].mot).every((f) => suite.some((s) => memeMot(f, s))));
    return neufs.length >= MOTS_NEUFS_MIN;
  });
}
