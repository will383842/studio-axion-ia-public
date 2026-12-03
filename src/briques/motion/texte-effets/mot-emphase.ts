/**
 * Fiche 11 du plan des effets V4 : GROS MOT ITALIQUE SOULIGNÉ + FLÈCHE (#2) et SURLIGNAGE D'UN GROUPE (#18).
 *
 * PUR : ni React, ni Remotion, ni réseau, ni horloge, ni hasard ; imports relatifs seulement (dossier lu par le rendu).
 * Aucun fichier existant ne l'importe : `MOT_EMPHASE_ACTIF` reste ÉTEINT (seul `true` l'allumerait).
 *
 * Unités : toute boîte est en % DE L'IMAGE (comme `plan-scenes/zones.ts`), jamais en px : le même état vaut donc pour
 * 1080 × 1920 (9:16) et 1920 × 1080 (16:9). Aucune couleur ici : l'appelant passe un TON (jamais une couleur en dur).
 *
 * `emphaseAuTemps` ne fige AUCUNE durée de tenue : l'appelant donne `debutMotImage` et `finMotImage` (la fin du mot).
 * Le mot paraît en 0,25 s, le soulignement se trace de 0,25 s à 0,5 s, la flèche de 0,4 s à 0,7 s ; l'ensemble tient
 * jusqu'à la fin du mot plus 0,4 s, puis disparaît.
 *
 * `surlingageGroupe` rend une bande PAR LIGNE, balayée dans l'ordre des mots : chaque mot se surligne en 0,25 s à
 * partir de SON début, et la bande avance jusqu'au mot le plus avancé (un mot plus loin ne recule jamais la bande).
 */
import { seChevauchent, ZONE_VISAGE, type Rectangle } from "../../plan-scenes/zones";

/** Interrupteur : ÉTEINT. Seul `true` allumerait (aucun fichier ne le fait encore). */
export const MOT_EMPHASE_ACTIF = false;

/** Valeurs figées de la fiche 11 : phases en secondes, gardes en % de l'image. */
export const MOT_EMPHASE = Object.freeze({
  /** Le mot paraît : opacité 0 → 1 et échelle `echelleDepart` → 1. */
  motSec: 0.25,
  /** Le soulignement se trace de 0,25 s à 0,5 s après le début du mot. */
  soulignementDebutSec: 0.25,
  soulignementFinSec: 0.5,
  /** La flèche se trace de 0,4 s à 0,7 s après le début du mot. */
  flecheDebutSec: 0.4,
  flecheFinSec: 0.7,
  /** Tenue APRÈS la fin du mot : l'emphase tient jusque-là, puis disparaît. */
  tenueSec: 0.4,
  /** Échelle du mot à l'instant 0 de son apparition (le mot grossit jusqu'à 1). */
  echelleDepart: 0.92,
  /** Un seul mot, 14 lettres au plus. */
  lettresMax: 14,
  /** Largeur du mot : 70 % de la largeur utile au plus. */
  partLargeurMax: 0.7,
  /** Un groupe surligné porte 2 mots ou plus. */
  motsGroupeMin: 2,
  /** Un mot se surligne en 0,25 s (même durée que l'apparition du mot mis en avant). */
  balayageMotSec: 0.25,
  /** Longueur de la flèche, en % de la largeur de l'image. */
  longueurFlechePct: 16,
  /** Épaisseur du soulignement, en unités de la toile de 1000 des petits objets. */
  epaisseurSoulignement: 6,
});

/** Largeur utile de l'image, en % : le cadre moins 5 % de marge de chaque côté (convention de `ZONES`). */
export const LARGEUR_UTILE_PCT = 90;
/** Largeur maximale d'un mot mis en avant, en % de l'image : 70 % de la largeur utile (63 %). */
export const LARGEUR_MOT_MAX_PCT = MOT_EMPHASE.partLargeurMax * LARGEUR_UTILE_PCT;

const borne = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
const arrondi = (v: number): number => Math.round(v * 1e4) / 1e4;
const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Un mot mis en avant : un SEUL mot, 14 lettres au plus, largeur ≤ 70 % de la largeur utile. */
export interface MotEmphase {
  /** Le mot, espaces de bord retirés. */
  texte: string;
  /** Nombre de lettres (caractères du mot). */
  lettres: number;
  /** Largeur du mot, en % de la largeur de l'image. */
  largeurPct: number;
}

