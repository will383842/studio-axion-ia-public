/**
 * FICHE 12 (effets V4) : PLEIN CADRE AUX COULEURS DE LA CHARTE, ICÔNE ANIMÉE ET MOTS EN PASTILLES (#3).
 *
 * PUR : ni React, ni Remotion, ni réseau, ni horloge, ni hasard ; imports RELATIFS seulement (dossier lu par le
 * rendu). Aucun fichier existant ne l'importe : `PLEIN_ECRAN_ICONE_ACTIF` reste ÉTEINT (seul `true` l'allumerait).
 *
 * `geometriePleinEcran` place une icône (au plus 30 % de la petite dimension) et 1 à 3 pastilles DANS la zone sûre
 * (marges de 6 %) : colonne en 9:16, ligne en 16:9.
 * `pleinEcranAuTemps` calcule l'état image par image : l'icône entre en 9 images (8 à 10), chaque pastille apparaît
 * au début de SON mot, et tout sort en 6 images (flou de mouvement maison réutilisé de la fiche 08). L'appel nominal
 * à TROIS arguments suffit : sans fin fournie, la sortie se déduit des débuts, une fois le dernier mot entré.
 *
 * Couleurs : fond noir ou terracotta, texte ivoire ; jamais de terracotta sur noir.
 */
import { PALETTE } from "../../charte/axion-2026";
import { echosDeMouvement, type EchoMouvement } from "../camera-couverture/flou-mouvement";
import { progres } from "../courbes";

/** Interrupteur neuf : ÉTEINT. Aucun branchement tant que la fiche n'est pas validée. */
export const PLEIN_ECRAN_ICONE_ACTIF = false;

/**
 * Fond par défaut du plein cadre : le noir de la charte.
 * « bleu = décision de Williams, la charte l'interdit »
 */
export const FOND_PLEIN_ECRAN = "noir";

/** Les deux seuls fonds admis : le noir de la charte ou son terracotta (le bleu est interdit). */
export type FondPleinEcran = "noir" | "terracotta";
export const FONDS_PLEIN_ECRAN: readonly FondPleinEcran[] = ["noir", "terracotta"];

/** Marge de sécurité de la zone sûre (part de la largeur et de la hauteur). */
export const MARGE_PLEIN_ECRAN = 0.06;

/** Part maximale de la petite dimension occupée par le côté de l'icône. */
export const PART_ICONE_MAX = 0.3;

/** Une à trois pastilles (une par mot) : au-delà, le plein cadre est refusé. */
export const MOTS_PLEIN_ECRAN_MIN = 1;
export const MOTS_PLEIN_ECRAN_MAX = 3;

/** Entrée de l'icône : 9 images, dans la fourchette imposée de 8 à 10 images (quelle que soit la cadence). */
export const ENTREE_IMAGES = 9;
export const ENTREE_IMAGES_MIN = 8;
export const ENTREE_IMAGES_MAX = 10;

/** Sortie de tout le plein cadre, en images. */
export const SORTIE_IMAGES = 6;

/** Amplitudes de l'entrée et de la sortie (en % de la hauteur propre de l'élément). */
export const DEPLACEMENT_ENTREE_PCT = 16;
export const DEPLACEMENT_SORTIE_PCT = 10;
/** Échelles de départ de l'entrée et d'arrivée de la sortie (aucun rebond : la charte 2026 l'interdit). */
export const ECHELLE_ENTREE = 0.92;
export const ECHELLE_SORTIE = 0.94;

/** Nombre d'échos du flou de sortie (l'image courante comprise). */
const ECHOS_SORTIE = 4;
/** Déplacement de référence de la sortie, en px, avant plafonnement par `echosDeMouvement` (12 px). */
const DEPLACEMENT_SORTIE_PX = 18;

const FPS_REPLI = 25;

const fini = (v: number): boolean => Number.isFinite(v);
const borner = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/**
 * Facteur homothétique qui ramène un bloc de hauteur `total` dans `hauteurZone` (1 s'il tient déjà, ou si les
 * valeurs sont illisibles). Exporté pour être testé directement : avec les constantes et la marge de 6 % de la
 * fiche, la zone sûre (88 % de la hauteur) est toujours plus haute que le bloc (au plus 68,6 % de la petite
 * dimension), donc aucune toile réelle ne déclenche la réduction ; elle reste une garde si les proportions changent.
 */
