/**
 * RYTHME DE L'IMAGE → VIDÉO — fiche 36 du plan des effets V4 : brancher l'interrupteur
 * `rythmeVideo.image-video`.
 *
 * DEUX CHOSES, ET RIEN D'AUTRE :
 *  1. les INSTANTS DE CHANGEMENT D'IMAGE suivent la courbe d'accroche (`briques/rythme-video/courbe-accroche.ts`,
 *     `densiteA`) SANS changer le nombre d'images : on DÉPLACE les changements, on n'en ajoute aucun (aucun rendu en
 *     plus, aucune coupe neuve). Chaque changement reçoit une masse égale de la densité cumulée de `densiteA` : les
 *     changements se serrent donc dans l'accroche (où la courbe est plus dense) et s'espacent ensuite. La courbe ne
 *     dépend pas du cadre : 1080 × 1920 (9:16) et 1920 × 1080 (16:9) donnent EXACTEMENT les mêmes instants ;
 *  2. les POSES du rythme des familles T (texte), P (plein-cadre) et L (lumière) du catalogue, filtrées par la matrice
 *     B.3 (`effetsPermis("image-video", niveau)`) : comme les fiches 33 à 35, la table des poses est une BORNE HAUTE,
 *     ce qui se pose vraiment est l'intersection de la table, de la matrice et des pièces qui existent.
 *
 * ÉTEINT (le défaut : `actif !== true`), `plansImageVideo` rend LE MÊME tableau de plans (même référence), les
 * changements sont rendus tels quels et `posesRythmeImageVideo` ne pose rien : la sortie d'avant la fiche, à
 * l'identique.
 *
 * PUR ET TOTAL : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard des poses vient de la graine FIXE du
 * distributeur (`GRAINE_RYTHME_IMAGE_VIDEO`). Ne lève jamais : une entrée absurde rend l'entrée, aucun changement, ou
 * aucune pose.
 */
import { niveauParDefaut } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { densiteA } from "@/briques/rythme-video/courbe-accroche";
import { distribuerEffets, depuisPlanificateur, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, FamilleEffet, PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import type { MotHorodate } from "@/domaine/types";

/** Générateur du rythme-vidéo dont ce module branche le rythme. */
export const GENERATEUR_RYTHME_IMAGE_VIDEO = "image-video";

/** Graine fixe du distributeur (la même que les fiches 29 à 35) : le seul hasard du module. */
export const GRAINE_RYTHME_IMAGE_VIDEO = 2027;

/** Niveau retenu quand rien n'est demandé : le profil du générateur (« standard »). */
export const NIVEAU_RYTHME_IMAGE_VIDEO: NiveauEffectif = niveauParDefaut(GENERATEUR_RYTHME_IMAGE_VIDEO);

/** Les familles des poses de la fiche : le TEXTE, le PLEIN-CADRE et la LUMIÈRE. */
export const FAMILLES_POSES_IMAGE_VIDEO: readonly FamilleEffet[] = Object.freeze(["T", "P", "L"] as const);

/**
 * BORNE HAUTE des poses de l'image → vidéo : les effets T, P et L que la matrice B.3 ouvre à ce générateur, dans
 * l'ordre du catalogue. La matrice et les pièces décident ensuite (`effetsPosablesImageVideo`).
 */
export const EFFETS_POSES_IMAGE_VIDEO: readonly string[] = Object.freeze([
  "pastille-montante",
  "pile-pastilles",
  "mot-emphase",
  "surlignage-groupe",
  "liste-construite",
  "liste-cascade",
  "noir-blanc-tampon",
  "fin-logo-noir",
]);

/**
 * Effets de la table qu'aucune pièce ne sait poser ici : `surlignage-groupe` dessinerait sur les sous-titres, et les
 * deux effets sans mot (`motsMax: 0`) ne sont jamais posés par le distributeur.
 */
export const EFFETS_SANS_PIECE_IMAGE_VIDEO: readonly string[] = Object.freeze(["surlignage-groupe", "noir-blanc-tampon", "fin-logo-noir"]);

/** Pièce de rendu de chaque pose posable (mêmes pièces que les fiches 34 et 32). */
export const PIECES_POSES_IMAGE_VIDEO: Readonly<Record<string, "legende" | "etapes" | "liste-au-mot">> = Object.freeze({
  "mot-emphase": "legende",
  "pastille-montante": "legende",
  "pile-pastilles": "etapes",
  "liste-construite": "liste-au-mot",
  "liste-cascade": "liste-au-mot",
});

/** Durée d'entrée visée d'une pose (ms). */
export const TRANSITION_POSE_IMAGE_VIDEO_MS = 400;

/** Les quatre niveaux du rythme, dans l'ordre de la matrice. */
const NIVEAUX: readonly NiveauEffectif[] = ["aucun", "sobre", "standard", "dynamique"];

const estNiveau = (valeur: unknown): valeur is NiveauEffectif =>
  typeof valeur === "string" && (NIVEAUX as readonly string[]).includes(valeur);
const fini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);