/** `null` si le texte n'est pas un mot seul de 14 lettres au plus, ou s'il est plus large que 70 % de la largeur utile. */
export function motEmphase(texte: string, largeurPct: number): MotEmphase | null {
  if (typeof texte !== "string") return null;
  const mot = texte.trim();
  if (mot.length === 0 || /\s/.test(mot)) return null;
  const lettres = [...mot].length;
  if (lettres > MOT_EMPHASE.lettresMax) return null;
  if (!nombre(largeurPct) || largeurPct <= 0 || largeurPct > LARGEUR_MOT_MAX_PCT) return null;
  return { texte: mot, lettres, largeurPct: arrondi(largeurPct) };
}

/** Boîte d'un mot, en % de l'image (coin haut-gauche et taille), comme `zones.ts`. */
export interface BoiteMot {
  /** Texte exact du mot : un seul mot, 14 lettres au plus. */
  texte: string;
  /** Ligne du groupe (0 = première) ; un mot seul est sur la ligne 0. */
  ligne: number;
  xPct: number;
  yPct: number;
  largeurPct: number;
  hauteurPct: number;
}

/** Boîte en % validée, ou `null` (valeur illisible, taille nulle ou boîte hors du cadre). */
function boiteValide(b: BoiteMot): Rectangle | null {
  if (typeof b !== "object" || b === null) return null;
  const { xPct, yPct, largeurPct, hauteurPct } = b;
  if (![xPct, yPct, largeurPct, hauteurPct].every(nombre)) return null;
  if (largeurPct <= 0 || hauteurPct <= 0) return null;
  if (xPct < 0 || yPct < 0 || xPct + largeurPct > 100 || yPct + hauteurPct > 100) return null;
  return { x: xPct, y: yPct, largeur: largeurPct, hauteur: hauteurPct };
}

const centre = (r: Rectangle): { x: number; y: number } => ({ x: r.x + r.largeur / 2, y: r.y + r.hauteur / 2 });

/* ------------------------------------------------------------------ */
/* Effet #2 : le mot mis en avant (mot, soulignement, flèche)           */
/* ------------------------------------------------------------------ */

export interface EtatMotEmphase {
  /** Le mot : opacité 0 → 1 et échelle `echelleDepart` → 1 sur les 0,25 premières secondes. */
  mot: { opacite: number; echelle: number };
  /** Avancement du soulignement, 0..1 (0,25 s → 0,5 s). */
  soulignement: number;
  /** Avancement de la flèche, 0..1 (0,4 s → 0,7 s). */
  fleche: number;
}

export interface OptionsMotEmphase {
  /** Image absolue où le mot commence à être dit (début de l'emphase). */
  debutMotImage: number;
  /** Image absolue de la fin du mot : la tenue va jusque-là plus `tenueSec`. */
  finMotImage: number;
}

/** État de repos : rien n'est dessiné (avant le mot, après la tenue, ou entrée illisible). */
function repos(): EtatMotEmphase {
  return { mot: { opacite: 0, echelle: MOT_EMPHASE.echelleDepart }, soulignement: 0, fleche: 0 };
}

/** Avancement 0 → 1 d'une fenêtre [debutSec, finSec] comptée depuis le début du mot ; borné, jamais NaN. */
function fenetre(local: number, debutSec: number, finSec: number, cadence: number): number {
  const debut = Math.round(debutSec * cadence);
  const fin = Math.max(debut + 1, Math.round(finSec * cadence));
  return borne((local - debut) / (fin - debut), 0, 1);
}

/**
 * État de l'emphase à l'image `image` (pure, déterministe) : le mot paraît en 0,25 s, le soulignement se trace de
 * 0,25 s à 0,5 s, la flèche de 0,4 s à 0,7 s ; tout tient jusqu'à la fin du mot plus 0,4 s, puis l'état revient au
 * repos. Avant `debutMotImage`, `finMotImage` antérieure au début, ou entrée illisible : repos, jamais d'exception.
 */
export function emphaseAuTemps(image: number, ips: number, options: OptionsMotEmphase): EtatMotEmphase {
  const debut = options.debutMotImage;
  const fin = options.finMotImage;
  if (!nombre(image) || !nombre(debut) || !nombre(fin) || fin < debut) return repos();
  const local = image - debut;
  if (local < 0) return repos();
  const cadence = nombre(ips) && ips > 0 ? ips : 1;
  // Fin de la tenue : la fin du mot plus 0,4 s. À cette image-là, l'emphase a disparu.
  if (image >= fin + MOT_EMPHASE.tenueSec * cadence) return repos();
  const imagesMot = Math.max(1, Math.round(MOT_EMPHASE.motSec * cadence));
  const pMot = borne(local / imagesMot, 0, 1);
  return {
    mot: { opacite: arrondi(pMot), echelle: arrondi(MOT_EMPHASE.echelleDepart + (1 - MOT_EMPHASE.echelleDepart) * pMot) },
    soulignement: arrondi(fenetre(local, MOT_EMPHASE.soulignementDebutSec, MOT_EMPHASE.soulignementFinSec, cadence)),
    fleche: arrondi(fenetre(local, MOT_EMPHASE.flecheDebutSec, MOT_EMPHASE.flecheFinSec, cadence)),
  };
}

