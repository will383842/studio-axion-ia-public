/**
 * Fiche 22 du plan des effets V4 (#17) : défilé de cartes 9:16 avec une étiquette inclinée par carte. Pièce NEUVE, non
 * branchée, PUR : aucun réseau, aucune horloge, aucun `Math.random` (le hasard vient de `graine`), imports relatifs
 * seulement. 9:16 : colonne qui défile vers le haut ; 16:9 : rangée qui défile vers la gauche. Dans les deux cas la
 * vitesse est constante (la position est linéaire en `t`) et chaque carte garde le ratio 9:16 (largeur / hauteur).
 *
 * La zone utile et le défilement constant viennent de `geometrieFil` (réutilisée sans modification, transposée pour la
 * rangée) ; la carte est ensuite re-encadrée au ratio 9:16 autour de ce défilement. L'entrée d'une carte est l'instant
 * où son bord d'attaque franchit la zone : la carte s'y allume (opacité / échelle), puis son étiquette tombe quatre
 * images plus tard (opacité et descente). Les textes passent la garde `texteGenerique` — un texte refusé laisse sa
 * carte neutre, sans étiquette. Aucune vidéo n'est choisie ni reçue : les cartes sont neutres.
 */
import { progres } from "../courbes";
import { DUREES, FPS_MOTION } from "../jetons";
import { aleaGraine } from "../petits-objets/graine";
import { geometrieFil } from "./ecrans-composes";
import { texteGenerique } from "./textes-generiques";

/** Éteint : rien ne branche cette pièce. Seul `true` (lu par un interrupteur) l'allumerait. */
export const DEFILE_ETIQUETTES_ACTIF = false;

/** Nombre de cartes admis (borné). */
export const MIN_CARTES = 2;
export const MAX_CARTES = 6;
/** Une étiquette tient en trois mots au plus. */
export const MOTS_MAX_ETIQUETTE = 3;
/** Inclinaison maximale (degrés) : l'angle est tiré dans [−8, +8] selon la graine. */
export const ANGLE_MAX_DEGRES = 8;
/** L'étiquette tombe quatre images après l'entrée de sa carte. */
export const IMAGES_AVANT_ETIQUETTE = 4;
export const DELAI_ETIQUETTE = IMAGES_AVANT_ETIQUETTE / FPS_MOTION;

/** Rapport d'une carte : 9:16 (largeur / hauteur), dans les deux dispositions. */
export const RATIO_CARTE = 9 / 16;

/** Part de la hauteur de la zone occupée par une carte. */
const PART_HAUTEUR_CARTE = 0.62;
/** Écart entre deux cartes (part de la longueur utile de l'axe de défilement). */
const PART_ECART = 0.04;
/** Vitesse constante : part de l'axe de défilement parcourue par seconde. */
const PART_VITESSE = 0.35;
/** Boîte de l'étiquette dans sa carte. */
const PART_LARGEUR_ETIQUETTE = 0.84;
const PART_HAUTEUR_ETIQUETTE = 0.22;
const PART_Y_ETIQUETTE = 0.2;
/** Course de la chute de l'étiquette (part de la hauteur de la carte). */
const PART_CHUTE_ETIQUETTE = 0.04;
/** Échelle de départ de la carte : entrée douce, sans rebond. */
const ECHELLE_DEPART_CARTE = 0.96;

export type Rect = { x: number; y: number; w: number; h: number };
export type DispositionDefile = "colonne" | "rangee";

/** Étiquette posée sur sa carte, dans le repère du cadre ; `opacite` est nulle avant `entree`. */
export type EtiquetteDefile = Rect & {
  texte: string;
  /** Degrés, dans [−ANGLE_MAX_DEGRES, +ANGLE_MAX_DEGRES]. */
  angle: number;
  /** 0 avant l'entrée (carte + 4 images), puis montée douce jusqu'à 1. */
  opacite: number;
  /** Instant (s) où l'étiquette commence à tomber (entrée de la carte + 4 images). */
  entree: number;
  /** Course totale de la chute (px), de la position haute à la position posée. */
  chute: number;
};

export type CarteDefile = Rect & {
  rayon: number;
  /** Instant (s) où le bord d'attaque de la carte franchit la zone. */
  entree: number;
  /** 0 avant l'entrée, puis montée douce jusqu'à 1 (l'entrée est visible). */
  opacite: number;
  /** Échelle de la carte pendant son entrée (0,96 → 1). */
  echelle: number;
  /** `null` si le texte est absent ou refusé par la garde : la carte reste neutre. */
  etiquette: EtiquetteDefile | null;
};

export type ResultatDefile = {
  /** `colonne` (9:16, défile vers le haut) ou `rangee` (16:9, défile vers la gauche). */
  disposition: DispositionDefile;
  /** Zone utile (marges de 6 %), dans le repère du cadre. */
  zone: Rect;
  cartes: CarteDefile[];
};

const borne = (v: number, min: number, max: number, defaut: number): number =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defaut;

/** Nombre entier de cartes dans [2, 6] ; une valeur absente ou non finie vaut 2. */
function nombreCartes(cartes: number): number {
  return Math.floor(borne(cartes, MIN_CARTES, MAX_CARTES, MIN_CARTES));
}

