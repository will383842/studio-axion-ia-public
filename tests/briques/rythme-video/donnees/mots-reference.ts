/**
 * MOTS DE RÉFÉRENCE — fiche 39 du plan des effets V4 (Studio Axion IA).
 *
 * Flux de mots SYNTHÉTIQUE et DÉTERMINISTE qui imite la transcription de la vidéo de référence (222,6 s, 1113 images) :
 * environ 2,6 mots par seconde, des phrases de 6 à 14 mots et des silences de 150 à 400 ms entre deux phrases. Aucun
 * réseau, aucune horloge, aucun `Math.random` : la seule « fantaisie » vient d'un mélange entier fixe (`hash32`), si
 * bien que deux exécutions rendent exactement le même flux.
 *
 * Chaque mot porte son début et sa fin en millisecondes depuis le début de la référence. Le flux est calé pour finir
 * exactement à `DUREE_REFERENCE_MS` : le dernier mot se termine à 222 600 ms. Les mots forts du lexique de
 * `estMotFort` (« argent », « client », « devis », « résultat »…) sont volontairement présents : le distributeur ne
 * pose un effet qui exige un mot fort que sur un tel mot.
 *
 * `tronquer(dureeS)` rend les mots COMMENCÉS avant `dureeS` secondes, avec leur durée pleine (un mot peut donc dépasser
 * la durée demandée ; ce n'est pas une coupe au milieu du mot). Durée illisible ou ≤ 0 : liste vide, jamais d'exception.
 */

/** Durée de la vidéo de référence, en millisecondes (222,6 s). */
export const DUREE_REFERENCE_MS = 222600;

/** Durée de la vidéo de référence, en secondes (222,6 s). */
export const DUREE_REFERENCE_S = DUREE_REFERENCE_MS / 1000;

/** Un mot du flux de référence : début, fin (exclue) et phrase d'appartenance. */
export interface MotReference {
  /** Le mot, sans ponctuation ajoutée. */
  mot: string;
  /** Début du mot, en millisecondes depuis le début de la référence. */
  debutMs: number;
  /** Fin du mot (exclue), en millisecondes depuis le début de la référence. */
  finMs: number;
  /** Durée du mot, en millisecondes (`finMs - debutMs`). */
  dureeMs: number;
  /** Index de la phrase (0 pour la première). */
  phrase: number;
}

/** Lexique du flux : des mots courants et des mots forts de `estMotFort` (environ un tiers). */
const LEXIQUE: readonly string[] = [
  "le",
  "projet",
  "avance",
  "avec",
  "vous",
  "et",
  "chaque",
  "jour",
  "client",
  "argent",
  "la",
  "methode",
  "des",
  "outils",
  "un",
  "resultat",
  "concret",
  "nous",
  "mesurons",
  "facture",
  "temps",
  "gagne",
  "dans",
  "l'equipe",
  "semaine",
  "une",
  "formation",
  "nouvelle",
  "devis",
  "part",
  "vite",
  "les",
  "chiffres",
  "parlent",
  "diagnostic",
  "gratuit",
  "relance",
  "arrive",
  "apres",
  "rendez-vous",
  "sur",
  "terrain",
  "on",
  "ensemble",
  "sans",
  "bruit",
  "priorite",
  "du",
  "mois",
  "site",
  "clair",
  "automatisation",
] as const;

/** Nombre minimal et maximal de mots d'une phrase. */
const PHRASE_MIN = 6;
const PHRASE_MAX = 14;

/** Silence entre deux phrases, en millisecondes (bornes incluses). */
const SILENCE_MIN_MS = 150;
const SILENCE_MAX_MS = 400;

/** Durée d'un mot, en millisecondes (bornes incluses). */
const MOT_MIN_MS = 220;
const MOT_MAX_MS = 340;

/** Écart entre deux mots d'une même phrase, en millisecondes (bornes incluses). */
const ECART_MIN_MS = 50;
const ECART_MAX_MS = 100;

/** Mélange entier déterministe (FNV-1a 32 bits) : il remplace `Math.random` sans dépendre de l'horloge. */
function hash32(n: number): number {
  let h = (0x811c9dc5 ^ (n >>> 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x01000193) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Entier déterministe dans `[min, max]`, bornes incluses. */
function entre(n: number, min: number, max: number): number {
  return min + (hash32(n) % (max - min + 1));
}

/** Mot brut avant calage final sur la durée de référence. */
interface MotBrut {
  mot: string;
  debutMs: number;
  finMs: number;
  phrase: number;
}

/** Construit le flux brut, phrase après phrase, jusqu'à dépasser la durée de référence. */
function genererBrut(): MotBrut[] {
  const mots: MotBrut[] = [];
  let t = 0;
  let phrase = 0;
  let graine = 0;
  while (t < DUREE_REFERENCE_MS) {
    const longueur = entre(graine++, PHRASE_MIN, PHRASE_MAX);
    if (phrase > 0) t += entre(graine++, SILENCE_MIN_MS, SILENCE_MAX_MS);
    for (let i = 0; i < longueur && t < DUREE_REFERENCE_MS; i++) {
      const duree = entre(graine++, MOT_MIN_MS, MOT_MAX_MS);
      const mot = LEXIQUE[hash32(graine++) % LEXIQUE.length]!;
      mots.push({ mot, debutMs: t, finMs: t + duree, phrase });
      t += duree;
      if (i < longueur - 1) t += entre(graine++, ECART_MIN_MS, ECART_MAX_MS);
    }
    phrase++;
  }
  return mots;
}

/** Flux brut, calé pour que le dernier mot se termine exactement à `DUREE_REFERENCE_MS`. */
function caler(brut: readonly MotBrut[]): readonly MotReference[] {
  const finBrute = brut[brut.length - 1]!.finMs;
  const echelle = DUREE_REFERENCE_MS / finBrute;
  return Object.freeze(
    brut.map((m) => {
      const debutMs = Math.round(m.debutMs * echelle);
      const finMs = Math.min(DUREE_REFERENCE_MS, Math.round(m.finMs * echelle));
      return Object.freeze({ mot: m.mot, debutMs, finMs, dureeMs: finMs - debutMs, phrase: m.phrase });
    }),
  );
}

/** Les mots de la référence, de 0 à 222,6 s : débuts croissants, durées et phrases déterministes. */
export const MOTS_REFERENCE: readonly MotReference[] = caler(genererBrut());

/**
 * Mots commencés avant `dureeS` secondes. Un mot dont la durée dépasse la borne est conservé en entier (ce n'est pas
 * une coupe au milieu du mot). Durée illisible, NaN, infinie ou ≤ 0 : liste vide, jamais d'exception.
 */
export function tronquer(dureeS: number): MotReference[] {
  if (typeof dureeS !== "number" || !Number.isFinite(dureeS) || dureeS <= 0) return [];
  const dureeMs = dureeS * 1000;
  return MOTS_REFERENCE.filter((m) => m.debutMs < dureeMs);
}
