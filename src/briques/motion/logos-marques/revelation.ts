/**
 * RÉVÉLATION DE LOGO — CUBE QUI TOURNE, LETTRES QUI ARRIVENT (fiche 16 du plan des effets V4, #7).
 *
 * Module PUR : ni React, ni Remotion, ni réseau, ni horloge, ni hasard. Tout se calcule depuis les arguments
 * (`t`, `debut`, `image`, `ips`, `debutImage`) : deux appels identiques donnent toujours le même résultat.
 * Imports relatifs seulement : le rendu Remotion lit ce fichier tel quel.
 *
 * Trois pièces :
 * - `cubeAuTemps` : rotation Y d'un cube à 4 faces, par quarts de tour. La rotation démarre sur la face 3,
 *   traverse les faces 2 et 1, puis s'arrête NET sur la face logo (face 0) en 0,75 s (≤ 0,8 s).
 * - `lettresAuTemps` : révélation du nom, une lettre toutes les 2 images ; chaque lettre monte et s'allume.
 * - `logoPourRevelation` : choisit le dessin d'un logo de `donnees.ts`. Un statut « a-valider » n'est rendu
 *   qu'en aperçu explicite ; sinon (et pour un identifiant inconnu) on retombe sur le texte du nom.
 *
 * `REVELATION_LOGO_ACTIF` est ÉTEINT : rien n'est branché dans les générateurs.
 */
import { LOGOS_MARQUES, type LogoMarque } from "./donnees";

/** Seul `true` allumerait l'effet ; aucun fichier ne l'appelle encore. */
export const REVELATION_LOGO_ACTIF = false;

/** Face qui porte le logo : la face 0 est celle qui regarde la caméra quand `rotateY` vaut 0. */
export const FACE_LOGO_CUBE = 0;

/** Part maximale de la petite dimension de l'image occupée par le cube du logo (40 %). */
export const PART_LOGO_MAX = 0.4;

/** Valeurs figées du cube : 4 faces, 3 quarts de tour, arrêt en 0,75 s (≤ 0,8 s). */
export const CUBE_REVELATION = Object.freeze({
  /** Nombre de faces du cube (autour de l'axe Y). */
  faces: 4,
  /** Nombre de quarts de tour effectués avant l'arrêt. */
  quartsDeTour: 3,
  /** Durée de la rotation, en secondes (≤ 0,8 s). */
  dureeSec: 0.75,
  /** Angle de départ, en degrés : la face 3 regarde la caméra. */
  angleDepart: -270,
  /** Angle d'arrivée, en degrés : la face logo (0) regarde la caméra. */
  angleArrivee: 0,
  /** Angle d'un quart de tour, en degrés. */
  angleParQuart: 90,
});

/** Valeurs figées des lettres : une lettre toutes les 2 images, montée de 0,16 s. */
export const LETTRES_REVELATION = Object.freeze({
  /** Décalage entre le départ de deux lettres, en images. */
  decalageImages: 2,
  /** Durée de la montée et de l'allumage d'une lettre, en secondes. */
  entreeSec: 0.16,
  /** Position de départ, en % de la hauteur de la lettre (positif = plus bas). */
  decalageDepartPct: 100,
});

/** Cadence de repli quand `ips` est absurde (0, négatif, NaN, Infinity). */
const IPS_DEFAUT = 25;

/** État du cube à un instant donné. */
export interface EtatCubeRevelation {
  /** Rotation autour de l'axe Y, en degrés (de −270° à 0°). */
  readonly rotateY: number;
  /** Indice 0..3 de la face qui regarde la caméra (0 = face logo). */
  readonly faceVisible: number;
}

/** État d'une lettre du nom à une image donnée. */
export interface EtatLettreRevelation {
  /** Opacité de la lettre, de 0 à 1. */
  readonly opacite: number;
  /** Décalage vertical en % de la hauteur de la lettre (positif = plus bas). */
  readonly decalageYPct: number;
}

/** Statut de dessin d'un logo de marque. */
export type StatutLogoRevelation = "a-valider" | "valide";

