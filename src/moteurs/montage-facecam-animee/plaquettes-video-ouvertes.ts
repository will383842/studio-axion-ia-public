/**
 * Liste des plaquettes à vidéo, partagée par le repli du téléphone et les animations du montage face caméra. PUR.
 * Éteint : sans l'option, la liste est exactement `IDS_PLAQUETTES_A_VIDEO_V4`.
 */
import { IDS_PLAQUETTES_A_VIDEO_V4 } from "./repli-sans-video-v4";

/** Égal à `ID_TELEPHONE_VIDEO` de `rendus-lot6.tsx` (vérifié par l'essai du repli) ; on n'importe pas le rendu. */
export const ID_PLAQUETTE_TELEPHONE_VIDEO = "telephone-video";

/** Seul `telephoneVideo === true` ajoute le téléphone à la liste. PUR. */
export function idsPlaquettesAVideoOuvertes(options?: { telephoneVideo?: unknown }): readonly string[] {
  if (options?.telephoneVideo !== true) return IDS_PLAQUETTES_A_VIDEO_V4;
  return Object.freeze([...IDS_PLAQUETTES_A_VIDEO_V4, ID_PLAQUETTE_TELEPHONE_VIDEO]);
}
