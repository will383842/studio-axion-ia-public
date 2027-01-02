/**
 * Ce que ce conteneur sait faire (X-12), annoncé par `GET /sante` : le nom des opérations réellement passées aux files.
 * `/sante` répond sans clé : ici ni chemin, ni adresse, ni nom de fichier, ni identifiant de travail.
 */

/** À augmenter quand la liste des capacités change. */
export const VERSION = "3";

/** Liste triée, sans doublon. PUR. */
export function capacitesRendu(operations: readonly string[]): string[] {
  // A-13 : la composition sait baisser le son du fichier livré.
  return [...new Set([...operations, ...(operations.includes("composition") ? ["composition.son-livre"] : [])])].sort();
}