export function facteurZone(total: number, hauteurZone: number): number {
  if (!fini(total) || !fini(hauteurZone) || total <= 0 || hauteurZone <= 0) return 1;
  return total > hauteurZone ? hauteurZone / total : 1;
}

/* ------------------------------------------------------------------ */
/* Couleurs                                                             */
/* ------------------------------------------------------------------ */

export interface CouleursPleinEcran {
  /** Aplat de fond : noir ou terracotta. */
  fond: string;
  /** Texte des pastilles : toujours ivoire. */
  texte: string;
  /** Accent permis sur ce fond (orange sur noir, ivoire sur terracotta) : jamais terracotta sur noir. */
  accent: string;
  /** Aplat des pastilles : noir (le noir se détache du terracotta ; sur noir, le filet le détache). */
  pastille: string;
  /** Filet de la pastille sur le noir ; `"transparent"` sur terracotta. */
  filet: string;
}

/**
 * Couleurs d'un plein cadre pour un fond admis. Le texte reste ivoire dans les deux cas ; le terracotta n'est
 * jamais une couleur de texte sur le noir (règle de la charte).
 */
export function couleursPleinEcran(fond: FondPleinEcran = FOND_PLEIN_ECRAN): CouleursPleinEcran {
  const noir = fond !== "terracotta";
  return {
    fond: noir ? PALETTE.noir : PALETTE.terracotta,
    texte: PALETTE.ivoire,
    accent: noir ? PALETTE.orange : PALETTE.ivoire,
    pastille: PALETTE.noir,
    filet: noir ? PALETTE.grisSurNoir : "transparent",
  };
}

/* ------------------------------------------------------------------ */
/* Géométrie                                                           */
/* ------------------------------------------------------------------ */

export type RectPleinEcran = { x: number; y: number; largeur: number; hauteur: number };

export interface PastillePlacee extends RectPleinEcran {
  /** Rang du mot, de 0 à 2 : l'ordre des pastilles est l'ordre des mots. */
  index: number;
  /** Rayon de la capsule (demi-hauteur : pilule entièrement arrondie). */
  rayon: number;
}

export interface GeometriePleinEcran {
  ratio: "9:16" | "16:9";
  /** Zone sûre : tous les éléments y tiennent (marges de 6 %). */
  zone: RectPleinEcran;
  /** Icône carrée, centrée ; `cote` ≤ 30 % de la petite dimension. */
  icone: RectPleinEcran & { cote: number };
  /** 1 à 3 pastilles : colonne en 9:16, ligne en 16:9. */
  pastilles: PastillePlacee[];
}

/**
 * Géométrie du plein cadre pour `mots` pastilles (1 à 3). `null` si la toile est illisible (dimensions non finies
 * ou nulles) ou si le nombre de mots sort de 1 à 3 : quatre mots ne tiennent jamais.
 *
 * L'icône occupe 30 % de la petite dimension, puis l'ensemble (icône + pastilles) est réduit si la zone sûre
 * l'exige. Chaque pastille est une pilule de hauteur fixe ; sa largeur est déduite de la place disponible.
 */
