/**
 * Seuils de la carte de qualité de la prise, en constantes nommées. PUR.
 * Les bornes sont incluses dans la zone « bonne » sauf indication contraire.
 */

/** Luminance du visage : trop sombre en dessous de 0,28. */
export const LUMINOSITE_MIN = 0.28;
/** Luminance du visage : trop claire au-dessus de 0,82. */
export const LUMINOSITE_MAX = 0.82;

/** Bruit du visage : « à améliorer » au-dessus de 0,06. */
export const BRUIT_VISAGE_MAX = 0.06;

/** Écart de couleur de peau (ΔE00) : « moyen » à partir de 3. */
export const ECART_COULEUR_MOYEN = 3;
/** Écart de couleur de peau (ΔE00) : « à améliorer » à partir de 4. */
export const ECART_COULEUR_A_AMELIORER = 4;

/** Sonie « bonne » : de -16 à -13 LUFS, bornes incluses. */
export const SONIE_BONNE_MIN = -16;
export const SONIE_BONNE_MAX = -13;
/** Sonie « moyenne » : de -20 à -16, ou de -13 à -11 (bornes extérieures incluses). */
export const SONIE_MOYENNE_MIN = -20;
export const SONIE_MOYENNE_MAX = -11;

/** Crête : « à améliorer » au-dessus de -1 dBTP. */
export const CRETE_MAX_DBTP = -1;

/** Bruit de fond : « à améliorer » au-dessus de -50 dB. */
export const BRUIT_FOND_MAX_DB = -50;

/** Marge absorbant l'arrondi des nombres flottants sur les bornes exactes (0,35 − 0,5 par exemple). */
export const MARGE_ERREUR_CALCUL = 1e-9;

/** Centre horizontal visé pour le visage. */
export const VISAGE_CENTRE_X = 0.5;
/** Écart horizontal toléré autour du centre : décentré au-delà de 0,15. */
export const VISAGE_ECART_X_MAX = 0.15;

/** Centre vertical attendu du visage (yeux dans le tiers supérieur), bornes incluses. */
export const YEUX_CENTRE_Y_MIN = 0.25;
export const YEUX_CENTRE_Y_MAX = 0.45;

/**
 * Prise BRUTE (B-14) : seuils à part, ceux du dessus valent pour une vidéo finie.
 * PROVISOIRES : réglés sur des sons de synthèse, aucune vraie prise n'a été entendue.
 */
export const BRUTE_PART_SATUREE_MAX = 0.001;
export const BRUTE_SONIE_MIN = -35;
export const BRUTE_ECART_VOIX_FOND_MIN_DB = 32;
export const BRUTE_RETOMBEE_MAX_MS = 150;
