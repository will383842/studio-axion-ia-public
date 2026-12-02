/**
 * Fiche 13 du plan des effets V4 (#4) : MOUVEMENTS CONTINUS (zooms lents) posés sur les plans larges. PUR et non
 * branché : aucun réseau, aucune horloge, aucun `Math.random` — la liste rendue ne dépend que des arguments.
 *
 * Un mouvement tient `MOUVEMENT_SEC` (≈ 1 s ; la vidéo de référence en mesure 1,06 s en moyenne) et pousse de
 * `zoomLentPctParSecMax` au plus (3 % par seconde, donc +3 % sur une seconde) : `verifierGrammaire` ne trouve aucun
 * écart de zoom lent. Il ne se pose que sur un plan LARGE (100 %) d'au moins `PLAN_MIN_MOUVEMENT_SEC` : un plan serré
 * (115 %) n'a aucune marge, le plafond du pilote (115 %, `ZOOM_TAILLE`) interdisant d'aller plus loin, et un plan plus
 * court que 1,5 s est le plus court que produise le rythme dynamique — un mouvement n'y serait pas lisible.
 * Densité : un mouvement au plus toutes les `DENSITE_MOUVEMENT_SEC` secondes (dynamique 1 / 4 s, standard 1 / 8 s ;
 * sobre et « aucun » : aucun mouvement). Un mouvement reste dans son plan : il ne traverse jamais une coupe.
 *
 * Ici on ne fixe que les BORNES du mouvement (durée, vitesse, densité, plan hôte) : la courbe d'accélération qui
 * l'anime est celle du rendu — les profils de la caméra virtuelle de la brique motion —, appliquée sur ces bornes.
 *
 * Les bornes de taille sont `deTaillePct` / `aTaillePct` : c'est le type `MouvementCamera` de `grammaire.ts`, celui que
 * lit `verifierGrammaire`.
 */
import { GRAMMAIRE_MONTAGE, type MouvementCamera } from "./grammaire";
import type { PlanCamera } from "./index";
import type { NiveauCamera } from "./zooms-impact";

/** Éteint : rien ne branche cette pièce. Seul `true` (lu par un interrupteur) l'allumerait. */
export const MOUVEMENTS_CONTINUS_ACTIF = false;

/** Durée d'un mouvement continu (s). */
export const MOUVEMENT_SEC = 1;

/** Durée minimale d'un plan pour recevoir un mouvement (s) : le plan le plus court du rythme dynamique. */
export const PLAN_MIN_MOUVEMENT_SEC = 1.5;

/** Densité d'un mouvement continu : une seconde au moins entre deux départs ; `null` : aucun mouvement. */
export const DENSITE_MOUVEMENT_SEC: Readonly<Record<NiveauCamera, number | null>> = {
  aucun: null,
  sobre: null,
  standard: 8,
  dynamique: 4,
};

const arrondi = (x: number) => +x.toFixed(3);

/**
 * Densité du niveau : « sobre », « aucun » (et tout niveau absent ou inconnu) n'ont pas de mouvement ; un niveau
 * inconnu vaut « standard ». `Object.hasOwn` est indispensable : sans lui, une clé héritée d'`Object.prototype`
 * (« toString », « __proto__ », « constructor »…) serait lue comme une densité.
 */
function densiteSec(niveau: NiveauCamera): number | null {
  return Object.hasOwn(DENSITE_MOUVEMENT_SEC, niveau) ? DENSITE_MOUVEMENT_SEC[niveau] : DENSITE_MOUVEMENT_SEC.standard;
}

/** Plan utilisable : bornes finies et strictement croissantes. */
function planUtilisable(p: PlanCamera | null | undefined): p is PlanCamera {
  return !!p && Number.isFinite(p.debutSec) && Number.isFinite(p.finSec) && p.finSec > p.debutSec;
}

/**
 * Mouvements continus posés sur les plans, au niveau `niveau` (temps du montage).
 *
 * Chaque mouvement part du début de son plan et tient `MOUVEMENT_SEC`, sans jamais dépasser la fin du plan ; les plans
 * sont parcourus dans l'ordre du montage, un mouvement au plus toutes les `DENSITE_MOUVEMENT_SEC` secondes.
 */
export function mouvementsContinus(plans: readonly PlanCamera[], niveau: NiveauCamera): MouvementCamera[] {
  const ecart = densiteSec(niveau);
  if (ecart === null || !Array.isArray(plans)) return [];
  const ordonnes = plans.filter(planUtilisable).sort((a, b) => a.debutSec - b.debutSec);
  const mouvements: MouvementCamera[] = [];
  let dernierDebut = Number.NEGATIVE_INFINITY;
  for (const p of ordonnes) {
    const duree = p.finSec - p.debutSec;
    if (p.taille !== 100) continue; // plan serré : le plafond de 115 % ne laisse aucune marge
    if (duree < PLAN_MIN_MOUVEMENT_SEC - 1e-9) continue; // plan trop court : le mouvement ne serait pas lisible
    if (p.debutSec < dernierDebut + ecart - 1e-9) continue; // densité du niveau
    const debutSec = arrondi(p.debutSec);
    // Le mouvement ne sort jamais de son plan ; le gain suit la durée réellement tenue (la vitesse reste bornée).
    const finSec = arrondi(Math.min(p.finSec, debutSec + Math.min(MOUVEMENT_SEC, duree)));
    mouvements.push({
      debutSec,
      finSec,
      deTaillePct: p.taille,
      aTaillePct: arrondi(p.taille + GRAMMAIRE_MONTAGE.zoomLentPctParSecMax * (finSec - debutSec)),
    });
    dernierDebut = p.debutSec;
  }
  return mouvements;
}
