/**
 * Genre d'une épingle pour la variété par jour (PUR). Déduit du titre et du texte alternatif, jamais d'un réseau :
 * « photo de Will » (ou du fondateur, portrait), « Formation IA… » (formation testée avant la photo, comme les brouillons), sinon « autre » (cas ambigu compris).
 */
import type { GenreEpingle } from "./planification";

/** « Formation IA », dont la série « Formation IA à <ville> » : une seule par jour. Partagé avec la validation des brouillons. */
export const MOTIF_FORMATION_IA = /\bformation\s+ia\b/;
/** Photo du fondateur (ou portrait, photo de Will / Williams / Williams Jullin) : à ne pas répéter dans la journée. */
export const MOTIF_PHOTO_FONDATEUR = /\b(?:photo|portrait)\s+(?:du\s+fondateur|de\s+la\s+fondatrice|de\s+will(?:iams)?(?:\s+jullin)?)\b/;

const sansAccents = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function genreDeLEpingle(champs: { titre?: string; texteAlternatif?: string }): GenreEpingle {
  const texte = sansAccents([champs.titre, champs.texteAlternatif].filter((x): x is string => !!x).join("\n"));
  if (MOTIF_FORMATION_IA.test(texte)) return "formation-ville";
  if (MOTIF_PHOTO_FONDATEUR.test(texte)) return "photo-will";
  return "autre";
}
