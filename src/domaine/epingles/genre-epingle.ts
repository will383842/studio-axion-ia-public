/**
 * Genre d'une épingle pour la variété par jour (PUR). Déduit du titre et du texte alternatif, jamais d'un réseau :
 * « photo de Will » (ou du fondateur, portrait), « Formation IA à <ville> », sinon « autre » (cas ambigu compris).
 */
import type { GenreEpingle } from "./planification";

const MOTIF_PHOTO = /\b(?:photo|portrait)\s+(?:du\s+fondateur|de\s+la\s+fondatrice|de\s+will)\b/;
const MOTIF_FORMATION_VILLE = /\bformation\s+ia\s+a\s+[a-z]/;

const sansAccents = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function genreDeLEpingle(champs: { titre?: string; texteAlternatif?: string }): GenreEpingle {
  const texte = sansAccents([champs.titre, champs.texteAlternatif].filter((x): x is string => !!x).join("\n"));
  if (MOTIF_PHOTO.test(texte)) return "photo-will";
  if (MOTIF_FORMATION_VILLE.test(texte)) return "formation-ville";
  return "autre";
}
