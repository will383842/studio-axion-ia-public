/**
 * BRIQUE RYTHME-VIDÉO (module neuf, PUR, non branché aux générateurs).
 *
 * Mesures d'une vidéo de référence (222,6 s, 1113 images) et tables du chef d'orchestre du rythme.
 * Aucune date, aucun réseau, aucun aléa : tout est déterministe.
 */

/** Mesures relevées sur la vidéo de référence (222,6 s, 1113 images). */
export const MESURES_REFERENCE = {
  /** Durée totale de la vidéo de référence. */
  dureeMs: 222600,
  /** Nombre d'images de la vidéo de référence. */
  images: 1113,
  /** Coupes franches. */
  coupes: 114,
  /** Coupes par minute (114 / 3,71 min). */
  coupesParMinute: 30.7,
  /** Durée de plan médiane. */
  dureePlanMedianeMs: 2000,
  /** Durée de plan moyenne. */
  dureePlanMoyenneMs: 1940,
  /** Plan le plus court. */
  dureePlanPlusCourteMs: 200,
  /** Plan le plus long. */
  dureePlanPlusLongueMs: 7000,
  /** Plans de moins de 1 s. */
  plansMoinsDe1s: 15,
  /** Plans de 1 à 3 s. */
  plansDe1A3s: 89,
  /** Plans de 3 à 6 s. */
  plansDe3A6s: 10,
  /** Plans de plus de 6 s. */
  plansPlusDe6s: 1,
  /** Mouvements continus (zooms, animations). */
  mouvementsContinus: 52,
  /** Durée moyenne d'un mouvement continu. */
  dureeMouvementMoyenneMs: 1060,
  /** Coupes par tranche de 30 s (accroche très dense, puis rythme régulier). */
  coupesParTranche30s: [21, 16, 15, 17, 15, 12, 13, 5],
} as const;

/** Les trois niveaux du chef d'orchestre du rythme. */
export const NIVEAUX_RYTHME = ["sobre", "standard", "dynamique"] as const;
export type NiveauRythme = (typeof NIVEAUX_RYTHME)[number];

/** Réglage d'un niveau de rythme. */
export interface ReglageNiveau {
  /** Durée de plan médiane visée. */
  dureePlanMedianeMs: number;
  /** Aucun plan ne dépasse cette durée. */
  planMaxMs: number;
  /** Nombre d'événements visuels visés par minute. */
  evenementsParMinute: number;
  /** Part des événements placés dans les 15 premiers pour cent de la vidéo (accroche). */
  partEvenementsPremiers15Pourcent: number;
}

/**
 * Table des niveaux. L'accroche est 1,6 fois plus dense que la moyenne en dynamique et en standard, 1,2 fois en
 * sobre : la part vaut donc 0,24 (0,15 × 1,6) ou 0,18 (0,15 × 1,2).
 */
export const NIVEAUX: Readonly<Record<NiveauRythme, ReglageNiveau>> = {
  sobre: {
    dureePlanMedianeMs: 6000,
    planMaxMs: 15000,
    evenementsParMinute: 8,
    partEvenementsPremiers15Pourcent: 0.18,
  },
  standard: {
    dureePlanMedianeMs: 3500,
    planMaxMs: 10000,
    evenementsParMinute: 18,
    partEvenementsPremiers15Pourcent: 0.24,
  },
  dynamique: {
    dureePlanMedianeMs: 2000,
    planMaxMs: 7000,
    evenementsParMinute: 31,
    partEvenementsPremiers15Pourcent: 0.24,
  },
};

/** Niveau retenu quand le générateur n'est pas dans la table. */
export const NIVEAU_PAR_DEFAUT: NiveauRythme = "standard";

/** Niveau par défaut de chaque générateur connu. */
export const PROFILS_GENERATEURS: Readonly<Record<string, NiveauRythme>> = {
  facecam: "standard",
  "facecam-animee": "dynamique",
  "demo-facecam": "standard",
  avocat: "sobre",
  "cas-concret": "sobre",
  "tableau-anime": "standard",
  "image-video": "standard",
  "tutoriel-outil": "sobre",
  neutre: "sobre",
};

/**
 * Niveau par défaut d'un générateur ; un id inconnu rend « standard ».
 *
 * `Object.hasOwn` est indispensable : sans lui, une clé héritée d'`Object.prototype` (« toString », « __proto__ »,
 * « constructor »…) serait renvoyée telle quelle au lieu du niveau par défaut.
 */
export function niveauParDefaut(generateur: string): NiveauRythme {
  if (!Object.hasOwn(PROFILS_GENERATEURS, generateur)) return NIVEAU_PAR_DEFAUT;
  return PROFILS_GENERATEURS[generateur] ?? NIVEAU_PAR_DEFAUT;
}

/** Durée minimale prise en charge par le planificateur. */
export const DUREE_MIN_MS = 2000;
/** Durée maximale prise en charge par le planificateur. */
export const DUREE_MAX_MS = 300000;