/** Texte d'étiquette valide (nettoyé) ou `null` : au plus 3 mots et accepté par la garde commune. */
function etiquetteValide(texte: unknown): string | null {
  if (typeof texte !== "string") return null;
  const propre = texte.trim();
  if (propre === "") return null;
  if (propre.split(/\s+/).length > MOTS_MAX_ETIQUETTE) return null;
  if (!texteGenerique(propre).ok) return null;
  return propre;
}

/** Angle pur dans [−8, +8] : même graine et même carte donnent toujours le même angle. */
function angleEtiquette(graine: number, indice: number): number {
  return (aleaGraine(graine, 100 + indice) - 0.5) * 2 * ANGLE_MAX_DEGRES;
}

/**
 * Étiquette posée dans le haut de sa carte (boîte dans le repère du cadre), ou `null` si le texte est refusé. Elle
 * commence à tomber à `entreeCarte + DELAI_ETIQUETTE` : avant, opacité nulle et position haute ; ensuite, descente
 * douce jusqu'à sa position posée.
 */
function etiquetteDe(
  carte: Rect,
  indice: number,
  texte: unknown,
  t: number,
  graine: number,
  entreeCarte: number,
): EtiquetteDefile | null {
  const valide = etiquetteValide(texte);
  if (valide === null) return null;
  const w = carte.w * PART_LARGEUR_ETIQUETTE;
  const h = Math.min(carte.h * PART_HAUTEUR_ETIQUETTE, carte.w * 0.4);
  const entree = entreeCarte + DELAI_ETIQUETTE;
  const chute = carte.h * PART_CHUTE_ETIQUETTE;
  const k = progres(t, entree, DUREES.entreeCourte);
  return {
    texte: valide,
    angle: angleEtiquette(graine, indice),
    x: carte.x + (carte.w - w) / 2,
    y: carte.y + carte.h * PART_Y_ETIQUETTE - h / 2 - chute * (1 - k),
    w,
    h,
    opacite: k,
    entree,
    chute,
  };
}

/**
 * Défilé pur. `t` : secondes. 9:16 (largeur < hauteur) : colonne verticale ; 16:9 (largeur ≥ hauteur) : rangée
 * horizontale. Les cartes (ratio 9:16) se déplacent à vitesse constante et reçoivent chacune une étiquette, tirée de
 * `etiquettes` et refusée → `null`. Le résultat ne dépend que des arguments (déterminisme image par image).
 */
export function defileEtiquettes(p: {
  largeur: number;
  hauteur: number;
  cartes: number;
  etiquettes: string[];
  t: number;
  graine: number;
}): ResultatDefile {
  const largeur = Number.isFinite(p.largeur) && p.largeur > 0 ? p.largeur : 1080;
  const hauteur = Number.isFinite(p.hauteur) && p.hauteur > 0 ? p.hauteur : 1920;
  const n = nombreCartes(p.cartes);
  const t = Number.isFinite(p.t) ? Math.max(0, p.t) : 0;
  const graine = Number.isFinite(p.graine) ? p.graine : 0;
  const etiquettes = Array.isArray(p.etiquettes) ? p.etiquettes : [];
  const rangee = largeur >= hauteur;

  // La rangée 16:9 est la colonne 9:16 calculée sur des dimensions échangées puis transposée : même zone utile, même
  // défilement constant, aucun calcul dupliqué. `geometrieFil` fournit la zone et l'avance linéaire en `t`.
  const vitesse = (rangee ? largeur : hauteur) * PART_VITESSE;
  const g = rangee
    ? geometrieFil({ largeur: hauteur, hauteur: largeur, cartes: n, t, vitesse })
    : geometrieFil({ largeur, hauteur, cartes: n, t, vitesse });
  const zone: Rect = rangee
    ? { x: g.zone.y, y: g.zone.x, w: g.zone.h, h: g.zone.w }
    : { x: g.zone.x, y: g.zone.y, w: g.zone.w, h: g.zone.h };

  // Cartes re-encadrées au ratio 9:16 autour du défilement commun. Le bord d'attaque de la première carte part de la
  // limite de la zone à `t = 0` : l'entrée d'une carte est donc un vrai franchissement visible de la zone.
  const hCarte = zone.h * PART_HAUTEUR_CARTE;
  const wCarte = hCarte * RATIO_CARTE;
  const pas = (rangee ? wCarte : hCarte) + (rangee ? zone.w : zone.h) * PART_ECART;
  const bordAttaque = g.cartes[0].y + g.zone.h * 0.5;

  const cartes: CarteDefile[] = Array.from({ length: n }, (_, i) => {
    const entree = (i * pas) / vitesse;
    const avance = bordAttaque + i * pas;
    const boite: Rect = rangee
      ? { x: avance, y: zone.y + (zone.h - hCarte) / 2, w: wCarte, h: hCarte }
      : { x: zone.x + (zone.w - wCarte) / 2, y: avance, w: wCarte, h: hCarte };
    const opacite = progres(t, entree, DUREES.entree);
    return {
      ...boite,
      rayon: wCarte * 0.06,
      entree,
      opacite,
      echelle: ECHELLE_DEPART_CARTE + (1 - ECHELLE_DEPART_CARTE) * opacite,
      etiquette: etiquetteDe(boite, i, etiquettes[i], t, graine, entree),
    };
  });

  return { disposition: rangee ? "rangee" : "colonne", zone, cartes };
}