export function geometriePleinEcran(p: { largeur: number; hauteur: number; mots: number }): GeometriePleinEcran | null {
  if (!p || !fini(p.largeur) || !fini(p.hauteur) || p.largeur <= 0 || p.hauteur <= 0) return null;
  const n = p.mots;
  if (!Number.isInteger(n) || n < MOTS_PLEIN_ECRAN_MIN || n > MOTS_PLEIN_ECRAN_MAX) return null;

  const L = p.largeur;
  const H = p.hauteur;
  const petite = Math.min(L, H);
  // À l'égalité, la colonne reste lisible : 9:16 tant que la hauteur n'est pas plus petite que la largeur.
  const portrait = H >= L;
  const ratio: GeometriePleinEcran["ratio"] = portrait ? "9:16" : "16:9";

  const zone: RectPleinEcran = {
    x: MARGE_PLEIN_ECRAN * L,
    y: MARGE_PLEIN_ECRAN * H,
    largeur: (1 - 2 * MARGE_PLEIN_ECRAN) * L,
    hauteur: (1 - 2 * MARGE_PLEIN_ECRAN) * H,
  };

  const cote = PART_ICONE_MAX * petite;
  const espace = 0.045 * petite;
  const hauteurPastille = 0.095 * petite;
  const ecartPastille = 0.028 * petite;

  let largeurPastille: number;
  let total: number;
  if (portrait) {
    largeurPastille = Math.min(0.78 * L, zone.largeur);
    total = cote + espace + n * hauteurPastille + (n - 1) * ecartPastille;
  } else {
    largeurPastille = Math.min(0.3 * L, (zone.largeur - (n - 1) * ecartPastille) / n);
    total = cote + espace + hauteurPastille;
  }

  // Réduction homothétique si la colonne (9:16) ou le bloc (16:9) dépasse la zone sûre : l'icône reste ≤ 30 %.
  const facteur = facteurZone(total, zone.hauteur);
  const coteF = cote * facteur;
  const hauteurPastilleF = hauteurPastille * facteur;
  const largeurPastilleF = Math.max(0, largeurPastille * facteur);
  const espaceF = espace * facteur;
  const ecartF = ecartPastille * facteur;
  const totalF = total * facteur;
  const departY = zone.y + (zone.hauteur - totalF) / 2;

  const icone = { x: (L - coteF) / 2, y: departY, largeur: coteF, hauteur: coteF, cote: coteF };
  const rayon = hauteurPastilleF / 2;

  let pastilles: PastillePlacee[];
  if (portrait) {
    const x = (L - largeurPastilleF) / 2;
    const premierY = departY + coteF + espaceF;
    pastilles = Array.from({ length: n }, (_, i) => ({
      index: i,
      x,
      y: premierY + i * (hauteurPastilleF + ecartF),
      largeur: largeurPastilleF,
      hauteur: hauteurPastilleF,
      rayon,
    }));
  } else {
    const totalLargeur = n * largeurPastilleF + (n - 1) * ecartF;
    const premierX = (L - totalLargeur) / 2;
    const y = departY + coteF + espaceF;
    pastilles = Array.from({ length: n }, (_, i) => ({
      index: i,
      x: premierX + i * (largeurPastilleF + ecartF),
      y,
      largeur: largeurPastilleF,
      hauteur: hauteurPastilleF,
      rayon,
    }));
  }

  return { ratio, zone, icone, pastilles };
}

/* ------------------------------------------------------------------ */
/* Animation image par image                                           */
/* ------------------------------------------------------------------ */

export interface EtatIconePleinEcran {
  /** Opacité de 0 à 1 (entrée puis sortie). */
  opacite: number;
  /** Échelle, de `ECHELLE_ENTREE` à 1 puis vers `ECHELLE_SORTIE`. */
  echelle: number;
  /** Déplacement vertical en % de la hauteur de l'icône (positif = plus bas). */
  decalageYPct: number;
  /** Échos du flou de sortie : une seule copie nette hors sortie. */
  echos: EchoMouvement[];
}

export interface EtatPastillePleinEcran extends EtatIconePleinEcran {
  /** Rang du mot, de 0 à 2. */
  index: number;
  /** Image absolue du début de SON mot. */
  debutImage: number;
  /** Vrai à partir de l'image de début de SON mot. */
  apparue: boolean;
}

export interface EtatPleinEcranIcone {
  icone: EtatIconePleinEcran;
  /** Une pastille par mot, dans l'ordre des mots. */
  pastilles: EtatPastillePleinEcran[];
  /** Progression de la sortie : 0 hors sortie, 1 à `finImage`. */
  sortie: number;
  /** Vrai à partir de `finImage` : plus rien n'est dessiné. */
  termine: boolean;
  /** Nombre de mots déjà commencés (dans l'ordre des mots). */
  motsVisibles: number;
}

/** Position (px, px, degrés) de la sortie : translation verticale régulière, sans rotation. */
function positionSortie(cadence: number): (tS: number) => { x: number; y: number; rot: number } {
  return (tS: number) => ({ x: 0, y: DEPLACEMENT_SORTIE_PX * cadence * tS, rot: 0 });
}

