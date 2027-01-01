/** Phrase d'alerte du calendrier quand la file des posts « collaborateur » dépasse 4 semaines (fiche G2). PUR. */
export const SEMAINES_FILE_ALERTE = 4;

export function phraseAlerteFileCollaborateurs(valeur: unknown): string | null {
  if (!valeur || typeof valeur !== "object") return null;
  const semaines = (valeur as { semaines?: unknown }).semaines;
  if (typeof semaines !== "number" || !Number.isFinite(semaines) || semaines <= SEMAINES_FILE_ALERTE) return null;
  return `La file des posts de collaborateurs Axion-IA.com attend depuis ${Math.floor(semaines)} semaines : validez ou archivez des créneaux « collab ».`;
}