/**
 * Niveau du rythme d'une demande : un niveau explicite valide, sinon le cran du dosage traduit (image → vidéo), sinon
 * le profil du générateur (« standard »). Ne lève jamais.
 */
export function niveauRythmeImageVideo(niveau?: unknown, cran?: unknown): NiveauEffectif {
  if (estNiveau(niveau)) return niveau;
  if (cran !== undefined) return niveauDepuisDosage(cran);
  return NIVEAU_RYTHME_IMAGE_VIDEO;
}

/** Ratio d'un cadre : 16:9 quand il est plus large que haut, 9:16 sinon (les deux ratios du catalogue). */
export function ratioDuFormatImageVideo(format: { largeur?: unknown; hauteur?: unknown } | undefined): RatioEffet {
  const largeur = format?.largeur;
  const hauteur = format?.hauteur;
  return fini(largeur) && fini(hauteur) && largeur > hauteur ? "16:9" : "9:16";
}

/* ------------------------------------------------------------------ */
/* 1. Instants de changement d'image                                     */
/* ------------------------------------------------------------------ */

/** Pas d'intégration visé (ms) : la table de densité cumulée garde au plus ~20 000 points, quelle que soit la durée. */
const POINTS_CUMUL_MAX = 20000;
/** Écart minimal entre deux changements quand la densité est nulle par plaques (ms). */
const ECART_MIN_MS = 1;

/** Table de densité cumulée : `valeurs[i]` est l'aire de `densiteA` sur [0, i × pas], en « coupes ». */
interface Cumul {
  pasMs: number;
  valeurs: number[];
}

/** Construit la densité cumulée de `densiteA` sur [0, dureeMs] (trapèzes, pas déterministe). */
function cumulDe(dureeMs: number, niveau: NiveauEffectif): Cumul {
  const pasMs = Math.max(1, Math.ceil(dureeMs / POINTS_CUMUL_MAX));
  const nombre = Math.ceil(dureeMs / pasMs);
  const valeurs = new Array<number>(nombre + 1).fill(0);
  let precedent = densiteA(0, dureeMs, niveau);
  for (let i = 1; i <= nombre; i += 1) {
    const tMs = Math.min(dureeMs, i * pasMs);
    const densite = densiteA(tMs, dureeMs, niveau);
    valeurs[i] = valeurs[i - 1] + ((precedent + densite) / 2) * (tMs - (i - 1) * pasMs) / 60000;
    precedent = densite;
  }
  return { pasMs, valeurs };
}

/** Aire cumulée à l'instant `tMs` (interpolation linéaire entre deux points). */
function cumulA(c: Cumul, tMs: number): number {
  const x = tMs / c.pasMs;
  const i = Math.max(0, Math.min(c.valeurs.length - 1, Math.floor(x)));
  if (i + 1 >= c.valeurs.length) return c.valeurs[c.valeurs.length - 1];
  const part = Math.max(0, Math.min(1, x - i));
  return c.valeurs[i] + (c.valeurs[i + 1] - c.valeurs[i]) * part;
}

/** Instant où l'aire cumulée atteint `cible` (interpolation linéaire), borné à [0, dureeMs]. */
function instantDeCible(c: Cumul, cible: number, dureeMs: number): number {
  const valeurs = c.valeurs;
  if (cible <= 0) return 0;
  if (cible >= valeurs[valeurs.length - 1]) return dureeMs;
  let bas = 0;
  let haut = valeurs.length - 1;
  while (bas < haut) {
    const milieu = Math.floor((bas + haut) / 2);
    if (valeurs[milieu] < cible) bas = milieu + 1;
    else haut = milieu;
  }
  if (bas === 0) return 0;
  const avant = valeurs[bas - 1];
  const apres = valeurs[bas];
  const part = apres > avant ? (cible - avant) / (apres - avant) : 0;
  return Math.min(dureeMs, Math.max(0, (bas - 1 + part) * c.pasMs));
}

/**
 * Instants des changements internes tels que chaque image reçoive la MÊME masse de densité (quantiles de `densiteA`).
 * Le nombre d'images (donc de changements) est conservé. `null` quand la courbe est vide ou quand les places
 * manquent pour garder des instants distincts ; l'appelant rend alors l'entrée telle quelle.
 */