/** Le trait du soulignement : juste sous la boîte du mot, en % de l'image. */
export interface SoulignementEmphase {
  xPct: number;
  yPct: number;
  largeurPct: number;
}

/** Soulignement du mot (largeur exacte de sa boîte), ou `null` si la boîte est illisible. */
export function soulignementEmphase(boite: BoiteMot): SoulignementEmphase | null {
  const r = boiteValide(boite);
  if (!r) return null;
  return { xPct: arrondi(r.x), yPct: arrondi(r.y + r.hauteur), largeurPct: arrondi(r.largeur) };
}

/** Point en % de l'image. */
export interface PointPct {
  xPct: number;
  yPct: number;
}

/** Flèche de l'emphase : `de` est la queue (hors du visage), `vers` la pointe (sur le bord du mot). */
export interface FlecheEmphase {
  de: PointPct;
  vers: PointPct;
}

type Cote = "bas" | "haut" | "droite" | "gauche";

/** Ordre de repli : le bas d'abord (position sûre en face caméra), puis haut, droite, gauche. */
const COTES: readonly Cote[] = ["bas", "haut", "droite", "gauche"];

/** Sens d'ALLONGEMENT de chaque côté (de la pointe vers la queue) : sert à choisir le côté qui fuit le visage. */
const ALLONGEMENT: Record<Cote, PointPct> = {
  bas: { xPct: 0, yPct: 1 },
  haut: { xPct: 0, yPct: -1 },
  droite: { xPct: 1, yPct: 0 },
  gauche: { xPct: -1, yPct: 0 },
};

/** Candidat : la pointe sur le bord du mot, la queue à `longueur` de là, du côté demandé. */
function candidat(cote: Cote, r: Rectangle, longueur: number): FlecheEmphase {
  const c = centre(r);
  switch (cote) {
    case "bas":
      return { de: { xPct: c.x, yPct: r.y + r.hauteur + longueur }, vers: { xPct: c.x, yPct: r.y + r.hauteur } };
    case "haut":
      return { de: { xPct: c.x, yPct: r.y - longueur }, vers: { xPct: c.x, yPct: r.y } };
    case "droite":
      return { de: { xPct: r.x + r.largeur + longueur, yPct: c.y }, vers: { xPct: r.x + r.largeur, yPct: c.y } };
    case "gauche":
      return { de: { xPct: r.x - longueur, yPct: c.y }, vers: { xPct: r.x, yPct: c.y } };
  }
}

/** Rectangle englobant d'un segment (largeur ou hauteur nulle pour une flèche bien droite). */
function boiteDuSegment(f: FlecheEmphase): Rectangle {
  return {
    x: Math.min(f.de.xPct, f.vers.xPct),
    y: Math.min(f.de.yPct, f.vers.yPct),
    largeur: Math.abs(f.de.xPct - f.vers.xPct),
    hauteur: Math.abs(f.de.yPct - f.vers.yPct),
  };
}

const dansLeCadre = (f: FlecheEmphase): boolean =>
  [f.de, f.vers].every((p) => p.xPct >= 0 && p.xPct <= 100 && p.yPct >= 0 && p.yPct <= 100);

/**
 * Flèche du mot, TOUJOURS orientée hors du visage : la queue s'allonge du côté opposé à `ZONE_VISAGE` (recopiée par
 * import relatif), et ni la queue ni le trait ne traversent la zone du visage. `null` si le mot empiète sur le visage
 * ou si aucun côté ne tient dans le cadre.
 */
export function flecheHorsVisage(boite: BoiteMot, longueurPct: number = MOT_EMPHASE.longueurFlechePct): FlecheEmphase | null {
  const r = boiteValide(boite);
  if (!r) return null;
  // Le mot lui-même ne doit pas empiéter sur le visage : on ne dessine alors aucune flèche.
  if (seChevauchent(r, ZONE_VISAGE)) return null;
  const longueur = nombre(longueurPct) && longueurPct > 0 ? longueurPct : MOT_EMPHASE.longueurFlechePct;
  const fuite = { x: centre(r).x - centre(ZONE_VISAGE).x, y: centre(r).y - centre(ZONE_VISAGE).y };
  let meilleure: FlecheEmphase | null = null;
  let meilleurScore = Number.NEGATIVE_INFINITY;
  for (const cote of COTES) {
    const f = candidat(cote, r, longueur);
    if (!dansLeCadre(f)) continue;
    if (seChevauchent(boiteDuSegment(f), ZONE_VISAGE)) continue;
    const sens = ALLONGEMENT[cote];
    const score = sens.xPct * fuite.x + sens.yPct * fuite.y;
    if (score > meilleurScore) {
      meilleurScore = score;
      meilleure = f;
    }
  }
  return meilleure;
}

