/**
 * NIVEAU SONORE — une seule source pour la cible et les deux passes du filtre `loudnorm`.
 *
 * Décision de Will (17/10/2026) : voix à -27,4 LUFS, « on entend à peine » → son final à -14 LUFS intégré, pic vrai
 * ≤ -1,5 dBTP. Ce module ne porte QUE les valeurs et les chaînes de filtre : aucune mesure, aucun accès disque.
 * Les chaînes produites ici sont celles du rendu facecam-v4 ; elles ne doivent pas changer d'un octet (les tests
 * les comparent à des littéraux recopiés de l'ancien code).
 */

/** Niveau intégré visé (LUFS). */
export const CIBLE_LUFS = -14;
/** Pic vrai maximal visé (dBTP), avant la marge d'encodage AAC. */
export const CRETE_DBTP = -1.5;
/** Plage de sonie visée (LU). */
export const PLAGE_LRA = 11;

/** Marges (dB) sous le pic visé avant l'AAC, essayées dans l'ordre : l'encodage AAC dépasse de 0,7 à 2 dB selon le son (mesuré sur la vraie prise). */
export const MARGES_PIC_AAC_DB: readonly number[] = [1, 2, 3, 4, 5];

/** Écriture du filtre `loudnorm` dans une recette (préfixe partagé par les contrôles de `nettoyage-audio`). */
export const PREFIXE_FILTRE_LOUDNORM = "loudnorm=";

/** Paramètres de cible du filtre `loudnorm` (I, TP après marge, LRA), au format FFmpeg. PUR. */
export function cibleLoudnorm(margeDb: number): string {
  return `I=${CIBLE_LUFS}:TP=${+(CRETE_DBTP - margeDb).toFixed(2)}:LRA=${PLAGE_LRA}`;
}

export interface MesureLoudnorm {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

/** Passe 1 de la normalisation : mesure (JSON sur stderr). PUR. */
export function filtreLoudnormMesure(margeDb: number = MARGES_PIC_AAC_DB[0]): string {
  return `${PREFIXE_FILTRE_LOUDNORM}${cibleLoudnorm(margeDb)}:print_format=json`;
}

/** Passe 2 : normalisation d'après la mesure, ramenée à 48 kHz (loudnorm travaille à 192 kHz). PUR. */
export function filtreLoudnormFinal(m: MesureLoudnorm, margeDb: number = MARGES_PIC_AAC_DB[0]): string {
  return `${PREFIXE_FILTRE_LOUDNORM}${cibleLoudnorm(margeDb)}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`;
}