function repartirSelonDensite(nombreChangements: number, debutMs: number, finMs: number, dureeMs: number, niveau: NiveauEffectif): number[] | null {
  if (nombreChangements <= 0) return [];
  const nImages = nombreChangements + 1;
  if (!(finMs > debutMs) || finMs - debutMs < nombreChangements * ECART_MIN_MS) return null;
  const c = cumulDe(dureeMs, niveau);
  const debutAire = cumulA(c, debutMs);
  const finAire = cumulA(c, finMs);
  const masse = finAire - debutAire;
  if (!(masse > 0)) return null;
  const instants: number[] = [];
  for (let k = 1; k <= nombreChangements; k += 1) {
    const cible = debutAire + (masse * k) / nImages;
    let instant = instantDeCible(c, cible, dureeMs);
    // Chaque changement garde sa place : un écart minimal d'un milliseconde, et assez de place pour les suivants.
    const min = debutMs + k * ECART_MIN_MS;
    const max = finMs - (nombreChangements - k + 1) * ECART_MIN_MS;
    if (max < min) return null;
    instant = Math.min(max, Math.max(min, instant));
    if (instants.length) instant = Math.max(instant, instants[instants.length - 1] + ECART_MIN_MS);
    instants.push(instant);
  }
  return instants;
}

/** Ce que la porte des changements reçoit : l'interrupteur, les instants actuels, la durée et le niveau. */
export interface DemandeChangementsImageVideo {
  /** Seul `true` exact allume ; toute autre valeur rend les instants reçus tels quels. */
  actif: boolean;
  /** Instants des changements d'image (secondes), dans l'ordre du montage. */
  changementsSec: readonly number[];
  /** Durée de la vidéo (secondes). */
  dureeSec: number;
  /** Niveau explicite (prioritaire) ; absent : profil du générateur. */
  niveau?: unknown;
  /** Cadre de sortie : 1080 × 1920 (9:16) ou 1920 × 1080 (16:9). La courbe n'en dépend pas. */
  format?: { largeur?: unknown; hauteur?: unknown };
}

/**
 * Instants de changement d'image : ÉTEINT, les instants reçus (mêmes valeurs, même ordre, même nombre) ; ALLUMÉ, les
 * mêmes changements DÉPLACÉS pour que leur densité suive `densiteA` — même nombre d'images, jamais un changement de
 * plus. `[]` quand il n'y a aucun changement. Ne lève jamais.
 */
export function changementsImageVideo(d: DemandeChangementsImageVideo): number[] {
  const source = Array.isArray(d?.changementsSec) ? d.changementsSec : [];
  if (d?.actif !== true) return [...source];
  const rendus = source.map((x) => (fini(x) ? x : 0));
  const dureeSec = d?.dureeSec;
  if (!fini(dureeSec) || dureeSec <= 0) return rendus;
  const dureeMs = dureeSec * 1000;
  const niveau = niveauRythmeImageVideo(d?.niveau);
  if (niveau === "aucun") return rendus;
  const instants = repartirSelonDensite(rendus.length, 0, dureeMs, dureeMs, niveau);
  if (!instants) return rendus;
  return instants.map((x) => Math.round(x) / 1000);
}

/** Un plan minimal : ses bornes suffisent à déplacer les changements d'image. */
export interface PlanChangeable {
  debut: number;
  fin: number;
}

/** Ce que la porte des plans reçoit : l'interrupteur, les plans de la ligne de temps, la durée et le niveau. */
export interface DemandePlansImageVideo<T extends PlanChangeable> {
  /** Seul `true` exact allume ; toute autre valeur rend LE MÊME tableau de plans. */
  actif: boolean;
  plans: readonly T[];
  dureeSec: number;
  niveau?: unknown;
}

/**
 * Plans de la ligne de temps après déplacement des changements d'image : même nombre de plans (donc d'images), les
 * bornes internes suivent `densiteA`, la première borne et la fin de la dernière image ne bougent pas. ÉTEINT, le
 * tableau reçu est rendu tel quel (même référence). Ne lève jamais.
 */
export function plansImageVideo<T extends PlanChangeable>(d: DemandePlansImageVideo<T>): T[] {
  const plans = Array.isArray(d?.plans) ? d.plans : [];
  if (d?.actif !== true || plans.length < 2) return plans as T[];
  const dureeSec = d?.dureeSec;
  if (!fini(dureeSec) || dureeSec <= 0) return plans as T[];
  const niveau = niveauRythmeImageVideo(d?.niveau);
  if (niveau === "aucun") return plans as T[];
  const debutsMs = plans.map((p) => {
    const debut = p?.debut;
    return Math.round((fini(debut) ? debut : 0) * 1000);
  });
  const finsMs = plans.map((p) => {
    const fin = p?.fin;
    return Math.round((fini(fin) ? fin : 0) * 1000);
  });
  for (let i = 1; i < debutsMs.length; i += 1) if (!(debutsMs[i] > debutsMs[i - 1])) return plans as T[];
  const debutMs = Math.max(0, debutsMs[0]);
  const finMs = Math.max(...finsMs, ...debutsMs);
  if (!(finMs > debutMs)) return plans as T[];
  const instants = repartirSelonDensite(debutsMs.length - 1, debutMs, finMs, dureeSec * 1000, niveau);
  if (!instants) return plans as T[];
  const bornesMs = [debutMs, ...instants, finMs];
  return plans.map((p, i) => ({
    ...p,
    debut: Math.round(bornesMs[i]) / 1000,
    fin: Math.round(bornesMs[i + 1]) / 1000,
  }));
}

