/**
 * Ce que ce conteneur sait faire (X-12), annoncé par `GET /sante` : le nom des opérations réellement passées aux files.
 * `/sante` répond sans clé : ici ni chemin, ni adresse, ni nom de fichier, ni identifiant de travail.
 */

/** À augmenter quand la liste des capacités change. */
export const VERSION = "7";

/** Cartes que porte l'opération `composition` de cette image. */
export const CARTES = ["carte.ecran-en-grand", "carte.capture-telephone", "carte.jauge-chiffre"] as const;

/** Liste triée, sans doublon. PUR. */
export function capacitesRendu(operations: readonly string[]): string[] {
  // A-13 : la composition sait baisser le son du fichier livré.
  // D-10 : les animations savent recevoir les captures de la personne.
  const captures = operations.includes("facecam-animation") ? ["facecam-animation.captures"] : [];
  return [...new Set([...operations, ...captures, ...(operations.includes("composition") ? [...CARTES, "composition.son-livre"] : [])])].sort();
}