/* ------------------------------------------------------------------ */
/* Effet #18 : surlignage d'un groupe (une bande par ligne)             */
/* ------------------------------------------------------------------ */

export interface BandeSurlingage {
  /** Ligne de la bande (0 = première). */
  ligne: number;
  /** Bande en % de l'image : bord gauche, bord haut, largeur, hauteur (union des mots de la ligne). */
  xPct: number;
  yPct: number;
  largeurPct: number;
  hauteurPct: number;
  /** Rang du premier mot de la bande dans l'ordre des mots reçus. */
  premierMot: number;
  /** Rang du dernier mot de la bande. */
  dernierMot: number;
  /** Image absolue où la bande commence à se balayer (le début de SON premier mot). */
  debutImage: number;
  /** Avancement du balayage à l'image `image`, 0..1. */
  avancement: number;
  /** Vrai à partir du début du premier mot de la ligne. */
  apparue: boolean;
}

/**
 * Surlignage d'un groupe : une bande PAR LIGNE, balayée dans l'ordre des mots. Chaque mot se surligne en 0,25 s à
 * partir de SON début (`debutsMots[i]`) ; la bande avance jusqu'au mot le plus avancé de sa ligne et ne recule jamais.
 *
 * `null` : moins de 2 mots, débuts manquants, image illisible, boîte hors cadre, ou mot refusé par `motEmphase`
 * (plus d'un mot, plus de 14 lettres, plus large que 70 % de la largeur utile).
 */
export function surlingageGroupe(
  boitesMots: readonly BoiteMot[],
  image: number,
  ips: number,
  debutsMots: readonly number[],
): BandeSurlingage[] | null {
  const n = boitesMots.length;
  if (n < MOT_EMPHASE.motsGroupeMin) return null;
  if (debutsMots.length < n) return null;
  if (!nombre(image)) return null;
  const cadence = nombre(ips) && ips > 0 ? ips : 1;
  const imagesBalayage = Math.max(1, Math.round(MOT_EMPHASE.balayageMotSec * cadence));

  const lignes: number[] = [];
  for (let i = 0; i < n; i++) {
    const b = boitesMots[i];
    const r = boiteValide(b);
    if (!r) return null;
    if (!Number.isInteger(b.ligne) || b.ligne < 0) return null;
    if (motEmphase(b.texte, r.largeur) === null) return null;
    if (!nombre(debutsMots[i])) return null;
    if (!lignes.includes(b.ligne)) lignes.push(b.ligne);
  }
  lignes.sort((a, b) => a - b);

  return lignes.map((ligne) => {
    const indices: number[] = [];
    for (let i = 0; i < n; i++) if (boitesMots[i].ligne === ligne) indices.push(i);
    const premierMot = indices[0];
    const dernierMot = indices[indices.length - 1];
    let gauche = Number.POSITIVE_INFINITY;
    let droite = Number.NEGATIVE_INFINITY;
    let haut = Number.POSITIVE_INFINITY;
    let bas = Number.NEGATIVE_INFINITY;
    let front = Number.NEGATIVE_INFINITY;
    for (const i of indices) {
      const b = boitesMots[i];
      gauche = Math.min(gauche, b.xPct);
      droite = Math.max(droite, b.xPct + b.largeurPct);
      haut = Math.min(haut, b.yPct);
      bas = Math.max(bas, b.yPct + b.hauteurPct);
      // Un mot pas encore commencé ne pousse PAS la bande : la bande ne bouge qu'à partir de SON premier mot.
      if (image < debutsMots[i]) continue;
      const avance = borne((image - debutsMots[i]) / imagesBalayage, 0, 1);
      front = Math.max(front, b.xPct + b.largeurPct * avance);
    }
    const largeurPct = droite - gauche;
    front = Math.max(gauche, front);
    const debutImage = debutsMots[premierMot];
    return {
      ligne,
      xPct: arrondi(gauche),
      yPct: arrondi(haut),
      largeurPct: arrondi(largeurPct),
      hauteurPct: arrondi(bas - haut),
      premierMot,
      dernierMot,
      debutImage,
      avancement: arrondi(largeurPct > 0 ? borne((front - gauche) / largeurPct, 0, 1) : 0),
      apparue: image >= debutImage,
    };
  });
}
