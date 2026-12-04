/**
 * Chef d'orchestre du rythme d'une vidéo (module PUR et NEUF, non branché aux générateurs).
 *
 * `planifierRythme` répartit des événements visuels et découpe la vidéo en plans de durée irrégulière autour de la
 * durée médiane du niveau. Tout est déterministe (aucun aléa), ne lève jamais, et une entrée invalide rend un plan
 * vide avec une réserve « À vérifier ».
 */
import { DUREE_MAX_MS, NIVEAUX, NIVEAUX_RYTHME, niveauParDefaut } from "./constantes";
import type { NiveauRythme } from "./constantes";

export type FormatRythme = "vertical" | "horizontal";

export type TypeEvenement =
  | "plan-large"
  | "plan-serre"
  | "zoom-impact"
  | "carte-plein-ecran"
  | "pastille"
  | "effet-texte";

export type ForceEvenement = 1 | 2 | 3;

export interface EntreeRythme {
  dureeMs: number;
  format: FormatRythme;
  generateur: string;
  niveau?: NiveauRythme;
  /** Instants de début de mot, facultatifs : chaque événement est alors calé sur le mot le plus proche. */
  motsMs?: number[];
}

export interface EvenementRythme {
  tMs: number;
  dureeMs: number;
  type: TypeEvenement;
  force: ForceEvenement;
}

export interface PlanRythme {
  debutMs: number;
  finMs: number;
}

export interface SortieRythme {
  niveau: NiveauRythme;
  evenements: EvenementRythme[];
  plans: PlanRythme[];
  reserves: string[];
}

/** Aucun événement ne commence dans les 400 dernières millisecondes. */
const MARGE_FIN_MS = 400;
/** Deux événements de force 3 commencent à au moins 6 s d'écart. */
const ESPACEMENT_FORCE3_MS = 6000;
/** Écart maximal admis entre une cible et l'instant de mot retenu. */
const ECART_MOT_MAX_MS = 250;
/** En dynamique, une vidéo de 3 à 10 s garde au moins un événement toutes les 2,5 s. */
const GAP_DYNAMIQUE_COURT_MS = 2500;

/** Poids fixes des plans : jamais deux poids voisins égaux, moyenne exactement 1. */
const POIDS_PLANS = [
  1.15, 0.85, 1.3, 0.9, 0.75, 1.2, 1.05, 0.8, 1.25, 0.95, 0.7, 1.1, 1.0, 0.9, 1.18, 0.82, 1.28, 0.88, 0.72, 1.22,
] as const;

const borne = (valeur: number, min: number, max: number) => Math.min(Math.max(valeur, min), max);

const niveauDemande = (valeur: unknown): NiveauRythme | undefined =>
  typeof valeur === "string" && (NIVEAUX_RYTHME as readonly string[]).includes(valeur) ? (valeur as NiveauRythme) : undefined;

/** Répartit `nb` instants dans [debut, fin], sans aléa (bruit arithmétique fixe). */
function repartir(nb: number, debut: number, fin: number, graine: number): number[] {
  if (nb <= 0) return [];
  if (fin <= debut) return new Array<number>(nb).fill(Math.max(0, debut));
  const pas = (fin - debut) / nb;
  const instants: number[] = [];
  for (let i = 0; i < nb; i++) {
    const centre = debut + pas * (i + 0.5);
    const ampleur = Math.min(pas * 0.3, 600);
    const bruit = ((((i + 1) * 7919 + graine * 104729) % 1000) / 1000) - 0.5;
    instants.push(Math.round(centre + bruit * 2 * ampleur));
  }
  return instants;
}

