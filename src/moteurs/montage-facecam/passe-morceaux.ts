/**
 * PASSE IMAGE PAR MORCEAUX (fiche C-08b). PUR : quels passages de la prise retoucher, et où retrouver un instant dans les
 * fichiers rendus. Pas encore branché à la chaîne : réglage `facecam.passeParMorceaux` éteint.
 *
 * Un CALCUL rend un fichier, ses passages bout à bout : `departSec` dit où chacun commence dans ce fichier.
 */
import type { Intervalle } from "./monteur/temps";

export const MARGE_SEC = 0.5;
export const TROU_MIN_SEC = 2;
/** Gain sous lequel la passe entière reste préférable. */
export const GAIN_MIN = 0.15;

/** Secondes ENTIÈRES de la prise (seule la fin de la prise peut tomber entre deux secondes). */
export interface PassageImage {
  debutSec: number;
  finSec: number;
}
export interface MorceauImage extends PassageImage {
  fichierCle: string;
  /** Où le passage commence DANS le fichier. */
  departSec: number;
}

/** Triés, réunis quand le trou qui les sépare fait moins de `trouMin`. */
function reunis(passages: readonly PassageImage[], trouMin: number): PassageImage[] {
  const sortie: PassageImage[] = [];
  for (const p of [...passages].sort((a, b) => a.debutSec - b.debutSec)) {
    const der = sortie[sortie.length - 1];
    const trou = der ? p.debutSec - der.finSec : Infinity;
    if (der && (trou <= 0 || trou < trouMin)) der.finSec = Math.max(der.finSec, p.finSec);
    else sortie.push({ debutSec: p.debutSec, finSec: p.finSec });
  }
  return sortie;
}

/** Passages gardés élargis de la marge, arrondis dehors à la seconde, réunis, bornés à la prise. */
export function passagesUtiles(gardes: readonly Intervalle[], dureePriseSec: number): PassageImage[] {
  if (!(dureePriseSec > 0)) return [];
  const larges = gardes
    .filter((g) => Number.isFinite(g.debutSec) && Number.isFinite(g.finSec) && g.finSec > g.debutSec && g.finSec > 0 && g.debutSec < dureePriseSec)
    .map((g) => ({ debutSec: Math.max(0, Math.floor(g.debutSec - MARGE_SEC)), finSec: Math.min(dureePriseSec, Math.ceil(g.finSec + MARGE_SEC)) }));
  return reunis(larges, TROU_MIN_SEC);
}

/** Ce que `besoin` demande et qu'aucun morceau déjà rendu ne contient. */
export function manquants(besoin: readonly PassageImage[], faits: readonly MorceauImage[]): PassageImage[] {
  const couverts = reunis(faits, 0);
  const sortie: PassageImage[] = [];
  for (const b of besoin) {
    let debutSec = b.debutSec;
    for (const c of couverts) {
      if (c.finSec <= debutSec || c.debutSec >= b.finSec) continue;
      if (c.debutSec > debutSec) sortie.push({ debutSec, finSec: c.debutSec });
      debutSec = c.finSec;
    }
    if (debutSec < b.finSec) sortie.push({ debutSec, finSec: b.finSec });
  }
  return sortie;
}

/** Part de la prise qui n'est pas à retoucher, de 0 à 1. Rien à retoucher ou durée inconnue : 0 (passe entière). */
export function gainMorceaux(besoin: readonly PassageImage[], dureePriseSec: number): number {
  if (!besoin.length || !(dureePriseSec > 0)) return 0;
  const traitees = besoin.reduce((s, p) => s + p.finSec - p.debutSec, 0);
  return Math.min(1, Math.max(0, 1 - traitees / dureePriseSec));
}

/** Fichier et instant où lire un instant de la prise ; `null` : aucun morceau ne le contient. */
export function dansLeFichier(morceaux: readonly MorceauImage[], priseSec: number): { fichierCle: string; sec: number } | null {
  const m = morceaux.find((x) => priseSec >= x.debutSec && priseSec < x.finSec);
  return m ? { fichierCle: m.fichierCle, sec: m.departSec + (priseSec - m.debutSec) } : null;
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function egaux(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!objet(a) || !objet(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const cles = Object.keys(a);
  return cles.length === Object.keys(b).length && cles.every((k) => Object.hasOwn(b, k) && egaux(a[k], b[k]));
}

/**
 * Deux descriptions de passe identiques (réglages, bande, échelle, cadence, version d'aligneur) ? Au moindre écart, ou sans
 * description, non : tout est refait.
 */
export function memePasse(a: unknown, b: unknown): boolean {
  return objet(a) && objet(b) && egaux(a, b);
}
