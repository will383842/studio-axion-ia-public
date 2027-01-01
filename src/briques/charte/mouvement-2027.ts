/**
 * Mouvement 2027 : les nombres d'un seul mouvement pour toutes les animations face caméra. PUR et sans alias « @/ ».
 * Les plaquettes v4 en gardent une recopie (`communs/mouvement.ts`), contrôlée par un essai.
 */
export const MOUVEMENT_2027 = Object.freeze({
  courbe: Object.freeze([0.05, 0.7, 0.1, 1] as const),
  /** Durées en images à 30 par seconde. */
  entree: Object.freeze({ min: 9, max: 14 }),
  sortie: Object.freeze({ min: 5, max: 8 }),
  decalage: Object.freeze({ min: 2, max: 3 }),
  tailleDepart: 0.92,
  poseMinSec: 1.2,
  rebondMin: 0.85,
  flousAnimes: false,
});

/** Durée en millisecondes → nombre d'images à `ips` images par seconde (1 au moins). */
export function enImages(ms: number, ips: number): number {
  return Math.max(1, Math.round((ms * ips) / 1000));
}