/** Dessin de logo accepté par la révélation. */
export interface LogoRevelation {
  readonly id: string;
  readonly nom: string;
  readonly couleur: string;
  readonly vue: readonly [number, number, number, number];
  readonly d: string;
  readonly statut: StatutLogoRevelation;
}

/** Repli en texte seul : identifiant inconnu, dessin illisible ou statut non validé hors aperçu. */
export interface RepliTexteRevelation {
  readonly repli: "texte";
  readonly nom: string;
}

export type ResolutionLogoRevelation = LogoRevelation | RepliTexteRevelation;

/** Options de `logoPourRevelation`. */
export interface OptionsLogoRevelation {
  /** Autorise un logo encore « a-valider » (planche d'aperçu seulement). */
  readonly apercu?: boolean;
}

/** Géométrie du cube du logo : carré centré dans l'image. */
export interface GeometrieRevelation {
  /** Côté du carré, en pixels. */
  readonly cote: number;
  /** Coin haut-gauche, en pixels. */
  readonly x: number;
  /** Coin haut-gauche, en pixels. */
  readonly y: number;
}

const borner = (valeur: number, min: number, max: number): number => Math.min(max, Math.max(min, valeur));

/** Évite un `-0` (piège d'`Object.is` dans les tests) et arrondit au dix-millième. */
const arrondi = (valeur: number): number => {
  const propre = Math.abs(valeur) < 1e-9 ? 0 : valeur;
  return Math.round(propre * 1e4) / 1e4;
};

