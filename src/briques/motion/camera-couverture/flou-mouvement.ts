/**
 * FICHE 08 (effets V4) : flou de mouvement MAISON par échos. Aucun paquet ajouté, aucun flou de Remotion : on
 * empile quelques copies de l'élément, décalées du mouvement d'UNE image et d'opacité décroissante, ce qui suffit
 * à lire un déplacement rapide.
 *
 * PUR et déterministe : aucune horloge, aucun hasard, aucun état. Tout se calcule depuis la seule fonction de
 * position fournie par l'appelant, à l'instant `tS` (s) et une image plus tôt. Imports RELATIFS seulement, aucun
 * React : ce module se teste sans navigateur.
 */

/** Interrupteur neuf : ÉTEINT. Aucun branchement tant que la fiche n'est pas validée. */
export const FLOU_MOUVEMENT_ACTIF = false;

/** Nombre d'échos maximal (l'image courante incluse). */
export const ECHOS_MAX = 5;

/** Décalage maximal d'un écho, en pixels. */
export const FLOU_MAX_PX = 12;

/** Écart de rotation maximal d'un écho, en degrés (même plafond que le décalage, unité propre). */
export const DROT_MAX_DEG = 12;

/** Somme maximale des opacités des échos (garde-fou de luminosité). */
export const OPACITE_SOMME_MAX = 1.6;

/** Nombre d'échos par défaut (image courante incluse). */
export const ECHOS_DEFAUT = 4;

export type PositionMouvement = { x: number; y: number; rot: number };

export type EchoMouvement = { dx: number; dy: number; drot: number; opacite: number };

export type OptionsEchosMouvement = {
  /** Nombre d'échos (1 à 5, défaut 4). */
  echos?: number;
  /** Décalage maximal en pixels (0 à 12). */
  flouMaxPx?: number;
};

const fini = (v: number) => (Number.isFinite(v) ? v : 0);

// Un décalage nul s'écrit +0, jamais −0 : les comparaisons exactes restent lisibles.
const sansMoinsZero = (v: number) => (v === 0 ? 0 : v);

const borner = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Nombre d'échos réellement produits : entier de 1 à 5. */
function nombreEchos(valeur: number | undefined): number {
  if (valeur === undefined || !Number.isFinite(valeur)) return ECHOS_DEFAUT;
  return borner(Math.floor(valeur), 1, ECHOS_MAX);
}

/** Plafond de décalage réellement appliqué : 0 à 12 px. */
function plafondPixels(valeur: number | undefined): number {
  if (valeur === undefined || !Number.isFinite(valeur)) return FLOU_MAX_PX;
  return borner(valeur, 0, FLOU_MAX_PX);
}

/** Lit la position en neutralisant les valeurs non finies (une image reste toujours dessinable). */
function positionSure(position: (tS: number) => PositionMouvement, tS: number): PositionMouvement {
  const p = position(tS);
  return { x: fini(p.x), y: fini(p.y), rot: fini(p.rot) };
}

/**
 * Échos de mouvement d'un élément dont la position (px, px, degrés) est donnée par `position(tS)`.
 *
 * La vitesse est la différence de position sur UNE image (`1 / ips`). Chaque écho est posé en arrière d'une
 * fraction croissante de ce déplacement, l'image courante ayant l'opacité la plus forte. Les décalages sont bornés
 * à `flouMaxPx` (≤ 12) et les rotations à 12° ; les opacités (`1/(i+1)²`) sont strictement décroissantes et leur
 * somme reste sous 1,6.
 *
 * Vitesse nulle : un seul écho immobile et opaque (`[{ dx: 0, dy: 0, drot: 0, opacite: 1 }]`), donc aucune copie
 * inutile. Fonction pure : mêmes entrées, même sortie.
 */
export function echosDeMouvement(
  position: (tS: number) => PositionMouvement,
  tS: number,
  ips: number,
  options: OptionsEchosMouvement = {},
): EchoMouvement[] {
  const t = fini(tS);
  const dt = Number.isFinite(ips) && ips > 0 ? 1 / ips : 0;
  const courante = positionSure(position, t);
  const precedente = positionSure(position, t - dt);
  const vx = courante.x - precedente.x;
  const vy = courante.y - precedente.y;
  const vrot = courante.rot - precedente.rot;

  // Exactement immobile : une seule image, nette. (Pas d'échos fantômes qui doubleraient la luminance.)
  if (vx === 0 && vy === 0 && vrot === 0) return [{ dx: 0, dy: 0, drot: 0, opacite: 1 }];

  const n = nombreEchos(options.echos);
  const plafond = plafondPixels(options.flouMaxPx);
  const echos: EchoMouvement[] = [];
  for (let i = 0; i < n; i++) {
    // Répartition linéaire de l'image courante (fraction 0) à la plus ancienne (fraction 1).
    const fraction = n === 1 ? 0 : i / (n - 1);
    const ex = -vx * fraction;
    const ey = -vy * fraction;
    const longueur = Math.hypot(ex, ey);
    const k = longueur > plafond && longueur > 0 ? plafond / longueur : 1;
    echos.push({
      dx: sansMoinsZero(ex * k),
      dy: sansMoinsZero(ey * k),
      drot: sansMoinsZero(borner(-vrot * fraction, -DROT_MAX_DEG, DROT_MAX_DEG)),
      // Décroissance stricte, somme maximale 1 + 1/4 + 1/9 + 1/16 + 1/25 ≈ 1,464 < 1,6.
      opacite: 1 / ((i + 1) * (i + 1)),
    });
  }
  return echos;
}
