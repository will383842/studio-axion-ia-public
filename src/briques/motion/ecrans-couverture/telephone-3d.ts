/**
 * FICHE 15 (effets V4) : TÉLÉPHONE 3D — inclinaison, bascule, suite et pile (#8, #9).
 *
 * PUR : ni React, ni Remotion, ni réseau, ni horloge, ni hasard. Imports RELATIFS seulement (ce dossier est lu par
 * le rendu image par image). Mêmes entrées, mêmes sorties : tout se calcule depuis le seul instant `t` (s).
 *
 * `telephoneAuTemps` rend l'état de CHAQUE téléphone (1 à 3) à l'instant `t` (s) pour un début `debut` (s) :
 * angles CSS (`rotateX`, `rotateY`, `rotateZ`, en degrés), échelle, translation en % de la taille du téléphone
 * (`txPct`, `tyPct`) et opacité. Aucun moteur 3D : le rendu n'utilise que `perspective` et les rotations CSS.
 *
 * - « incline »  : inclinaison douce (≤ 20° sur chaque axe), redressée à 0° à la fin.
 * - « bascule »  : bascule avant/arrière (≤ 35°), retour à 0° à la fin.
 * - « suite »    : les téléphones entrent l'un après l'autre ; le suivant chasse le précédent vers la gauche.
 * - « pile »     : téléphones empilés, décalés de 6 % du téléphone par rang.
 *
 * Interrupteur neuf : ÉTEINT. Aucun branchement tant que la fiche n'est pas validée.
 */
import { lineaire, progres } from "../courbes";
import { DUREES } from "../jetons";

/** Interrupteur neuf : ÉTEINT (seul `true` l'allumerait). */
export const TELEPHONE_3D_ACTIF = false;

/** Plafond de l'inclinaison, en degrés (fiche : ≤ 20°). */
export const INCLINAISON_MAX_DEG = 20;

/** Plafond de la bascule, en degrés (fiche : ≤ 35°). */
export const BASCULE_MAX_DEG = 35;

/** Décalage d'un téléphone à l'autre en mode « pile », en % de la taille du téléphone. */
export const PILE_DECALAGE_PCT = 6;

/** Nombre de téléphones accepté par la pièce. */
export const TELEPHONES_MIN = 1;
export const TELEPHONES_MAX = 3;

/** Durée de l'effet (s) : les angles sont exactement revenus à 0° au bout de cette durée. */
export const DUREE_TELEPHONE_3D_SEC = 1.2;

/** Écart d'entrée (s) entre deux téléphones en mode « suite » ou « pile ». */
export const ECART_TELEPHONES_SEC = 0.36;

/** Échelle au premier instant de l'entrée (douce, sans rebond). */
const ECHELLE_DEPART = 1 - 0.06;

export type ModeTelephone3D = "incline" | "bascule" | "suite" | "pile";
/** Alias court, pour les appelants qui n'ont qu'un mode de téléphone à nommer. */
export type ModeTelephone = ModeTelephone3D;

export interface OptionsTelephone3D {
  /** Mode de l'effet. */
  mode: ModeTelephone3D;
  /** Nombre de téléphones : 1 à 3 (entier). Hors bornes : `null`. */
  n: number;
  /** Instant de départ de l'effet, en secondes. */
  debut: number;
}

/** État d'un téléphone à un instant donné. */
export interface EtatTelephone3D {
  /** Rotation autour de l'axe horizontal, en degrés. */
  rotateX: number;
  /** Rotation autour de l'axe vertical, en degrés. */
  rotateY: number;
  /** Rotation dans le plan de l'image, en degrés. */
  rotateZ: number;
  /** Échelle du téléphone (0,94 au départ, 1 en place). */
  echelle: number;
  /** Translation horizontale, en % de la largeur du téléphone. */
  txPct: number;
  /** Translation verticale, en % de la hauteur du téléphone. */
  tyPct: number;
  /** Opacité, de 0 à 1. */
  opacite: number;
}

const borne = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Arrondi au millième, sans `-0` (comparaisons exactes lisibles). */
const arrondi = (v: number): number => {
  if (!Number.isFinite(v)) return 0;
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
};

/** Téléphone invisible, avant son départ (ou si l'effet n'a pas commencé). */
function cache(): EtatTelephone3D {
  return { rotateX: 0, rotateY: 0, rotateZ: 0, echelle: ECHELLE_DEPART, txPct: 0, tyPct: 0, opacite: 0 };
}

/** Signe réparti de −1 à +1 selon le rang (0 pour un téléphone seul). */
function sensDuRang(i: number, n: number): number {
  if (n <= 1) return 0;
  return (2 * i) / (n - 1) - 1;
}

/** État d'entrée commun : opacité et échelle montent, sans rebond. */
function entree(u: number): { echelle: number; opacite: number } {
  const e = progres(u, 0, DUREES.entree);
  return { echelle: ECHELLE_DEPART + (1 - ECHELLE_DEPART) * e, opacite: e };
}

