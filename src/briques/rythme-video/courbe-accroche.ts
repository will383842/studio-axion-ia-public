/**
 * COURBE D'ACCROCHE — fiche 03 du plan des effets V4 (Studio Axion IA).
 *
 * Densité de coupes « accroche dense puis rythme régulier », proportionnelle à la durée : la courbe rend une CIBLE de
 * coupes par minute à un instant donné, jamais une durée de plan figée. Aucune coupe n'est posée ici : le module ne dit
 * que la densité visée, le distributeur (`./distributeur`) en fait des instants.
 *
 * Cibles par niveau (coupes/min) : dynamique 30, standard 18, sobre 10, aucun 0.
 *  - vidéo courte (≤ 60 s) : premiers 25 % de la durée (bornés 3 s .. 15 s) ×1,5 ; corps ×1,0 ; derniers 15 % ×0,9.
 *    Aucune baisse finale en dessous de 20 s : une vidéo si courte est presque toute en accroche.
 *  - vidéo longue (> 60 s) : premières 30 s ×1,35 ; jusqu'aux deux tiers ×1,0 ; dernier tiers ×0,8.
 * Chaque frontière est lissée par une rampe linéaire de 2 s centrée sur elle : jamais de saut brutal. Le lissage
 * conserve l'aire : ce qui est gagné avant la frontière est perdu après (rampe symétrique).
 *
 * PUR et TOTAL : aucune horloge, aucun réseau, aucun hasard, aucun import de service, jamais d'exception.
 *  - `densiteA(tMs, dureeMs, niveau)` : coupes/min à l'instant `tMs` ; 0 hors de la vidéo (`tMs` < 0 ou > durée), pour
 *    une durée invalide (≤ 0, NaN, infinie) ou au niveau « aucun » ;
 *  - `cibleCoupesParTranche(dureeMs, niveau, trancheMs = 30000)` : nombre entier de coupes de chaque tranche (la
 *    dernière est plus courte si la durée n'est pas un multiple), `[]` pour une durée invalide.
 * Un niveau inconnu ou absent retombe sur « standard », comme partout dans la brique.
 *
 * La courbe ne dépend ni du cadre (9:16 comme 16:9) ni de la durée absolue : seules les proportions et les deux
 * fenêtres d'accroche (3..15 s, puis 30 s) comptent.
 */
import { NIVEAU_PAR_DEFAUT } from "./constantes";
import type { NiveauEffectif } from "./correspondances";

/** Coupes par minute visées par niveau, avant modulation d'accroche. */
export const CIBLES_COUPES_PAR_MINUTE: Readonly<Record<NiveauEffectif, number>> = {
  aucun: 0,
  sobre: 10,
  standard: 18,
  dynamique: 30,
};

/** Tranche par défaut de `cibleCoupesParTranche` : 30 s, la tranche des mesures de référence. */
export const TRANCHE_MS = 30000;

/** Au-delà de cette durée, la vidéo est « longue » : accroche de 30 s, puis dernier tiers ralenti. */
export const DUREE_COURTE_MAX_MS = 60000;

/** En dessous de cette durée, aucune baisse finale : la vidéo est presque toute en accroche. */
export const DUREE_SANS_BAISSE_FINALE_MS = 20000;

/** Longueur du lissage d'une frontière : rampe linéaire de 2 s centrée sur la frontière. */
export const LISSAGE_MS = 2000;

/** Nombre maximal de tranches rendues : garde-fou contre une durée absurde (au-delà, la réponse est vide). */
export const TRANCHES_MAX = 100000;

/** Part de la durée couverte par l'accroche d'une vidéo courte. */
const PART_ACCROCHE_COURTE = 0.25;
/** Bornes de l'accroche d'une vidéo courte : jamais moins de 3 s, jamais plus de 15 s. */
const ACCROCHE_COURTE_MIN_MS = 3000;
const ACCROCHE_COURTE_MAX_MS = 15000;
/** Accroche d'une vidéo courte : 1,5 fois la densité du niveau. */
const FACTEUR_ACCROCHE_COURTE = 1.5;
/** Corps de la vidéo : densité du niveau, sans modulation. */
const FACTEUR_CORPS = 1;
/** Derniers 15 % d'une vidéo courte : 0,9 fois la densité du niveau. */
const PART_FIN_COURTE = 0.15;
const FACTEUR_FIN_COURTE = 0.9;
/** Accroche d'une vidéo longue : les 30 premières secondes, 1,35 fois la densité du niveau. */
const ACCROCHE_LONGUE_MS = 30000;
const FACTEUR_ACCROCHE_LONGUE = 1.35;
/** Dernier tiers d'une vidéo longue : 0,8 fois la densité du niveau. */
const PART_DERNIER_TIERS_LONG = 2 / 3;
const FACTEUR_FIN_LONGUE = 0.8;

