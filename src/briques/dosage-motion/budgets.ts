/**
 * Budgets d'animation (D-05) : un niveau veut dire un nombre. PUR : aucun réseau, aucune date, aucun hasard, aucune note.
 * Le minimum n'est JAMAIS forcé : deux idées dites donnent deux animations, même au niveau le plus haut.
 */
import type { DosageMotion } from "./types";

export interface BudgetAnimation {
  parMinute: { min: number; max: number };
  pleinEcranParMinute: number;
  motsEnGrosParMinute: { min: number; max: number };
  bruitagesParMinute: { min: number; max: number };
  /** D'une fin d'animation au début de la suivante (s). */
  ecartMinSec: number;
  /** Par vidéo. */
  ecranPartageMax: number;
}

const RIEN = { min: 0, max: 0 };

export const BUDGETS_ANIMATION: Record<DosageMotion, BudgetAnimation> = {
  aucun: { parMinute: RIEN, pleinEcranParMinute: 0, motsEnGrosParMinute: RIEN, bruitagesParMinute: RIEN, ecartMinSec: 0, ecranPartageMax: 0 },
  sobre: { parMinute: { min: 1, max: 2 }, pleinEcranParMinute: 0, motsEnGrosParMinute: { min: 1, max: 1 }, bruitagesParMinute: RIEN, ecartMinSec: 4, ecranPartageMax: 2 },
  equilibre: { parMinute: { min: 3, max: 4 }, pleinEcranParMinute: 1, motsEnGrosParMinute: { min: 2, max: 2 }, bruitagesParMinute: { min: 1, max: 2 }, ecartMinSec: 3, ecranPartageMax: 3 },
  dynamique: { parMinute: { min: 5, max: 6 }, pleinEcranParMinute: 2, motsEnGrosParMinute: { min: 3, max: 4 }, bruitagesParMinute: { min: 3, max: 4 }, ecartMinSec: 2, ecranPartageMax: 3 },
};

/** Rien ne démarre avant cet instant, sauf un titre. */
export const SANS_ANIMATION_AVANT_SEC = 1;

export interface CandidatAnimation {
  id: string;
  debutSec: number;
  finSec: number;
  pleinEcran?: boolean;
  titre?: boolean;
}

const dureeLisible = (d: number) => Number.isFinite(d) && d > 0;

/** Valeur par minute ramenée à la durée, au plus proche ; dès 10 s, un maximum non nul vaut au moins 1. */
function surLaDuree(parMinute: number, dureeSec: number, auMoinsUn: boolean): number {
  if (!dureeLisible(dureeSec) || parMinute <= 0) return 0;
  const n = Math.round((parMinute * dureeSec) / 60);
  return auMoinsUn && dureeSec >= 10 ? Math.max(1, n) : n;
}

export function nombrePermis(niveau: DosageMotion, dureeSec: number): { min: number; max: number } {
  const b = BUDGETS_ANIMATION[niveau].parMinute;
  return { min: surLaDuree(b.min, dureeSec, false), max: surLaDuree(b.max, dureeSec, true) };
}

/**
 * Choisit les animations qui tiennent dans le budget. La durée est découpée en parts égales (autant que le maximum) :
 * dans chaque part libre, le premier candidat permis ; puis, s'il reste du budget, un second passage dans l'ordre du temps.
 * `dejaGardes` (cartes demandées au monteur) : jamais retirées, elles comptent dans le budget et l'écart est gardé autour
 * d'elles ; elles ne sont rendues ni dans `gardes` ni dans `retires`.
 */
export function choisirDansBudget<T extends CandidatAnimation>(candidats: readonly T[], niveau: DosageMotion, dureeSec: number, dejaGardes: readonly CandidatAnimation[] = []): { gardes: T[]; retires: T[] } {
  const max = nombrePermis(niveau, dureeSec).max;
  const ecart = BUDGETS_ANIMATION[niveau].ecartMinSec;
  const maxPleins = surLaDuree(BUDGETS_ANIMATION[niveau].pleinEcranParMinute, dureeSec, true);
  const ordre = [...candidats].sort((a, b) => a.debutSec - b.debutSec);
  const gardes = new Set<T>();
  const poses: CandidatAnimation[] = [...dejaGardes];
  let pleins = dejaGardes.filter((c) => c.pleinEcran).length;

  const permis = (c: T) =>
    !gardes.has(c) &&
    poses.length < max &&
    Number.isFinite(c.debutSec) &&
    Number.isFinite(c.finSec) &&
    (c.titre || c.debutSec >= SANS_ANIMATION_AVANT_SEC) &&
    (!c.pleinEcran || pleins < maxPleins) &&
    poses.every((p) => c.debutSec - p.finSec >= ecart || p.debutSec - c.finSec >= ecart);
  const garder = (c: T | undefined) => {
    if (!c) return;
    gardes.add(c);
    poses.push(c);
    if (c.pleinEcran) pleins++;
  };

  const part = dureeSec / max;
  const dans = (c: CandidatAnimation, i: number) => Math.min(max - 1, Math.floor(c.debutSec / part)) === i;
  for (let i = 0; i < max; i++) {
    if (!dejaGardes.some((c) => dans(c, i))) garder(ordre.find((c) => dans(c, i) && permis(c)));
  }
  for (const c of ordre) if (permis(c)) garder(c);

  return { gardes: ordre.filter((c) => gardes.has(c)), retires: ordre.filter((c) => !gardes.has(c)) };
}

/* X-35 : le rythme se dit après coup, à la lecture. Chiffres PROVISOIRES, à régler sur de vraies prises. */

/** Au-delà, « rien ne change à l'image » est dit. */
export const SANS_CHANGEMENT_MAX_SEC: Record<DosageMotion, number> = { aucun: 10, sobre: 9, equilibre: 8, dynamique: 7 };
/** Un élément posé moins longtemps est difficile à lire. */
export const ELEMENT_MIN_SEC = 1.5;