/* ------------------------------------------------------------------ */
/* 2. Poses T / P / L                                                    */
/* ------------------------------------------------------------------ */

/** Les poses de la table ouvertes par la matrice B.3 à ce niveau, dans l'ordre de la table. */
export function effetsPosesImageVideo(niveau: unknown): string[] {
  if (!estNiveau(niveau)) return [];
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_IMAGE_VIDEO, niveau));
  return EFFETS_POSES_IMAGE_VIDEO.filter((id) => permis.has(id));
}

/** Les poses de la table qui ont une PIÈCE : les seules que le distributeur reçoit en permission. */
export function effetsPosablesImageVideo(niveau: unknown): string[] {
  return effetsPosesImageVideo(niveau).filter((id) => Object.hasOwn(PIECES_POSES_IMAGE_VIDEO, id));
}

/**
 * Le catalogue du distributeur, réduit aux poses posables et marquées « pret » DANS CETTE COPIE : leurs pièces
 * existent, alors que le catalogue partagé les porte encore « a-venir ». Le catalogue partagé n'est jamais modifié.
 */
const CATALOGUE_POSES_IMAGE_VIDEO: readonly DescripteurEffet[] = Object.freeze(
  CATALOGUE_EFFETS_RYTHME.filter((d) => Object.hasOwn(PIECES_POSES_IMAGE_VIDEO, d.id)).map((d) => Object.freeze({ ...d, etat: "pret" as const })),
);

/** Ce que la porte des poses reçoit : l'interrupteur, les mots dits, la durée, le cadre et de quoi choisir le niveau. */
export interface DemandePosesImageVideo {
  /** Seul `true` exact allume ; toute autre valeur ne pose rien. */
  actif: boolean;
  /** Mots de la vidéo montée (temps du montage, secondes). */
  mots: readonly MotHorodate[];
  /** Durée de la vidéo montée (secondes). */
  dureeSec: number;
  /** Cadre de sortie : 1080 × 1920 (9:16) ou 1920 × 1080 (16:9). */
  format?: { largeur?: unknown; hauteur?: unknown };
  /** Niveau explicite (prioritaire sur le cran) ; absent : profil du générateur. */
  niveau?: unknown;
  /** Cran du dosage de l'animation ; absent : niveau par défaut. */
  cran?: unknown;
  /** Graine du distributeur. Absente : la graine fixe du module. */
  graine?: number;
}

/**
 * Poses T/P/L du rythme de l'image → vidéo, décidées par le distributeur sur les appuis du planificateur et bornées
 * par la matrice B.3. ÉTEINT ou niveau « aucun » : `[]`. PUR et TOTAL : ne lève jamais.
 */
export function posesRythmeImageVideo(d: DemandePosesImageVideo): PoseEffet[] {
  try {
    if (d?.actif !== true) return [];
    const dureeSec = d?.dureeSec;
    if (!fini(dureeSec) || dureeSec <= 0) return [];
    const dureeMs = Math.round(dureeSec * 1000);
    const niveau = niveauRythmeImageVideo(d?.niveau, d?.cran);
    if (niveau === "aucun") return [];
    const permis = effetsPosablesImageVideo(niveau);
    if (!permis.length) return [];
    const mots = Array.isArray(d?.mots) ? d.mots : [];
    const appuis: MotAppui[] = mots
      .filter((m) => m && typeof m.mot === "string" && fini(m.debutSec))
      .map((m) => ({ mot: m.mot, debutMs: Math.round(m.debutSec * 1000) }));
    if (!appuis.length) return [];
    const ratio = ratioDuFormatImageVideo(d?.format);
    const graine = d?.graine;
    const rythme = planifierRythme({
      dureeMs,
      format: ratio === "16:9" ? "horizontal" : "vertical",
      generateur: GENERATEUR_RYTHME_IMAGE_VIDEO,
      niveau,
      motsMs: appuis.map((a) => a.debutMs),
    });
    return distribuerEffets({
      instants: depuisPlanificateur(rythme),
      mots: appuis,
      dureeMs,
      niveau,
      ratio,
      permis,
      catalogue: CATALOGUE_POSES_IMAGE_VIDEO,
      graine: fini(graine) ? Math.trunc(graine) : GRAINE_RYTHME_IMAGE_VIDEO,
    });
  } catch {
    return [];
  }
}