/** Palier de densité : un facteur constant sur un intervalle de la vidéo. */
interface Palier {
  debutMs: number;
  finMs: number;
  facteur: number;
}

/** Portion de courbe sur laquelle le facteur est linéaire (palier constant ou rampe de lissage). */
interface Segment {
  debutMs: number;
  finMs: number;
  facteurDebut: number;
  facteurFin: number;
}

/**
 * Coupes par minute visées par un niveau ; un niveau inconnu ou absent retombe sur « standard » (18). Ne lève jamais.
 *
 * `Object.hasOwn` est indispensable : sans lui, une clé héritée d'`Object.prototype` (« toString », « constructor »…)
 * serait lue dans la table.
 */
export function cibleCoupesParMinute(niveau: unknown): number {
  if (typeof niveau === "string" && Object.hasOwn(CIBLES_COUPES_PAR_MINUTE, niveau)) {
    return CIBLES_COUPES_PAR_MINUTE[niveau as NiveauEffectif];
  }
  return CIBLES_COUPES_PAR_MINUTE[NIVEAU_PAR_DEFAUT];
}

/**
 * Paliers contigus couvrant [0, dureeMs] (durée supposée finie et strictement positive) : accroche, corps, fin.
 * Un palier de longueur nulle n'est jamais ajouté (vidéo si courte que l'accroche la couvre entièrement).
 */
function paliersDe(dureeMs: number): Palier[] {
  const paliers: Palier[] = [];
  const ajoute = (debutMs: number, finMs: number, facteur: number): void => {
    if (finMs > debutMs) paliers.push({ debutMs, finMs, facteur });
  };

  if (dureeMs <= DUREE_COURTE_MAX_MS) {
    const accrocheMs = Math.min(
      dureeMs,
      Math.min(ACCROCHE_COURTE_MAX_MS, Math.max(ACCROCHE_COURTE_MIN_MS, dureeMs * PART_ACCROCHE_COURTE)),
    );
    const debutFinMs = dureeMs >= DUREE_SANS_BAISSE_FINALE_MS ? dureeMs * (1 - PART_FIN_COURTE) : dureeMs;
    ajoute(0, accrocheMs, FACTEUR_ACCROCHE_COURTE);
    ajoute(accrocheMs, debutFinMs, FACTEUR_CORPS);
    ajoute(debutFinMs, dureeMs, FACTEUR_FIN_COURTE);
    return paliers;
  }

  const debutDernierTiersMs = dureeMs * PART_DERNIER_TIERS_LONG;
  ajoute(0, ACCROCHE_LONGUE_MS, FACTEUR_ACCROCHE_LONGUE);
  ajoute(ACCROCHE_LONGUE_MS, debutDernierTiersMs, FACTEUR_CORPS);
  ajoute(debutDernierTiersMs, dureeMs, FACTEUR_FIN_LONGUE);
  return paliers;
}

/** Mélange linéaire de deux facteurs, `part` bornée à [0, 1]. */
function melange(avant: number, apres: number, part: number): number {
  const borne = part < 0 ? 0 : part > 1 ? 1 : part;
  return avant + (apres - avant) * borne;
}

/**
 * Facteur de densité à l'instant `tMs` : chaque frontière entre deux paliers est lissée par une rampe linéaire de
 * `LISSAGE_MS` centrée sur elle (la seconde moitié appartient au palier suivant). Une rampe qui n'a pas la place de
 * s'étaler (palier plus court que le lissage) est simplement tronquée par la rampe voisine : jamais de saut.
 */
function facteurA(tMs: number, paliers: readonly Palier[]): number {
  const demi = LISSAGE_MS / 2;
  for (let index = 0; index < paliers.length; index += 1) {
    const palier = paliers[index];
    if (tMs < palier.debutMs + demi) {
      const precedent = index > 0 ? paliers[index - 1] : undefined;
      if (precedent === undefined) return palier.facteur;
      return melange(precedent.facteur, palier.facteur, (tMs - (palier.debutMs - demi)) / LISSAGE_MS);
    }
    if (tMs <= palier.finMs - demi) return palier.facteur;
    if (index === paliers.length - 1) return palier.facteur;
  }
  return FACTEUR_CORPS;
}

