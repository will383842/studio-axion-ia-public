/**
 * MOTS FORTS ET DENSITÉS DE PLANS (C-12). PUR. Un plan change quand quelque chose commence ou compte : une idée,
 * un chiffre, un mot mis en valeur. La longueur d'un mot ne le rend pas fort.
 */
import { finitPhrase, jetonsDits, memeMot, tokens } from "@/briques/coupes/texte";
import { estNombre } from "@/briques/sous-titres/typographie";
import type { MotHorodate } from "@/domaine/types";
import type { Rythme } from "./index";

export type DensitePlans = "calme" | "normal" | "vif";

/** Rien à voir avec les niveaux d'animation. */
export const NOMS_DENSITE: Record<DensitePlans, string> = { calme: "Calme", normal: "Normal", vif: "Vif" };

/** Durées d'un plan (s) : entre `min` et `haut` on cherche un mot, jusqu'à `max` à défaut. */
export const DENSITES_PLANS: Record<DensitePlans, { min: number; vise: number; haut: number; max: number; rythme: Rythme }> = {
  calme: { min: 3, vise: 4.5, haut: 6, max: 6, rythme: "sobre" },
  normal: { min: 2, vise: 2.5, haut: 3, max: 6, rythme: "equilibre" },
  vif: { min: 1.2, vise: 1.75, haut: 2, max: 4, rythme: "dynamique" },
};

/** Un plan ouvert par un changement ajouté dure au moins ceci avant la coupe suivante ou la fin. */
export const PLAN_AJOUTE_MIN_SEC = 1.2;

/** Sans script : blanc minimal, après une ponctuation forte, qui ouvre une idée. */
const BLANC_IDEE_SEC = 0.4;
/** Mots du début d'un bloc qui servent à le retrouver dans la prise. */
const MOTS_DE_REPERE = 3;

export type RaisonMoment = "emphase" | "chiffre" | "idee";
export interface MotFort extends MotHorodate {
  raison: RaisonMoment;
}

/** Rangs (dans `mots`) des mots qui ouvrent une idée. Le tout premier mot de la vidéo ne compte pas. */
export function debutsIdee(mots: readonly MotHorodate[], blocs?: readonly string[]): number[] {
  const reperes = (blocs ?? []).map((b) => tokens(b).slice(0, MOTS_DE_REPERE)).filter((r) => r.length > 0);
  if (!reperes.length) return mots.flatMap((m, i) => (i > 0 && finitPhrase(mots[i - 1].mot) && m.debutSec - mots[i - 1].finSec >= BLANC_IDEE_SEC - 1e-6 ? [i] : []));
  const dits = jetonsDits([...mots], () => true);
  const rangs: number[] = [];
  let depuis = 0;
  for (const repere of reperes) {
    const i = dits.findIndex((_, k) => k >= depuis && repere.every((forme, n) => !!dits[k + n] && memeMot(forme, dits[k + n].forme)));
    if (i < 0) continue;
    if (dits[i].mot > 0) rangs.push(dits[i].mot);
    depuis = i + repere.length;
  }
  return rangs;
}

/** Les mots forts de la prise, dans l'ordre ; un mot n'a qu'une raison, la première : emphase, chiffre, idée. */
export function motsForts(mots: readonly MotHorodate[], script: { emphase: readonly string[] }, debuts: readonly number[]): MotFort[] {
  const dits = jetonsDits([...mots], () => true);
  const enValeur = new Set<number>();
  for (const expression of script.emphase) {
    const formes = tokens(expression);
    if (!formes.length) continue;
    dits.forEach((d, k) => {
      if (formes.every((f, n) => dits[k + n]?.forme === f)) enValeur.add(d.mot);
    });
  }
  const idees = new Set(debuts);
  return mots.flatMap((m, i): MotFort[] => {
    const raison: RaisonMoment | null = enValeur.has(i) ? "emphase" : estNombre(m.mot) && !(i > 0 && estNombre(mots[i - 1].mot)) ? "chiffre" : i > 0 && idees.has(i) ? "idee" : null;
    return raison ? [{ ...m, raison }] : [];
  });
}