/** Mode « incline » : inclinaison douce, redressée à 0° au bout de `DUREE_TELEPHONE_3D_SEC`. */
function etatIncline(i: number, n: number, u: number): EtatTelephone3D {
  const reste = 1 - lineaire(u, 0, DUREE_TELEPHONE_3D_SEC);
  const sens = sensDuRang(i, n);
  const { echelle, opacite } = entree(u);
  return {
    rotateX: arrondi(borne(INCLINAISON_MAX_DEG * reste, -INCLINAISON_MAX_DEG, INCLINAISON_MAX_DEG)),
    rotateY: arrondi(borne(INCLINAISON_MAX_DEG * 0.6 * reste * sens, -INCLINAISON_MAX_DEG, INCLINAISON_MAX_DEG)),
    rotateZ: arrondi(borne(3 * reste * sens, -INCLINAISON_MAX_DEG, INCLINAISON_MAX_DEG)),
    echelle: arrondi(echelle),
    txPct: 0,
    tyPct: 0,
    opacite: arrondi(opacite),
  };
}

/** Mode « bascule » : 0° → 35° → 0° (sinus sur la durée), retour exact à 0° à la fin. */
function etatBascule(i: number, n: number, u: number): EtatTelephone3D {
  const k = lineaire(u, 0, DUREE_TELEPHONE_3D_SEC);
  const bosse = Math.sin(Math.PI * k);
  const sens = i % 2 === 0 ? 1 : -1;
  const { echelle, opacite } = entree(u);
  return {
    rotateX: arrondi(borne(BASCULE_MAX_DEG * bosse * sens, -BASCULE_MAX_DEG, BASCULE_MAX_DEG)),
    rotateY: arrondi(borne(INCLINAISON_MAX_DEG * 0.4 * bosse * -sens, -BASCULE_MAX_DEG, BASCULE_MAX_DEG)),
    rotateZ: 0,
    echelle: arrondi(echelle),
    txPct: 0,
    tyPct: 0,
    opacite: arrondi(opacite),
  };
}

/**
 * Mode « suite » : chaque téléphone entre depuis la droite (txPct = +100 %) à son tour ; quand le suivant
 * commence, il chasse le précédent vers la gauche (txPct → −100 %) en le faisant disparaître.
 */
function etatSuite(i: number, n: number, u: number): EtatTelephone3D {
  const e = progres(u - i * ECART_TELEPHONES_SEC, 0, DUREES.entree);
  const pousse = i < n - 1 ? progres(u, (i + 1) * ECART_TELEPHONES_SEC, DUREES.entree) : 0;
  const sens = i % 2 === 0 ? 1 : -1;
  return {
    rotateX: 0,
    rotateY: arrondi(borne(INCLINAISON_MAX_DEG * (1 - e) * sens, -INCLINAISON_MAX_DEG, INCLINAISON_MAX_DEG)),
    rotateZ: arrondi(borne(4 * (1 - e) * sens, -INCLINAISON_MAX_DEG, INCLINAISON_MAX_DEG)),
    echelle: arrondi(ECHELLE_DEPART + (1 - ECHELLE_DEPART) * e),
    txPct: arrondi(borne((1 - e) * 100 - pousse * 100, -100, 100)),
    tyPct: 0,
    opacite: arrondi(borne(e * (1 - pousse), 0, 1)),
  };
}

/**
 * Mode « pile » : téléphones empilés, chacun décalé de `PILE_DECALAGE_PCT` (6 %) par rang, sur les deux axes.
 * Ils apparaissent l'un après l'autre et restent tous en place ; les angles reviennent à 0° à la fin.
 */
function etatPile(i: number, n: number, u: number): EtatTelephone3D {
  const e = progres(u - i * ECART_TELEPHONES_SEC, 0, DUREES.entree);
  const decalage = i * PILE_DECALAGE_PCT;
  const sens = sensDuRang(i, n);
  return {
    rotateX: 0,
    rotateY: 0,
    rotateZ: arrondi(borne(2 * (1 - e) * sens, -INCLINAISON_MAX_DEG, INCLINAISON_MAX_DEG)),
    echelle: arrondi(ECHELLE_DEPART + (1 - ECHELLE_DEPART) * e),
    txPct: decalage,
    tyPct: decalage,
    opacite: arrondi(e),
  };
}

/**
 * État de chaque téléphone à l'instant `t` (s), pour l'effet commençant à `debut` (s).
 *
 * `null` si `n` n'est pas un entier de 1 à 3, ou si `mode` n'est pas un des quatre modes de la fiche.
 * Les instants non finis sont neutralisés (0) : la sortie reste toujours finie et dessinable.
 * Avant `debut`, tous les téléphones sont invisibles et droits. À `debut + DUREE_TELEPHONE_3D_SEC`, tous les
 * angles valent exactement 0°.
 */
export function telephoneAuTemps(t: number, options: OptionsTelephone3D): EtatTelephone3D[] | null {
  if (options === null || typeof options !== "object") return null;
  const { mode, n, debut } = options;
  if (mode !== "incline" && mode !== "bascule" && mode !== "suite" && mode !== "pile") return null;
  if (!Number.isInteger(n) || n < TELEPHONES_MIN || n > TELEPHONES_MAX) return null;

  const temps = Number.isFinite(t) ? t : 0;
  const depart = Number.isFinite(debut) ? debut : 0;
  const u = temps - depart;
  if (u < 0) return Array.from({ length: n }, () => cache());

  const etats: EtatTelephone3D[] = [];
  for (let i = 0; i < n; i++) {
    const etat =
      mode === "incline"
        ? etatIncline(i, n, u)
        : mode === "bascule"
          ? etatBascule(i, n, u)
          : mode === "suite"
            ? etatSuite(i, n, u)
            : etatPile(i, n, u);
    etats.push(etat);
  }
  return etats;
}
