/**
 * Ce que ce conteneur sait faire (X-12), annoncé par `GET /sante` : le nom des opérations réellement passées aux files.
 * `/sante` répond sans clé : ici ni chemin, ni adresse, ni nom de fichier, ni identifiant de travail.
 */

/** À augmenter quand la liste des capacités change. */
export const VERSION = "10";

/** Cartes que porte l'opération `composition` de cette image. */
export const CARTES = ["carte.ecran-en-grand", "carte.capture-telephone", "carte.jauge-chiffre"] as const;

/** Liste triée, sans doublon. PUR. */
export function capacitesRendu(operations: readonly string[]): string[] {
  // A-13 : la composition sait baisser le son du fichier livré. X-22c : elle sait rendre un aperçu.
  // A-10b : les animations se rendent aussi en 4:5, en carré et en 16:9. D-10 : elles savent recevoir les captures de la personne. D-16 : dessiner une scène inventée.
  // X-17 : la composition sait dessiner la fin de marque du face caméra.
  // D-08 : hors 9:16, un aplat derrière les plaquettes qui cachent la personne.
  const animation = operations.includes("facecam-animation") ? ["facecam-animation.captures", "facecam-animation.formats", "facecam-animation.plein-ecran", "facecam-animation.scene"] : [];
  return [...new Set([...operations, ...animation, ...(operations.includes("composition") ? [...CARTES, "composition.son-livre", "composition.apercu", "composition.fin-facecam"] : [])])].sort();
}
