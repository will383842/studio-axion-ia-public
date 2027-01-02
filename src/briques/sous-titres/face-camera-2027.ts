/**
 * SOUS-TITRES « FACE CAMÉRA 2027 » (fiche D-03) : le modèle (couleurs, lettre, rythme). PUR, imports RELATIFS seulement :
 * ce dossier et `../charte` sont copiés tels quels dans l'image de `studio-rendu`.
 * Lettres ivoire, contour brun foncé, mot dit en corail, aucune pastille.
 */
import { CHARTE_2027 } from "../charte/charte-2027";
import { GABARITS, type CouleursSousTitres, type DefinitionGabarit } from "./style";
import type { SegmentRendu } from "./types-rendu";

export const MODELE_FACE_CAMERA_2027 = "face-camera-2027" as const;

/** `id` « karaoke » : le dessin mot à mot en dépend. Les mots à venir restent ivoire, seul le mot dit change de couleur. */
export const GABARIT_FACE_CAMERA_2027: DefinitionGabarit = {
  ...GABARITS.karaoke,
  nom: "Face caméra 2027",
  police: "Manrope ExtraBold",
  poids: 800,
  taillePx: 70,
  contourPx: 3,
  motsMin: 1,
  motsMax: 4,
  opaciteAVenir: 1,
  espaceMotsEm: 0.28,
};

export const COULEURS_FACE_CAMERA_2027: CouleursSousTitres = {
  texte: CHARTE_2027.couleurs.texteClair,
  accent: CHARTE_2027.couleurs.corail,
  contour: CHARTE_2027.couleurs.contour,
};

export const RYTHME_FACE_CAMERA_2027 = { dureeMinSec: 0.4, dureeMinTroisMotsSec: 0.83, visibleMinSec: 0.4, blancSec: 0.3, cibleCps: 17, alerteCps: 20 } as const;

/** Caractères à lire par seconde d'affichage, espaces compris. */
export function caracteresParSeconde(s: Pick<SegmentRendu, "mots" | "debutSec" | "finSec">): number {
  return s.mots.map((m) => m.mot).join(" ").length / Math.max(1e-3, s.finSec - s.debutSec);
}
