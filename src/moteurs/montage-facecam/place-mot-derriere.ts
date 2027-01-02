/**
 * X-24b, partie pure : où un mot pourrait se poser derrière la personne. Calcul seul, sans appelant.
 * Les temps sont ceux du montage ; le visage va du front au menton, en px de 1 080 × 1 920.
 */
import { zoneSure, type RectanglePx } from "@/briques/formats-facecam/zones";
import type { PlanCamera } from "@/briques/realisation";
import type { Intervalle } from "./monteur/temps";

const DUREE_MIN = 1.4;
const DUREE_MAX = 2.2;
/** Aucun autre élément (cartes, captures, effets, animations) à moins de cet écart. */
const ECART = 0.5;
const JEU = 1e-6;
const HAUTEUR_IMAGE = 1920;

/**
 * Le plus long passage permis à partir du mot, dans UN plan. `null` : aucun. `raccords` : les coupes du montage, à donner
 * au branchement (un plan fusionné peut en enjamber une).
 */
export function passageDuMot(x: { plans: readonly PlanCamera[]; motSec: number; occupes: readonly Intervalle[]; raccords?: readonly number[] }): { debutSec: number; finSec: number } | null {
  const plan = x.plans.find((p) => x.motSec >= p.debutSec && x.motSec < p.finSec);
  if (!plan) return null;
  let fin = Math.min(x.motSec + DUREE_MAX, plan.finSec);
  for (const r of x.raccords ?? []) if (r > x.motSec + JEU) fin = Math.min(fin, r);
  for (const o of x.occupes) {
    if (o.finSec + ECART <= x.motSec + JEU) continue; // fini assez tôt avant le mot
    fin = Math.min(fin, o.debutSec - ECART);
  }
  if (fin - x.motSec < DUREE_MIN - JEU) return null;
  return { debutSec: x.motSec, finSec: +fin.toFixed(3) };
}

/**
 * Trois hauteurs au plus (centre du mot, px), du sommet de la tête aux épaules, sous la marge sûre du haut ; aucune entre
 * le front et le menton. « plus-haut » et « plus-bas » changent l'ordre d'essai, pas les limites.
 */
export function hauteursPossibles(visage: RectanglePx, hauteur?: "plus-haut" | "plus-bas"): number[] {
  const { y, hauteur: h } = visage;
  if (!Number.isFinite(y) || !Number.isFinite(h) || h <= 0) return [];
  const zone = zoneSure("9:16");
  // Ordre d'essai : lisière des cheveux, sommet de la tête, épaules.
  const essais = [y - 0.12 * h, y - 0.3 * h, y + 1.35 * h]
    .map(Math.round)
    .filter((c) => c >= zone.haut * HAUTEUR_IMAGE && c <= (1 - zone.bas) * HAUTEUR_IMAGE);
  if (!hauteur) return essais;
  return [...essais].sort((a, b) => (hauteur === "plus-haut" ? a - b : b - a));
}
