/**
 * FICHE 18 (effets V4) : capture d'écran (ou fiche d'avis) posée sur un fond flou. Géométrie PURE, aucun React,
 * aucun réseau, aucune horloge, aucun hasard, imports RELATIFS seulement.
 *
 * La capture elle-même est fournie par l'appelant (`src` dans la composition) : cette brique ne connaît ni adresse
 * ni texte. Elle calcule seulement la carte (ratio de la capture, centrée), la seconde forme qui lui sert d'ombre
 * (rectangle décalé, jamais un filtre d'ombre) et l'entrée d'échelle de 0,92 à 1 en 8 images.
 *
 * Le flou et l'assombrissement du fond reprennent les valeurs de `habillage-commun/fond-flou-carte.ts`, plafonnées
 * à 12 px comme l'exige la fiche.
 */
import { lineaire } from "../courbes";
import { FPS_MOTION } from "../jetons";
import { FOND_FLOU_DEFAUT } from "../habillage-commun/fond-flou-carte";
import type { RectCarte } from "./carte-video";

/** Interrupteur neuf : ÉTEINT. Aucun branchement tant que la fiche n'est pas validée. */
export const CAPTURE_FOND_FLOU_ACTIF = false;

/** Ratios de capture acceptés. */
export type RatioCapture = "16:9" | "9:16" | "1:1";

/** Rapport largeur / hauteur de chaque ratio de capture. */
const RATIOS: Readonly<Record<RatioCapture, number>> = Object.freeze({
  "16:9": 16 / 9,
  "9:16": 9 / 16,
  "1:1": 1,
});

/** Part maximale du cadre occupée par la carte (80 % en paysage, 90 % en portrait), largeur comme hauteur. */
export const PART_LARGEUR_PAYSAGE = 0.8;
export const PART_LARGEUR_PORTRAIT = 0.9;

/** Décalage de la seconde forme (ombre) : part de la largeur et de la hauteur du cadre. */
export const DECALAGE_OMBRE = 0.012;

/** Entrée : échelle de départ et durée exprimée en images à la cadence du studio. */
export const ECHELLE_DEPART = 0.92;
export const IMAGES_ENTREE = 8;
export const DUREE_ENTREE_SEC = IMAGES_ENTREE / FPS_MOTION;

/** Plafonds du fond (valeurs reprises de `FOND_FLOU_DEFAUT`). */
export const FLOU_MAX_PX = 12;
export const ASSOMBRISSEMENT_MAX = 0.6;

export interface OptionsCaptureSurFlou {
  largeur: number;
  hauteur: number;
  /** Ratio de la capture fournie par l'appelant. */
  ratioCapture: RatioCapture;
  /** Instant courant (s). */
  t: number;
  /** Début de l'entrée (s). */
  debut: number;
  /** Flou du fond en px (0 à 12, défaut : valeur de `FOND_FLOU_DEFAUT`). */
  flouPx?: number;
  /** Assombrissement du fond (0 à 0,6, défaut : valeur de `FOND_FLOU_DEFAUT`). */
  assombrissement?: number;
}

export interface FondCaptureSurFlou {
  flouPx: number;
  assombrissement: number;
}

export interface ResultatCaptureSurFlou {
  carte: RectCarte;
  ombre: RectCarte;
  echelle: number;
  fond: FondCaptureSurFlou;
}

const fini = (v: number, defaut: number): number => (typeof v === "number" && Number.isFinite(v) ? v : defaut);
const borne = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Dimension utilisable : un nombre fini strictement positif, sinon 0 (aucun NaN ne fuit). */
const dimension = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Géométrie de la capture sur fond flou à l'instant `t` (s), pour un début d'entrée `debut` (s).
 *
 * La carte garde le ratio de la capture et reste centrée. Sa largeur ne dépasse jamais 80 % du cadre en vidéo
 * paysage (16:9) ni 90 % en vidéo portrait (9:16), et sa hauteur reste sous le même plafond. L'ombre est un simple
 * rectangle décalé vers le bas et la droite (deuxième forme, aucun filtre). L'échelle part de 0,92 à `debut` et
 * atteint 1 après 8 images, puis y reste.
 */
export function captureSurFlou(options: OptionsCaptureSurFlou): ResultatCaptureSurFlou {
  const L = dimension(fini(options.largeur, 0));
  const H = dimension(fini(options.hauteur, 0));
  // Repli 16:9 pour un ratio inconnu, y compris une clé HÉRITÉE à l'exécution (`toString`, `__proto__`,
  // `constructor`) : une simple lecture `RATIOS[clé]` renverrait alors une fonction et produirait des NaN.
  const rapport = Object.prototype.hasOwnProperty.call(RATIOS, options.ratioCapture)
    ? RATIOS[options.ratioCapture]
    : RATIOS["16:9"];

  // Le plafond de largeur suit l'orientation de la VIDÉO (paysage 80 %, portrait 90 %).
  const part = L > H ? PART_LARGEUR_PAYSAGE : PART_LARGEUR_PORTRAIT;
  const largeurMax = L * part;
  const hauteurMax = H * part;

  const w = Math.min(largeurMax, hauteurMax * rapport);
  const h = w / rapport;
  const carte: RectCarte = { x: (L - w) / 2, y: (H - h) / 2, w, h };

  const decalageX = L * DECALAGE_OMBRE;
  const decalageY = H * DECALAGE_OMBRE;
  const ombre: RectCarte = { x: carte.x + decalageX, y: carte.y + decalageY, w: carte.w, h: carte.h };

  // Rampe linéaire par image : 0,92 à `debut`, 1 exactement après 8 images.
  const k = lineaire(fini(options.t, 0), fini(options.debut, 0), DUREE_ENTREE_SEC);
  const echelle = ECHELLE_DEPART + (1 - ECHELLE_DEPART) * k;

  const flouPx = borne(fini(options.flouPx ?? FOND_FLOU_DEFAUT.flouPx, FOND_FLOU_DEFAUT.flouPx), 0, FLOU_MAX_PX);
  const assombrissement = borne(
    fini(options.assombrissement ?? FOND_FLOU_DEFAUT.assombrir, FOND_FLOU_DEFAUT.assombrir),
    0,
    ASSOMBRISSEMENT_MAX,
  );

  return { carte, ombre, echelle, fond: { flouPx, assombrissement } };
}
