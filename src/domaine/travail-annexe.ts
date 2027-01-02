/** X-22e : PUR. */
import type { TypeTravail } from "./types";

/** Un travail qui ne touche ni le statut, ni l'étape, ni la version choisie de la vidéo. */
export function travailAnnexe(type: TypeTravail): boolean {
  return type === "reexport" || type === "apercu";
}
