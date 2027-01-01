/**
 * PLANS CHOISIS PAR LA PERSONNE (C-12). PUR. Un choix s'accroche à la PRISE, pas à un rang : le rang bouge à chaque
 * retouche des coupes. Rien n'appelle encore ces fonctions.
 */
import { tailleMaxPermise } from "./choix-taille";
import { cadrePour, type PlanCamera, type TaillePlan } from "./index";

export interface ChoixPlan {
  priseDebutSec: number;
  priseFinSec: number;
  plan: "large" | "serre" | "continuer";
}

const passage = (p: PlanCamera, plan: ChoixPlan["plan"]): ChoixPlan => ({ priseDebutSec: p.priseDebutSec, priseFinSec: p.priseFinSec, plan });

export function imposerPlan(plans: readonly PlanCamera[], index: number, plan: "large" | "serre"): ChoixPlan | null {
  const p = plans[index];
  return p ? passage(p, plan) : null;
}

/** Le plan `index` prend le cadre du précédent. Jamais le premier, ni un plan ouvert par une coupe (il la cache). */
export function retirerChangement(plans: readonly PlanCamera[], index: number): ChoixPlan | null {
  const p = plans[index];
  return p && index > 0 && p.ouverture !== "coupe" ? passage(p, "continuer") : null;
}

/** Plan qui recouvre au moins la moitié du passage choisi (le plus grand recouvrement) ; -1 : choix orphelin. */
function planDuChoix(plans: readonly PlanCamera[], c: ChoixPlan): number {
  let meilleur = -1;
  let part = (c.priseFinSec - c.priseDebutSec) / 2 - 1e-6;
  plans.forEach((p, i) => {
    const commun = Math.min(p.priseFinSec, c.priseFinSec) - Math.max(p.priseDebutSec, c.priseDebutSec);
    if (commun > 0 && commun >= part) [meilleur, part] = [i, commun];
  });
  return meilleur;
}

export function rejouerChoixPlans(plans: readonly PlanCamera[], choix: readonly ChoixPlan[], o: { source: { largeur: number; hauteur: number }; ratio?: number; tailleSerree: TaillePlan }): PlanCamera[] {
  const ratio = o.ratio ?? 9 / 16;
  const serree = tailleMaxPermise(o.tailleSerree, o.source, { largeur: 1080, hauteur: Math.round(1080 / ratio) });
  const voulus = new Map<number, ChoixPlan["plan"]>();
  for (const c of choix) {
    const i = planDuChoix(plans, c);
    if (i >= 0) voulus.set(i, c.plan);
  }
  const sortie = [...plans];
  // Dans l'ordre des plans : « continuer » reprend le cadre du précédent tel qu'il vient d'être choisi.
  for (let i = 0; i < sortie.length; i++) {
    const voulu = voulus.get(i);
    if (!voulu) continue;
    const p = sortie[i];
    if (voulu === "continuer") {
      const avant = sortie[i - 1];
      if (avant && p.ouverture !== "coupe") sortie[i] = { ...p, taille: avant.taille, cadre: avant.cadre, yeuxHauteur: avant.yeuxHauteur };
      continue;
    }
    const taille: TaillePlan = voulu === "large" ? 100 : serree;
    if (taille === p.taille) continue;
    const yeux = { yeuxX: (p.cadre.x + p.cadre.largeur / 2) / o.source.largeur, yeuxY: (p.cadre.y + p.yeuxHauteur * p.cadre.hauteur) / o.source.hauteur };
    sortie[i] = { ...p, taille, ...cadrePour(taille, yeux, o.source, ratio) };
  }
  return sortie;
}