/** Échos du flou de mouvement pendant la sortie ; une seule copie nette hors sortie. */
function echosDeSortie(image: number, cadence: number, sortie: number): EchoMouvement[] {
  if (sortie <= 0 || sortie >= 1) return [{ dx: 0, dy: 0, drot: 0, opacite: 1 }];
  return echosDeMouvement(positionSortie(cadence), image / cadence, cadence, { echos: ECHOS_SORTIE });
}

/**
 * État du plein cadre à l'image `image` (pure, déterministe).
 *
 * `debutsMotsImages` porte 1 à 3 images de début, dans l'ordre des mots. Un tableau vide, PLUS DE TROIS valeurs
 * (quatre mots ne tiennent jamais), des débuts illisibles ou non croissants sont refusés (`null`).
 *
 * `finImage` (facultatif) est la fin de tenue : la sortie occupe ses `SORTIE_IMAGES` dernières images et tout est
 * caché à partir de `finImage`. Elle doit être STRICTEMENT postérieure au dernier début de mot, sinon le dernier
 * mot ne serait jamais visible (`null`). Sans `finImage`, la fin se déduit des seuls débuts : le dernier mot finit
 * d'entrer (`ENTREE_IMAGES`), puis tout sort en `SORTIE_IMAGES` images — l'appel à trois arguments a donc bien une
 * entrée et une sortie, sans durée de tenue arbitraire.
 */
export function pleinEcranAuTemps(
  image: number,
  ips: number,
  debutsMotsImages: readonly number[],
  finImage?: number,
): EtatPleinEcranIcone | null {
  if (!Array.isArray(debutsMotsImages)) return null;
  const nbMots = debutsMotsImages.length;
  if (nbMots < MOTS_PLEIN_ECRAN_MIN || nbMots > MOTS_PLEIN_ECRAN_MAX) return null;
  if (!debutsMotsImages.every((d) => fini(d))) return null;
  for (let i = 1; i < nbMots; i++) if (debutsMotsImages[i] < debutsMotsImages[i - 1]) return null;

  const debuts = debutsMotsImages;
  const dernierDebut = debuts[nbMots - 1];
  // Sans fin explicite : le dernier mot achève son entrée, puis le plein cadre sort en SORTIE_IMAGES images.
  const fin = finImage !== undefined ? finImage : dernierDebut + ENTREE_IMAGES + SORTIE_IMAGES;
  if (!fini(fin) || fin <= dernierDebut) return null;

  const im = fini(image) ? Math.max(0, image) : 0;
  const cadence = fini(ips) && ips > 0 ? ips : FPS_REPLI;

  const debutSortie = fin - SORTIE_IMAGES;
  const sortie = borner((im - debutSortie) / SORTIE_IMAGES, 0, 1);
  const termine = im >= fin;
  const echos = echosDeSortie(im, cadence, sortie);
  const opaciteGlobale = termine ? 0 : 1 - sortie;

  const eIcone = progres(im, 0, ENTREE_IMAGES);
  const icone: EtatIconePleinEcran = {
    opacite: eIcone * opaciteGlobale,
    echelle: (ECHELLE_ENTREE + (1 - ECHELLE_ENTREE) * eIcone) * (1 - (1 - ECHELLE_SORTIE) * sortie),
    decalageYPct: (1 - eIcone) * DEPLACEMENT_ENTREE_PCT + sortie * DEPLACEMENT_SORTIE_PCT,
    echos,
  };

  const pastilles: EtatPastillePleinEcran[] = debuts.map((debut, index) => {
    const entree = progres(im, debut, ENTREE_IMAGES);
    const opacite = entree * opaciteGlobale;
    return {
      index,
      debutImage: debut,
      apparue: im >= debut,
      opacite,
      echelle: (ECHELLE_ENTREE + (1 - ECHELLE_ENTREE) * entree) * (1 - (1 - ECHELLE_SORTIE) * sortie),
      decalageYPct: (1 - entree) * DEPLACEMENT_ENTREE_PCT + sortie * DEPLACEMENT_SORTIE_PCT,
      echos,
    };
  });

  return {
    icone,
    pastilles,
    sortie,
    termine,
    motsVisibles: debuts.filter((d) => im >= d).length,
  };
}
