/**
 * La porte des images de la personne filmée (X-01a) : le SEUL passage de ces images vers Claude. Fonctions pures.
 * Refus par défaut : sans preuve de masquage, une image ne part pas. « Visage non trouvé » n'est pas une preuve.
 */
import { seRecouvrent, type RectanglePx } from "@/briques/formats-facecam/zones";

/** Valeurs du réglage `facecam.imagesClaude`. Il n'existe pas de valeur « images entières ». */
export type ModeImagesClaude = "aucune" | "masquees";

export const PLAFOND_IMAGES_MASQUEES = 12;

/** Toute autre valeur que « masquees » (absente, illisible, inconnue) vaut « aucune ». */
export function modeImagesClaude(valeur: unknown): ModeImagesClaude {
  return valeur === "masquees" ? "masquees" : "aucune";
}

/** Trie les images : en « masquees », seules celles marquées `masquee === true` passent, 12 au plus. */
export function imagesPermises<T extends { legende: string; masquee?: boolean }>(images: T[], mode: ModeImagesClaude): { images: T[]; refusees: { legende: string; raison: string }[] } {
  const permises: T[] = [];
  const refusees: { legende: string; raison: string }[] = [];
  for (const image of images) {
    const raison =
      mode !== "masquees" ? "réglage « aucune »" : image.masquee !== true ? "image non masquée" : permises.length >= PLAFOND_IMAGES_MASQUEES ? `au-delà de ${PLAFOND_IMAGES_MASQUEES} images` : null;
    if (raison) refusees.push({ legende: image.legende, raison });
    else permises.push(image);
  }
  return { images: permises, refusees };
}

/** Le visage est-il caché par au moins un élément posé sur l'image ? */
export function visageCache(visage: RectanglePx, elements: RectanglePx[]): boolean {
  return elements.some((element) => seRecouvrent(visage, element));
}