/** Instants visés avant calage sur les mots. */
function placerInstants(dureeMs: number, niveau: NiveauRythme): number[] {
  const reglage = NIVEAUX[niveau];
  const maxT = Math.max(0, dureeMs - MARGE_FIN_MS - 1);
  const cible = Math.max(0, Math.round((dureeMs / 60000) * reglage.evenementsParMinute));
  if (cible === 0 || maxT <= 0) return [];

  // 3 à 10 s en dynamique : densité minimale impérative, répartition régulière pour garantir l'écart maximal.
  if (niveau === "dynamique" && dureeMs >= 3000 && dureeMs <= 10000) {
    const nb = Math.max(cible, Math.ceil(maxT / GAP_DYNAMIQUE_COURT_MS));
    const pas = maxT / nb;
    const instants: number[] = [];
    for (let i = 0; i < nb; i++) instants.push(Math.round(pas * (i + 0.5)));
    return instants;
  }

  const premierFin = Math.max(1, Math.ceil(dureeMs * 0.15));
  const enAccroche =
    cible === 1
      ? 1
      : Math.max(1, Math.min(cible - 1, Math.ceil(cible * reglage.partEvenementsPremiers15Pourcent)));
  const reste = cible - enAccroche;
  const finAccroche = Math.max(0, Math.min(premierFin - 1, maxT));
  return [
    ...repartir(enAccroche, 0, finAccroche, 0),
    ...repartir(reste, Math.min(premierFin, maxT), maxT, 7),
  ];
}

/** Cale chaque instant sur un mot distinct à moins de 250 ms ; les cibles sans mot assez proche sont écartées. */
function calerSurMots(
  temps: readonly number[],
  motsMs: readonly number[],
  maxT: number,
): { temps: number[]; ecartes: number } {
  const mots = [...new Set(
    motsMs.filter(
      (m): m is number => typeof m === "number" && Number.isFinite(m) && m >= 0 && m <= maxT,
    ),
  )].sort((a, b) => a - b);
  if (mots.length === 0) return { temps: [], ecartes: temps.length };

  const pris = new Set<number>();
  const gardes: number[] = [];
  let ecartes = 0;
  for (const t of temps) {
    let meilleur = -1;
    let ecart = Number.POSITIVE_INFINITY;
    for (let i = 0; i < mots.length; i++) {
      if (pris.has(i)) continue;
      const distance = Math.abs(mots[i]! - t);
      if (distance < ecart) {
        ecart = distance;
        meilleur = i;
      }
    }
    if (meilleur >= 0 && ecart <= ECART_MOT_MAX_MS) {
      pris.add(meilleur);
      gardes.push(mots[meilleur]!);
    } else {
      ecartes += 1;
    }
  }
  gardes.sort((a, b) => a - b);
  return { temps: gardes, ecartes };
}

/** Indices répartis régulièrement parmi les éléments libres. */
function indicesEspaces(nb: number, cible: number, exclus: ReadonlySet<number>): number[] {
  const libres: number[] = [];
  for (let i = 0; i < nb; i++) if (!exclus.has(i)) libres.push(i);
  const m = Math.max(0, Math.min(cible, libres.length));
  const choisis: number[] = [];
  for (let k = 0; k < m; k++) {
    const position = Math.floor(((k + 0.5) * libres.length) / m);
    const i = libres[Math.min(position, libres.length - 1)]!;
    if (!choisis.includes(i)) choisis.push(i);
  }
  for (let k = 0; k < libres.length && choisis.length < m; k++) {
    const i = libres[k]!;
    if (!choisis.includes(i)) choisis.push(i);
  }
  return choisis;
}

/** Cartes plein écran (force 3), espacées d'au moins 6 s : aucune ne peut donc en chevaucher une autre. */
function choisirCartes(temps: readonly number[], cible: number): Set<number> {
  const choisies = new Set<number>();
  if (cible <= 0 || temps.length === 0) return choisies;
  const debut = temps[0]!;
  const fin = temps[temps.length - 1]!;
  let dernier = Number.NEGATIVE_INFINITY;
  for (let k = 0; k < cible; k++) {
    const vise = debut + ((k + 0.5) * (fin - debut)) / cible;
    let meilleur = -1;
    for (let i = 0; i < temps.length; i++) {
      if (choisies.has(i)) continue;
      if (temps[i]! - dernier <= ESPACEMENT_FORCE3_MS) continue;
      if (meilleur < 0 || Math.abs(temps[i]! - vise) < Math.abs(temps[meilleur]! - vise)) meilleur = i;
    }
    if (meilleur < 0) break;
    choisies.add(meilleur);
    dernier = temps[meilleur]!;
  }
  return choisies;
}

