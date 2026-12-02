// Registre « mot à commenter par publication » (T10 PR2) : fonctions PURES sur les publications du calendrier.
// Aucun appel réseau, aucun interrupteur, aucune écriture : on LIT les publications et on en tire la correspondance
// mot ↔ publication ↔ guide. Rien n'est envoyé ici (la réponse privée viendra d'une PR ultérieure).
import type { IdReseau, Publication } from "../types";
import { reseauSite, type ReseauSite } from "./cibles-contrat";
import { motAdmissible } from "./mot-publication";
import { normaliserMot } from "./mot-normalise";

/** Les seuls champs lus : une `Publication` entière convient. */
export type PublicationMot = Pick<
  Publication,
  "id" | "reseau" | "statut" | "via" | "story" | "motCommentaire" | "guideId" | "retireeLe"
>;

/** Une ligne du registre : une publication ACTIVE portant un mot valide. */
export interface EntreeRegistreMot {
  readonly publicationId: string;
  readonly reseau: IdReseau;
  /** Réseau côté site (facebook, instagram…), ou null si le réseau n'en a pas. */
  readonly reseauSite: ReseauSite | null;
  /** Mot normalisé (MAJUSCULES, sans accents). */
  readonly mot: string;
  /** Guide visé par la publication, ou null s'il n'est pas renseigné. */
  readonly guideId: string | null;
}

/** Deux publications actives, même réseau, même mot, guides différents. */
export interface ConflitMot {
  readonly mot: string;
  readonly reseau: IdReseau;
  readonly publicationIds: readonly string[];
  /** Guides distincts en jeu (null = guide non renseigné), sans doublon, triés. */
  readonly guides: readonly (string | null)[];
}

/**
 * Une publication compte dans le registre si le mot a un sens sur son réseau (post Facebook/Instagram, pas une Story),
 * si elle n'est ni retirée chez le diffuseur, ni en échec, ni une simulation, et si son mot est valide.
 */
export function publicationActivePourMot(pub: PublicationMot): boolean {
  if (!motAdmissible(pub)) return false;
  if (pub.retireeLe) return false;
  if (pub.statut === "echec") return false;
  if (pub.via === "simulation") return false;
  return normaliserMot(pub.motCommentaire) !== null;
}

/** Les publications actives portant un mot, dans l'ordre reçu. Les autres sont ignorées sans erreur. */
export function listerMotsPublications(publications: readonly PublicationMot[]): EntreeRegistreMot[] {
  const sortie: EntreeRegistreMot[] = [];
  for (const p of publications) {
    if (!publicationActivePourMot(p)) continue;
    const mot = normaliserMot(p.motCommentaire);
    if (mot === null) continue;
    const guide = typeof p.guideId === "string" && p.guideId.trim() !== "" ? p.guideId.trim() : null;
    sortie.push({ publicationId: p.id, reseau: p.reseau, reseauSite: reseauSite(p.reseau), mot, guideId: guide });
  }
  return sortie;
}

/**
 * Recherche par mot, tolérante (casse, accents, ponctuation de bord : « guide ! » trouve GUIDE). Mot invalide → liste vide.
 * `reseau` (facultatif) restreint à un réseau.
 */
export function publicationsDuMot(
  publications: readonly PublicationMot[],
  mot: string,
  reseau?: IdReseau,
): EntreeRegistreMot[] {
  const m = normaliserMot(mot);
  if (m === null) return [];
  return listerMotsPublications(publications).filter((e) => e.mot === m && (reseau === undefined || e.reseau === reseau));
}

/** Conflits : même mot sur le même réseau, au moins deux publications actives, guides différents. Résultat trié (mot, réseau). */
export function detecterConflitsMots(publications: readonly PublicationMot[]): ConflitMot[] {
  const groupes = new Map<string, EntreeRegistreMot[]>();
  for (const e of listerMotsPublications(publications)) {
    const cle = `${e.reseau}\u0000${e.mot}`;
    const g = groupes.get(cle);
    if (g) g.push(e);
    else groupes.set(cle, [e]);
  }
  const conflits: ConflitMot[] = [];
  for (const g of groupes.values()) {
    const guides = [...new Set(g.map((e) => e.guideId))];
    if (g.length < 2 || guides.length < 2) continue;
    guides.sort((a, b) => (a === null ? -1 : b === null ? 1 : a.localeCompare(b)));
    conflits.push({ mot: g[0].mot, reseau: g[0].reseau, publicationIds: g.map((e) => e.publicationId), guides });
  }
  return conflits.sort((a, b) => a.mot.localeCompare(b.mot) || a.reseau.localeCompare(b.reseau));
}

/**
 * Pour l'écran d'aperçu : les mots (normalisés, sans doublon, triés) des publications actives, éventuellement d'un seul réseau.
 * Lecture seule : la liste ne dit rien de l'état d'envoi ni de la réponse automatique.
 */
export function motsPourApercu(publications: readonly PublicationMot[], reseau?: IdReseau): string[] {
  const mots = new Set<string>();
  for (const e of listerMotsPublications(publications)) if (reseau === undefined || e.reseau === reseau) mots.add(e.mot);
  return [...mots].sort();
}
