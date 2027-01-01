/**
 * Ce que ce conteneur sait faire (X-12), annoncé par `GET /sante` : le nom des opérations réellement passées aux files.
 * `/sante` répond sans clé : ici ni chemin, ni adresse, ni nom de fichier, ni identifiant de travail.
 */

/** À augmenter quand la liste des capacités change. */
export const VERSION = "2";

/** Liste triée, sans doublon. PUR. */
export function capacitesRendu(operations: readonly string[]): string[] {
  // X-17 : la composition sait dessiner la fin de marque du face caméra (slogan, quatre formats).
  const plus = operations.includes("composition") ? ["composition.fin-facecam"] : [];
  return [...new Set([...operations, ...plus])].sort();
}
