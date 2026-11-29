/**
 * Fiche 10 du plan des effets V4 : PASTILLE QUI MONTE DU BAS + PILE EN ESCALIER (#1, #6).
 *
 * PUR : ni React, ni Remotion, ni réseau, ni horloge, ni hasard ; imports relatifs seulement (dossier lu par le rendu).
 * Aucun fichier existant ne l'importe : `PASTILLES_MOT_ACTIF` reste éteint (seul `true` l'allumerait).
 *
 * `pastilleAuTemps` ne fige AUCUNE durée de tenue : l'appelant donne `debutImage` et `dureeImages` (la fin comprise).
 * `pileAuTemps` réutilise `geometrieEscalier` (src/briques/sous-titres/escalier.ts) et fait apparaître chaque marche
 * au début de SON mot ; une pastille porte 1 à 4 mots, sinon `null`.
 *
 * `decalageYPct` est un pourcentage de la hauteur de la pastille elle-même : 100 = une hauteur de pastille plus bas
 * que sa place finale. Le dépassement de la montée (position et échelle) ne dépasse jamais 6 %.
 */
import { geometrieEscalier, type ZoneSureEscalier } from "../../sous-titres/escalier";

/** La zone sûre de l'escalier est réexportée : les compositions n'importent pas `escalier` en direct. */
export type { ZoneSureEscalier };

/** Interrupteur : ÉTEINT. Seul `true` allumerait (aucun fichier ne le fait encore). */
export const PASTILLES_MOT_ACTIF = false;

/** Valeurs de la pastille montante (0,3 s de montée, sortie de 6 images, dépassement ≤ 6 %). */
export const PASTILLE_MONTANTE = Object.freeze({
  /** Durée de la montée, en secondes. */
  entreeSec: 0.3,
  /** Dépassement maximal de la montée (6 % de la hauteur de la pastille). */
  depassementMax: 0.06,
  /** Durée de la sortie en fondu, en images (fixe, quelle que soit la cadence). */
  sortieImages: 6,
  /** Départ de la montée : une hauteur de pastille sous sa place finale. */
  departPct: 100,
  /** Échelle au départ de la montée. */
  departEchelle: 0.94,
  /** Une pastille porte de 1 à 4 mots. */
  motsMin: 1,
  motsMax: 4,
});

export interface EtatPastilleMontante {
  /** Position verticale relative à la place finale, en % de la hauteur de la pastille (positif = plus bas). */
  decalageYPct: number;
  /** Échelle de la pastille à cet instant. */
  echelle: number;
  /** Opacité de la pastille à cet instant, de 0 à 1. */
  opacite: number;
}

export interface OptionsPastilleMontante {
  /** Image absolue où la pastille commence à monter. */
  debutImage: number;
  /** Durée totale de la pastille, en images (la fin comprise) : fournie par l'appelant, jamais figée ici. */
  dureeImages: number;
}

const borne = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
const arrondi = (v: number): number => Math.round(v * 1e4) / 1e4;

/**
 * Courbe de montée : départ à 0, arrivée à 1, dépassement plafonné à `depassementMax`. La valeur peut dépasser 1
 * (jusqu'à 1,06), ce qui donne l'élan de la pastille ; elle revient exactement à 1 à la fin de la montée.
 */
function courbeMontee(p: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = p - 1;
  const brute = 1 + c3 * x * x * x + c1 * x * x;
  return brute <= 1 ? brute : Math.min(1 + PASTILLE_MONTANTE.depassementMax, brute);
}

function etatCache(departPct: number, departEchelle: number): EtatPastilleMontante {
  return { decalageYPct: departPct, echelle: departEchelle, opacite: 0 };
}

/**
 * État d'une pastille à l'image `image` (pure, déterministe). Avant `debutImage` : cachée, une hauteur plus bas.
 * Pendant 0,3 s : montée du bas avec un dépassement ≤ 6 %. Ensuite : en place. Sur les 6 dernières images de
 * `dureeImages` : fondu de sortie. Après la fin : cachée.
 */
export function pastilleAuTemps(image: number, ips: number, options: OptionsPastilleMontante): EtatPastilleMontante {
  const local = image - options.debutImage;
  if (!Number.isFinite(local) || local < 0) return etatCache(PASTILLE_MONTANTE.departPct, PASTILLE_MONTANTE.departEchelle);
  // Durée nulle, négative ou illisible : la pastille ne se montre jamais.
  if (!(options.dureeImages > 0)) return etatCache(0, 1);

  const cadence = Number.isFinite(ips) && ips > 0 ? ips : 1;
  const entree = Math.max(1, Math.round(PASTILLE_MONTANTE.entreeSec * cadence));
  const q = courbeMontee(borne(local / entree, 0, 1));

  const total = Number.isFinite(options.dureeImages) ? Math.max(1, Math.round(options.dureeImages)) : Infinity;
  const sortie = total === Infinity ? 0 : Math.min(PASTILLE_MONTANTE.sortieImages, total);
  const s = sortie > 0 ? borne((local - (total - sortie)) / sortie, 0, 1) : 0;

  const echelle = q <= 1 ? PASTILLE_MONTANTE.departEchelle + (1 - PASTILLE_MONTANTE.departEchelle) * q : 1 + (q - 1);
  return {
    decalageYPct: arrondi((1 - q) * PASTILLE_MONTANTE.departPct),
    echelle: arrondi(borne(echelle, PASTILLE_MONTANTE.departEchelle, 1 + PASTILLE_MONTANTE.depassementMax)),
    opacite: arrondi(borne(q, 0, 1) * (1 - s)),
  };
}