function dureeEvenement(
  type: TypeEvenement,
  index: number,
  format: FormatRythme,
  dureeVideoMs: number,
  tMs: number,
): number {
  let duree = 0;
  switch (type) {
    case "carte-plein-ecran":
      // En vertical, une carte ne dure jamais plus de 2 s.
      duree = format === "vertical" ? 1500 + (index % 3) * 150 : 2200 + (index % 4) * 250;
      break;
    case "zoom-impact":
      duree = 700 + (index % 4) * 130;
      break;
    case "plan-large":
      duree = 1200 + (index % 3) * 300;
      break;
    case "plan-serre":
      duree = 800 + (index % 3) * 250;
      break;
    case "pastille":
      duree = 900 + (index % 3) * 250;
      break;
    case "effet-texte":
      duree = 1100 + (index % 4) * 200;
      break;
  }
  return Math.max(1, Math.min(duree, Math.floor(dureeVideoMs - tMs)));
}

/** Attribue types et forces. En vertical : plus de zooms ; en horizontal : plus de cartes plein écran. */
function attribuer(temps: readonly number[], format: FormatRythme, dureeVideoMs: number): EvenementRythme[] {
  const n = temps.length;
  if (n === 0) return [];

  const cibleCarteVerticale = Math.round(n * 0.08);
  let cibleCarte = format === "horizontal" ? Math.round(n * 0.22) : cibleCarteVerticale;
  if (format === "horizontal") cibleCarte = Math.max(cibleCarte, cibleCarteVerticale + 1);

  let cibleZoom = format === "vertical" ? Math.round(n * 0.32) : Math.round(n * 0.12);
  if (format === "vertical") cibleZoom = Math.max(cibleZoom, Math.round(n * 0.12) + 1, 1);

  const cartes = choisirCartes(temps, cibleCarte);
  const zooms = new Set(indicesEspaces(n, cibleZoom, cartes));

  let rangPlan = 0;
  const evenements: EvenementRythme[] = [];
  for (let i = 0; i < n; i++) {
    const tMs = temps[i]!;
    let type: TypeEvenement;
    let force: ForceEvenement;
    if (cartes.has(i)) {
      type = "carte-plein-ecran";
      force = 3;
    } else if (zooms.has(i)) {
      type = "zoom-impact";
      force = 2;
    } else {
      const rang = (i * 7 + 3) % 13;
      if (rang === 4) {
        type = "pastille";
        force = 1;
      } else if (rang === 9) {
        type = "effet-texte";
        force = 2;
      } else {
        type = rangPlan % 2 === 0 ? "plan-large" : "plan-serre";
        force = 1;
        rangPlan += 1;
      }
    }
    evenements.push({ tMs, dureeMs: dureeEvenement(type, i, format, dureeVideoMs, tMs), type, force });
  }
  return evenements;
}

