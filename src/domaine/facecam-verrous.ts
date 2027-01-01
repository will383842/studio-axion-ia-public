/**
 * VERROUS de la face caméra (X-16). Décor fait par IA, images fabriquées, fond flouté et zoom progressif ne
 * s'allument jamais, même si un ancien réglage est resté allumé en base : exprès, aucun réglage ne lit ce fichier.
 */

/** Mêmes clés qu'`etapesOptionnellesPermises` (`src/moteurs/montage-facecam/accroches.ts`). */
export const VERROUS_FACECAM = { decor: false, effetsRealistes: false, logoRecolore: false } as const;

/** Effets du rythme jamais posés sur une face caméra : ils floutent ou cachent le fond, tournent, ou zooment. */
export const EFFETS_RYTHME_REFUSES = ["mouvement-continu", "eventail-cartes", "telephone-3d", "capture-fond-flou", "noir-blanc-tampon", "etape-fond-flou", "fin-logo-noir"] as const;
