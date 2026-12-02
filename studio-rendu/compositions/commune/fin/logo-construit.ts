/**
 * FIN — LE LOGO AXION SE CONSTRUIT PUIS FONDU AU NOIR (fiche 23, plan des effets V4).
 *
 * Module PUR : ni React, ni Remotion, aucune horloge, aucun réseau, aucun hasard. Tout se calcule depuis l'instant
 * et la durée reçus : deux appels identiques donnent toujours le même résultat.
 *
 * Phases, en fraction de la durée (bornée à 1,5–4 s) :
 * - 0 → 40 % : le masque de révélation passe de 0 à 1 (le logo se construit) ;
 * - 40 → 75 % : le logo tient, entièrement révélé ;
 * - 75 → 100 % : un voile noir passe de 0 à 1 ; à la fin (dernière image) l'écran est noir complet.
 *
 * Le logo est un carré CENTRÉ qui ne dépasse pas 35 % de la petite dimension, et dont le bas reste au-dessus de la
 * bande des sous-titres (y 63–70 %). ÉTEINT : `FIN_LOGO_NOIR_ACTIF` vaut false ; rien ne l'appelle encore.
 */

/** Seul `true` allumerait l'effet. Éteint ici : rien n'est branché. */
export const FIN_LOGO_NOIR_ACTIF = false;

/** Durée minimale et maximale de la fin, en millisecondes. */
export const DUREE_LOGO_MIN_MS = 1_500;
export const DUREE_LOGO_MAX_MS = 4_000;

/** Fin de la révélation, en fraction de la durée. */
export const REVELATION_FIN = 0.4;
/** Début du fondu au noir, en fraction de la durée. */
export const FONDU_NOIR_DEBUT = 0.75;

/** Part maximale de la petite dimension occupée par le carré du logo. */
export const PART_LOGO_MAX = 0.35;
/** Haut et bas de la bande des sous-titres, en fraction de la hauteur (y 63–70 %). */
export const BANDE_SOUS_TITRES_HAUT = 0.63;
export const BANDE_SOUS_TITRES_BAS = 0.7;

export interface EtatLogoNoir {
  /** Avancement du masque de révélation, de 0 (rien) à 1 (logo entier). */
  revelation: number;
  /** Opacité du logo : 1 tant qu'il est à l'écran (le masque fait l'apparition, le voile fait la sortie). */
  opaciteLogo: number;
  /** Opacité du voile noir : 0 jusqu'à 75 % de la durée, puis 1 à la dernière image. */
  opaciteNoir: number;
}

export interface GeometrieLogo {
  /** Coin haut gauche du carré, en pixels. */
  x: number;
  y: number;
  /** Côté du carré (le logo est carré), en pixels. */
  cote: number;
  /** Alias de `cote`, pour les moteurs de rendu qui lisent largeur/hauteur. */
  largeur: number;
  hauteur: number;
}

const borne = (valeur: number, min: number, max: number): number => Math.min(max, Math.max(min, valeur));

/** Adoucissement (smoothstep) : 0 en 0, 1 en 1, sans dépassement. */
const lisser = (avancement: number): number => {
  const x = borne(avancement, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Durée effective : bornée à 1 500–4 000 ms (NaN → la borne basse). */
export function dureeLogoBornee(dureeMs: number): number {
  if (Number.isNaN(dureeMs)) return DUREE_LOGO_MIN_MS;
  return borne(dureeMs, DUREE_LOGO_MIN_MS, DUREE_LOGO_MAX_MS);
}

/**
 * État du logo à l'instant `tMs` pour une fin de `dureeMs`. `tMs` est borné à [0, durée] : avant le début, rien
 * n'est encore révélé ; après la fin, l'écran reste noir. Toutes les valeurs restent dans [0, 1].
 */
export function finLogoAuTemps(tMs: number, dureeMs: number): EtatLogoNoir {
  const duree = dureeLogoBornee(dureeMs);
  const instant = Number.isFinite(tMs) ? tMs : 0;
  const t = borne(instant, 0, duree) / duree;
  const fondu = (t - FONDU_NOIR_DEBUT) / (1 - FONDU_NOIR_DEBUT);
  return {
    revelation: lisser(t / REVELATION_FIN),
    opaciteLogo: 1,
    opaciteNoir: t < FONDU_NOIR_DEBUT ? 0 : lisser(fondu),
  };
}

/**
 * Carré du logo, centré dans l'image. Son côté ne dépasse pas 35 % de la petite dimension ; il est en outre réduit si
 * besoin pour que le bas du carré reste AU-DESSUS de la bande des sous-titres : un carré centré de côté `c` finit à
 * `hauteur / 2 + c / 2`, donc `c ≤ 2 × (63 % − 50 %) × hauteur = 26 % de la hauteur`.
 */
export function geometrieLogo(largeur: number, hauteur: number): GeometrieLogo {
  const l = Number.isFinite(largeur) && largeur > 0 ? largeur : 0;
  const h = Number.isFinite(hauteur) && hauteur > 0 ? hauteur : 0;
  if (l === 0 || h === 0) return { x: 0, y: 0, cote: 0, largeur: 0, hauteur: 0 };
  // Fractions entières (35/100 et 26/100) : pas de dérive de virgule flottante sur les tailles rondes (1 080, 720…).
  const pourcentPart = Math.round(PART_LOGO_MAX * 100);
  const pourcentBande = Math.round((BANDE_SOUS_TITRES_HAUT - 0.5) * 200);
  const coteMaxPart = Math.floor((pourcentPart * Math.min(l, h)) / 100);
  // Le − 1 px garde le bas du carré STRICTEMENT au-dessus de 63 %, même quand 26 % de la hauteur tombe juste.
  const coteMaxBande = Math.ceil((pourcentBande * h) / 100) - 1;
  const cote = Math.max(0, Math.min(coteMaxPart, coteMaxBande));
  return {
    x: Math.round((l - cote) / 2),
    // Arrondi vers le bas : le bas du carré ne peut jamais glisser dans la bande des sous-titres.
    y: Math.floor((h - cote) / 2),
    cote,
    largeur: cote,
    hauteur: cote,
  };
}