/** Lissage 3k² − 2k³ : démarrage et arrêt sans à-coup, sans dépassement. */
function lisser(k: number): number {
  const x = borner(k, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Face tournée vers la caméra pour un angle Y donné : un quart de tour par face, la face 0 quand l'angle
 * vaut 0 (modulo 360). Le résultat est toujours un entier de 0 à 3.
 *
 * La face est celle du quart le plus proche (arrondi), pas du quart supérieur : entre −90° et −135° c'est
 * la face 1, entre −180° et −225° c'est la face 2.
 */
export function faceVersCamera(rotateY: number): number {
  const quart = Math.round(-rotateY / CUBE_REVELATION.angleParQuart);
  return ((quart % CUBE_REVELATION.faces) + CUBE_REVELATION.faces) % CUBE_REVELATION.faces;
}

/**
 * État du cube à l'instant `t` (secondes). Avant `debut`, le cube est immobile sur sa face de départ (3) ;
 * pendant `CUBE_REVELATION.dureeSec`, il effectue `quartsDeTour` quarts de tour lissés ; après, il est
 * immobile, arrêté net sur la face logo (0). Entrées illisibles : état de départ sûr, jamais NaN.
 */
export function cubeAuTemps(t: number, debut: number): EtatCubeRevelation {
  const depart = Number.isFinite(debut) ? debut : 0;
  const instant = Number.isFinite(t) ? t : depart;
  const duree = CUBE_REVELATION.dureeSec;
  const local = borner(instant - depart, 0, duree);
  const avancement = duree > 0 ? local / duree : 1;
  const lisse = lisser(avancement);
  const rotateY = arrondi(CUBE_REVELATION.angleDepart + (CUBE_REVELATION.angleArrivee - CUBE_REVELATION.angleDepart) * lisse);
  return { rotateY, faceVisible: faceVersCamera(rotateY) };
}

/** Lettres visibles du nom : les caractères non blancs, dans l'ordre (un espace n'est pas une lettre). */
function lettresDuNom(nom: string): string[] {
  return Array.from(nom).filter((caractere) => !/\s/u.test(caractere));
}

/**
 * États des lettres du nom à l'image `image` (image absolue depuis le début du passage).
 *
 * Une lettre démarre toutes les `decalageImages` (2) images à partir de `debutImage` ; sa montée dure
 * `entreeSec` secondes (au moins 1 image, quelle que soit la cadence). Une lettre renvoie
 * `{ opacite: 0, decalageYPct: 100 }` avant son départ, puis monte jusqu'à `{ opacite: 1, decalageYPct: 0 }`.
 * Les blancs sont ignorés : le tableau suit les lettres visibles du nom. Entrées absurdes : jamais NaN.
 */
export function lettresAuTemps(nom: string, image: number, ips: number, debutImage: number): EtatLettreRevelation[] {
  if (typeof nom !== "string" || nom === "") return [];
  const lettres = lettresDuNom(nom);
  if (lettres.length === 0) return [];
  const cadence = Number.isFinite(ips) && ips > 0 ? ips : IPS_DEFAUT;
  const entreeImages = Math.max(1, Math.round(LETTRES_REVELATION.entreeSec * cadence));
  const depart = Number.isFinite(debutImage) ? debutImage : 0;
  const instant = Number.isFinite(image) ? image : depart;
  return lettres.map((_lettre, indice) => {
    const debutLettre = depart + indice * LETTRES_REVELATION.decalageImages;
    const local = instant - debutLettre;
    if (!(local > 0)) return { opacite: 0, decalageYPct: LETTRES_REVELATION.decalageDepartPct };
    const lisse = lisser(local / entreeImages);
    return {
      opacite: arrondi(lisse),
      decalageYPct: arrondi((1 - lisse) * LETTRES_REVELATION.decalageDepartPct),
    };
  });
}

/** Boîte de vue sûre d'un logo de marque (repli 0 0 24 24). */
function vueSure(vue: unknown): [number, number, number, number] {
  if (Array.isArray(vue) && vue.length === 4 && vue.every((valeur) => Number.isFinite(valeur))) {
    const [x, y, largeur, hauteur] = vue as [number, number, number, number];
    if (largeur > 0 && hauteur > 0) return [x, y, largeur, hauteur];
  }
  return [0, 0, 24, 24];
}

/**
 * Dessin du logo `id` pour la révélation.
 *
 * - identifiant inconnu (ou non textuel) → `{ repli: "texte", nom }` (le nom vaut l'identifiant) ;
 * - statut « a-valider » → refusé sauf `options.apercu === true`, avec repli sur `{ repli: "texte", nom }` ;
 * - statut « valide » (ou aperçu demandé) → le dessin complet, statut compris.
 *
 * Ne lève jamais, même sur un identifiant comme « constructor » ou « __proto__ ».
 */
export function logoPourRevelation(id: unknown, options?: OptionsLogoRevelation | null): ResolutionLogoRevelation {
  const identifiant = typeof id === "string" ? id : "";
  try {
    if (identifiant === "" || !Object.prototype.hasOwnProperty.call(LOGOS_MARQUES, identifiant)) {
      return { repli: "texte", nom: identifiant };
    }
    const brut: LogoMarque | undefined = LOGOS_MARQUES[identifiant];
    if (brut === undefined || typeof brut.nom !== "string" || brut.nom.trim() === "" || typeof brut.d !== "string" || brut.d.trim() === "") {
      return { repli: "texte", nom: identifiant };
    }
    const statut: StatutLogoRevelation = brut.statut === "valide" ? "valide" : "a-valider";
    const apercu = options !== null && typeof options === "object" && options.apercu === true;
    if (statut === "a-valider" && !apercu) return { repli: "texte", nom: brut.nom };
    return {
      id: identifiant,
      nom: brut.nom,
      couleur: typeof brut.couleur === "string" ? brut.couleur : "",
      vue: vueSure(brut.vue),
      d: brut.d,
      statut,
    };
  } catch {
    return { repli: "texte", nom: identifiant };
  }
}

/**
 * Carré du logo, centré dans l'image : son côté ne dépasse jamais `PART_LOGO_MAX` (40 %) de la petite
 * dimension, donc il tient à l'identique en 9:16 (1080 × 1920) et en 16:9 (1920 × 1080).
 * Une dimension illisible donne un carré nul (jamais NaN).
 */
export function geometrieRevelationLogo(largeur: number, hauteur: number): GeometrieRevelation {
  const l = Number.isFinite(largeur) && largeur > 0 ? largeur : 0;
  const h = Number.isFinite(hauteur) && hauteur > 0 ? hauteur : 0;
  if (l === 0 || h === 0) return { cote: 0, x: 0, y: 0 };
  const cote = Math.max(0, Math.floor(Math.min(l, h) * PART_LOGO_MAX));
  return {
    cote,
    x: Math.round((l - cote) / 2),
    y: Math.round((h - cote) / 2),
  };
}