/**
 * Coupes par minute visées à l'instant `tMs` d'une vidéo de `dureeMs`.
 *
 * Rend 0 hors de la vidéo (`tMs` < 0 ou > durée, `tMs` non fini), pour une durée invalide (≤ 0, NaN, infinie) ou au
 * niveau « aucun ». Ne lève jamais.
 */
export function densiteA(tMs: number, dureeMs: number, niveau: NiveauEffectif): number {
  if (!Number.isFinite(dureeMs) || dureeMs <= 0) return 0;
  if (!Number.isFinite(tMs) || tMs < 0 || tMs > dureeMs) return 0;
  const cible = cibleCoupesParMinute(niveau);
  if (cible === 0) return 0;
  return cible * facteurA(tMs, paliersDe(dureeMs));
}

/** Découpe [0, dureeMs] aux bornes des rampes : sur chaque morceau, le facteur est linéaire. */
function segmentsDe(dureeMs: number): Segment[] {
  const paliers = paliersDe(dureeMs);
  const demi = LISSAGE_MS / 2;
  const bornes = new Set<number>([0, dureeMs]);
  for (let index = 1; index < paliers.length; index += 1) {
    const frontiereMs = paliers[index].debutMs;
    bornes.add(Math.max(0, Math.min(dureeMs, frontiereMs - demi)));
    bornes.add(Math.max(0, Math.min(dureeMs, frontiereMs + demi)));
  }

  const instants = [...bornes].sort((gauche, droite) => gauche - droite);
  const segments: Segment[] = [];
  for (let index = 0; index + 1 < instants.length; index += 1) {
    const debutMs = instants[index];
    const finMs = instants[index + 1];
    if (finMs <= debutMs) continue;
    segments.push({
      debutMs,
      finMs,
      facteurDebut: facteurA(debutMs, paliers),
      facteurFin: facteurA(finMs, paliers),
    });
  }
  return segments;
}

/** Intégrale exacte du facteur (ms) entre deux instants, segment par segment (trapèzes). */
function aireEntre(segments: readonly Segment[], debutMs: number, finMs: number): number {
  let aire = 0;
  for (const segment of segments) {
    const debut = Math.max(debutMs, segment.debutMs);
    const fin = Math.min(finMs, segment.finMs);
    if (fin <= debut) continue;
    const duree = segment.finMs - segment.debutMs;
    const pente = duree > 0 ? (segment.facteurFin - segment.facteurDebut) / duree : 0;
    const facteur = (tMs: number): number => segment.facteurDebut + pente * (tMs - segment.debutMs);
    aire += ((facteur(debut) + facteur(fin)) / 2) * (fin - debut);
  }
  return aire;
}

/**
 * Nombre de coupes visé dans chaque tranche de `trancheMs` (30 s par défaut) : `ceil(dureeMs / trancheMs)` valeurs,
 * arrondies à l'entier le plus proche, la dernière tranche étant plus courte si la durée n'est pas un multiple.
 *
 * Rend `[]` pour une durée invalide (≤ 0, NaN, infinie) ou au-delà de `TRANCHES_MAX` tranches (durée absurde). Un
 * `trancheMs` invalide (≤ 0, NaN, infini) retombe sur la tranche par défaut. Ne lève jamais.
 */
export function cibleCoupesParTranche(
  dureeMs: number,
  niveau: NiveauEffectif,
  trancheMs: number = TRANCHE_MS,
): number[] {
  if (!Number.isFinite(dureeMs) || dureeMs <= 0) return [];
  const pas = Number.isFinite(trancheMs) && trancheMs > 0 ? trancheMs : TRANCHE_MS;
  const nombre = Math.ceil(dureeMs / pas);
  if (!Number.isFinite(nombre) || nombre > TRANCHES_MAX) return [];

  const cible = cibleCoupesParMinute(niveau);
  if (cible === 0) return new Array<number>(nombre).fill(0);

  const segments = segmentsDe(dureeMs);
  const tranches: number[] = [];
  for (let index = 0; index < nombre; index += 1) {
    const debutMs = index * pas;
    const finMs = Math.min(dureeMs, debutMs + pas);
    tranches.push(Math.round((cible * aireEntre(segments, debutMs, finMs)) / 60000));
  }
  return tranches;
}