/** Découpe la vidéo en plans contigus de durées irrégulières autour de la médiane visée. */
function construirePlans(dureeMs: number, medianeMs: number, maxMs: number): PlanRythme[] {
  const duree = Math.max(1, Math.round(dureeMs));
  const nb = Math.max(1, Math.min(5000, Math.round(duree / Math.max(1, medianeMs))));
  if (nb === 1) return [{ debutMs: 0, finMs: duree }];

  const poids: number[] = [];
  let total = 0;
  for (let i = 0; i < nb; i++) {
    const p = POIDS_PLANS[i % POIDS_PLANS.length]!;
    poids.push(p);
    total += p;
  }

  const plans: PlanRythme[] = [];
  let debut = 0;
  let cumul = 0;
  for (let i = 0; i < nb; i++) {
    cumul += poids[i]!;
    let fin: number;
    if (i === nb - 1) {
      fin = duree;
    } else {
      const cible = Math.round((duree * cumul) / total);
      const reste = nb - 1 - i;
      fin = Math.min(duree - reste, Math.max(debut + 1, cible), debut + maxMs);
      if (fin <= debut) fin = debut + 1;
    }
    plans.push({ debutMs: debut, finMs: fin });
    debut = fin;
  }

  // Jamais deux plans de même durée d'affilée (quelques passes suffisent : l'écart introduit est fixe).
  for (let passe = 0; passe < 6; passe++) {
    let corrige = false;
    for (let i = 1; i < plans.length; i++) {
      const precedent = plans[i - 1]!;
      const courant = plans[i]!;
      const dureePrecedente = precedent.finMs - precedent.debutMs;
      const dureeCourante = courant.finMs - courant.debutMs;
      if (dureePrecedente !== dureeCourante) continue;
      const delta = Math.min(137, dureeCourante - 1, maxMs - dureePrecedente);
      if (delta > 0) {
        precedent.finMs += delta;
        courant.debutMs += delta;
      } else {
        const deltaInverse = Math.min(137, dureePrecedente - 1, maxMs - dureeCourante);
        if (deltaInverse > 0) {
          precedent.finMs -= deltaInverse;
          courant.debutMs -= deltaInverse;
        }
      }
      corrige = true;
    }
    if (!corrige) break;
  }
  return plans;
}

/**
 * Planifie le rythme d'une vidéo. Fonction pure et déterministe : deux appels identiques rendent le même résultat.
 * Ne lève jamais. Durée <= 0, NaN ou infinie : aucun événement, aucun plan, réserve « À vérifier ».
 */
export function planifierRythme(entree: EntreeRythme): SortieRythme {
  const brute = (entree ?? {}) as Partial<EntreeRythme>;
  const niveau =
    niveauDemande(brute.niveau) ??
    niveauParDefaut(typeof brute.generateur === "string" ? brute.generateur : "");
  const dureeBrute =
    typeof brute.dureeMs === "number" && Number.isFinite(brute.dureeMs) ? brute.dureeMs : Number.NaN;

  if (!(dureeBrute > 0)) {
    return {
      niveau,
      evenements: [],
      plans: [],
      reserves: ["À vérifier : durée de vidéo nulle ou illisible, rythme non planifiable"],
    };
  }
  if (dureeBrute > DUREE_MAX_MS) {
    return {
      niveau,
      evenements: [],
      plans: [],
      reserves: ["À vérifier : durée supérieure à 5 min, rythme non planifiable"],
    };
  }

  const dureeMs = Math.max(1, Math.round(dureeBrute));
  const format: FormatRythme = brute.format === "vertical" ? "vertical" : "horizontal";
  const reglage = NIVEAUX[niveau];
  const maxT = Math.max(0, dureeMs - MARGE_FIN_MS - 1);
  const reserves: string[] = [];

  let temps = placerInstants(dureeMs, niveau)
    .filter((t) => Number.isFinite(t))
    .map((t) => borne(Math.round(t), 0, maxT))
    .sort((a, b) => a - b);
  temps = [...new Set(temps)];

  if (Array.isArray(brute.motsMs) && brute.motsMs.length > 0) {
    const calage = calerSurMots(temps, brute.motsMs, maxT);
    temps = calage.temps;
    if (calage.ecartes > 0) {
      reserves.push(
        `À vérifier : ${calage.ecartes} événement(s) sans mot à moins de ${ECART_MOT_MAX_MS} ms, écarté(s)`,
      );
    }
  }

  return {
    niveau,
    evenements: attribuer(temps, format, dureeMs),
    plans: construirePlans(dureeMs, reglage.dureePlanMedianeMs, reglage.planMaxMs),
    reserves,
  };
}
