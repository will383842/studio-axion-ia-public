/**
 * X-37, partie pure : l'animation témoin. Aucun réseau, aucun appel à Claude : tout part du choix déjà gardé et de sa
 * réserve. Personne ne l'appelle encore (le lancement d'un aperçu viendra avec l'étape d'animation).
 */
import type { PlanCamera } from "@/briques/realisation";
import type { BlocAnimation, PlaquetteAncree } from "@/domaine/facecam-animation";

export const MARGE_TEMOIN_SEC = 2;

const dansLeTemps = (a: PlaquetteAncree, b: PlaquetteAncree) => a.motDebut - b.motDebut || a.decalageDebutSec - b.decalageDebutSec;

/** La première dans le temps hors modèles écartés ; le choix d'abord, sa réserve ensuite. `null` : aucune. */
export function plaquetteTemoin(bloc: BlocAnimation, reserve: readonly PlaquetteAncree[], ecartes: readonly string[]): PlaquetteAncree | null {
  const premiere = (liste: readonly PlaquetteAncree[]) => [...liste].filter((p) => !ecartes.includes(p.modele)).sort(dansLeTemps)[0];
  return premiere(bloc.plaquettes) ?? premiere(reserve) ?? null;
}

/** Les plans autour de l'animation, coupés à `MARGE_TEMOIN_SEC` et recalés à zéro. `decalageSec` : à retrancher des temps. */
export function plansDuTemoin(plans: readonly PlanCamera[], p: { debutSec: number; finSec: number }): { plans: PlanCamera[]; decalageSec: number } {
  const de = Math.max(0, p.debutSec - MARGE_TEMOIN_SEC);
  const a = p.finSec + MARGE_TEMOIN_SEC;
  const gardes = plans.flatMap((plan): PlanCamera[] => {
    const debut = Math.max(plan.debutSec, de);
    const fin = Math.min(plan.finSec, a);
    if (fin <= debut) return [];
    const priseDebutSec = plan.priseDebutSec + (debut - plan.debutSec);
    return [{ ...plan, debutSec: debut - de, finSec: fin - de, priseDebutSec, priseFinSec: priseDebutSec + (fin - debut) }];
  });
  return { plans: gardes, decalageSec: de };
}

/**
 * « Autre style » dans la vraie vidéo : un modèle écarté est remplacé partout par une animation de la réserve qui porte
 * sur les mêmes mots (elle reprend son identifiant) ; sans remplaçante, elle est retirée, jamais gardée.
 */
export function remplacerModele(bloc: BlocAnimation, x: { ecartes: readonly string[]; reserve: readonly PlaquetteAncree[] }): BlocAnimation {
  const libres = x.reserve.filter((r) => !x.ecartes.includes(r.modele));
  const croise = (a: PlaquetteAncree, b: PlaquetteAncree) => a.motDebut <= b.motFin && a.motFin >= b.motDebut;
  const plaquettes = [...bloc.plaquettes];
  for (const p of bloc.plaquettes) {
    if (!x.ecartes.includes(p.modele)) continue;
    const i = plaquettes.indexOf(p);
    // Sur les mots de l'écartée, et sans croiser une voisine (gardée ou déjà remplacée).
    const k = libres.findIndex((r) => croise(r, p) && !plaquettes.some((q, j) => j !== i && croise(r, q)));
    if (k < 0) plaquettes.splice(i, 1);
    else plaquettes[i] = { ...libres.splice(k, 1)[0]!, id: p.id };
  }
  return { ...bloc, plaquettes };
}