/** Mots d'une pastille (espaces quelconques, vides ignorés). */
export function motsDeLaLigne(texte: string): string[] {
  return texte.split(/\s+/).filter(Boolean);
}

/** Vrai si la pastille porte de 1 à 4 mots (règle de la fiche) ; 0 ou 5 mots et plus : faux. */
export function lignePastilleValide(texte: string): boolean {
  const n = motsDeLaLigne(texte).length;
  return n >= PASTILLE_MONTANTE.motsMin && n <= PASTILLE_MONTANTE.motsMax;
}

/** Une marche de la pile : la géométrie de `geometrieEscalier` enrichie de l'animation de `pastilleAuTemps`. */
export interface LignePilePastille extends EtatPastilleMontante {
  /** Texte exact de la pastille. */
  texte: string;
  /** Coin haut-gauche de la pastille, en px de l'image. */
  xPx: number;
  yPx: number;
  /** Taille de la pastille, en px (mesure réelle du texte, sans marge décorative). */
  largeurPx: number;
  hauteurPx: number;
  /** Taille de la lettre, en px. */
  taillePx: number;
  /** Échelle de la marche dans l'escalier (1 pour la première, `ESCALIER.tailleMax` pour la dernière). */
  echelleEscalier: number;
  /** Image absolue où cette marche apparaît (début de SON mot). */
  debutImage: number;
  /** Fin de la tenue fournie par l'appelant, ou `null` (les marches restent en place). */
  finImage: number | null;
  /** Vrai à partir du début de SON mot. */
  apparue: boolean;
}

export interface PilePastillesTemps {
  lignes: LignePilePastille[];
  /** Dernière marche déjà apparue (-1 avant la première). */
  ligneActive: number;
}

/**
 * Pile en escalier à l'image `image` : `geometrieEscalier` place les 2 à 6 lignes, puis chaque marche monte au début
 * de SON mot (`debutsMotsImages[i]`). La fin de tenue vient de l'appelant : `finImage` (facultatif) ou une valeur de
 * plus dans `debutsMotsImages` (`debutsMotsImages[lignes.length]`). Sans fin fournie, les marches restent en place.
 *
 * `null` : moins de 2 ou plus de 6 lignes, ligne vide, pastille hors de 1 à 4 mots, débuts manquants, ou géométrie
 * qui ne tient pas dans la zone sûre. `zone.largeurPx` est la largeur de référence de l'escalier (seule largeur reçue).
 */
export function pileAuTemps(
  lignes: readonly string[],
  debutsMotsImages: readonly number[],
  image: number,
  ips: number,
  zone: ZoneSureEscalier,
  taillePx: number,
  finImage?: number,
): PilePastillesTemps | null {
  const n = lignes.length;
  if (n < 2 || n > 6) return null;
  if (!lignes.every(lignePastilleValide)) return null;
  if (!(taillePx > 0)) return null;
  if (debutsMotsImages.length < n) return null;
  const debuts = debutsMotsImages.slice(0, n);
  if (!debuts.every((d) => Number.isFinite(d))) return null;

  const finFournie = finImage ?? (debutsMotsImages.length > n ? debutsMotsImages[n] : undefined);
  if (finFournie !== undefined && !Number.isFinite(finFournie)) return null;
  const fin = finFournie ?? null;

  const geo = geometrieEscalier(lignes, zone.largeurPx, zone.hauteurPx, zone, taillePx);
  if (!geo) return null;

  let ligneActive = -1;
  const sortie = geo.lignes.map((l, i) => {
    const debut = debuts[i];
    if (image >= debut) ligneActive = i;
    const dureeImages = fin === null ? Number.POSITIVE_INFINITY : Math.max(0, fin - debut);
    const etat = pastilleAuTemps(image, ips, { debutImage: debut, dureeImages });
    return {
      texte: l.texte,
      xPx: l.xPx,
      yPx: l.yPx,
      largeurPx: l.largeurPx,
      hauteurPx: l.hauteurPx,
      taillePx: l.taillePx,
      echelleEscalier: l.echelle,
      debutImage: debut,
      finImage: fin,
      apparue: image >= debut,
      ...etat,
    };
  });
  return { lignes: sortie, ligneActive };
}
