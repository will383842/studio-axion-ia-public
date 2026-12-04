/**
 * Planning d'un lot d'épingles (PUR, horloge passée en paramètre) : heures lues dans la cadence, jours exclus,
 * créneaux occupés sautés (même compte, tous tableaux), jamais à moins de 3 h de « maintenant », tourniquet des tableaux.
 *
 * Règles Pinterest appliquées en dur pendant le placement (pas seulement en avertissement) :
 *  - au plus EPINGLES_PAR_JOUR_MAX épingles par jour et par compte (créneaux déjà occupés compris) ;
 *  - au moins ECART_MIN_EPINGLES_MINUTES minutes d'écart entre deux épingles du compte (occupées ou placées, tous jours) ;
 *  - même lien : au moins ESPACEMENT_MEME_LIEN_JOURS jours d'écart (réglable de 3 à 7) ; exception : au plus
 *    MEME_LIEN_PAR_JOUR_MAX épingles du même lien le même jour, alors sur des tableaux différents.
 *  - variété par jour et par compte (décision de Will) : au plus PHOTOS_WILL_PAR_JOUR_MAX épingle « photo-will » (photo de
 *    Will, référencée par identifiant : aucun média dans le dépôt) et au plus FORMATIONS_VILLE_PAR_JOUR_MAX « formation-ville » ;
 *    le reste (« autre ») n'a pas de plafond propre. Quand un jour n'a pas encore de photo de Will, une épingle photo-will
 *    restante passe en premier (une photo par jour dès que le lot en contient assez).
 * L'écart de cadence (`ecartMinH`) reste un simple avertissement via `verifierEspacement`.
 */
import { REGLES_PAR_DEFAUT, verifierEspacement, type PostPlanifie } from "../cadence/verifier";
import { ajouterJoursParis, resoudreHeureParis } from "../../lib/horloge-paris";

export const MARGE_CREATION_EPINGLE_MS = 3 * 3_600_000;
export const EPINGLES_PAR_JOUR_MAX = 5;
export const ECART_MIN_EPINGLES_MINUTES = 120;
export const ESPACEMENT_MEME_LIEN_JOURS = 3;
export const ESPACEMENT_MEME_LIEN_JOURS_MAX = 7;
export const MEME_LIEN_PAR_JOUR_MAX = 2;
export const PHOTOS_WILL_PAR_JOUR_MAX = 1;
export const FORMATIONS_VILLE_PAR_JOUR_MAX = 1;
const JOURS_MAX = 400;
const MS_MINUTE = 60_000;
const MS_JOUR = 86_400_000;

/** Sujet de l'épingle pour la variété du jour ; absent = « autre ». */
export type GenreEpingle = "photo-will" | "formation-ville" | "autre";

export interface EpinglePlanifiable {
  cle: string;
  /** Genre pour les plafonds de variété par jour ; absent = « autre » (aucun plafond). */
  genre?: GenreEpingle;
  tableau: string;
  /** Lien de l'épingle (règle de répétition Pinterest) ; absent = aucune contrainte de lien. */
  lien?: string;
}
export interface CreneauOccupe {
  jour: string;
  /** Genre du créneau déjà pris ; absent = « autre ». */
  genre?: GenreEpingle;
  heure: string;
  /** Tableau du créneau déjà pris (règle « même lien, même tableau ») ; absent = traité comme identique (prudence). */
  tableau?: string;
  /** Lien du créneau déjà pris ; absent = aucune contrainte de lien. */
  lien?: string;
}
export interface EntreePlanification {
  epingles: readonly EpinglePlanifiable[];
  /** AAAA-MM-JJ (Paris), premier jour possible. */
  jourDepart: string;
  /** HH:MM (Paris), lues dans la cadence Pinterest et modifiables pour ce lot. */
  heures: readonly string[];
  /** Jours AAAA-MM-JJ où rien n'est posé. */
  joursExclus?: readonly string[];
  alternerTableaux?: boolean;
  /** Créneaux déjà pris par ce compte. */
  occupes?: readonly CreneauOccupe[];
  /** Instant courant, en millisecondes. */
  maintenant: number;
  /** Écart conseillé entre deux épingles, en minutes (cadence). */
  ecartMinMinutes?: number;
  /** Espacement « même lien » en jours, borné à [3, 7] ; absent ou invalide → 3. */
  espacementLienJours?: number;
}
export interface Placement {
  cle: string;
  tableau: string;
  jour: string;
  heure: string;
  instant: string;
}
export interface ResultatPlanification {
  planning: Placement[];
  avertissements: string[];
}

/** Tourniquet : une épingle de chaque tableau à tour de rôle, l'ordre du fichier gardé dans chaque tableau. */
export function alterner<T extends { tableau: string }>(liste: readonly T[]): T[] {
  const files = new Map<string, T[]>();
  for (const e of liste) files.set(e.tableau, [...(files.get(e.tableau) ?? []), e]);
  const sortie: T[] = [];
  while (sortie.length < liste.length) for (const f of files.values()) if (f.length) sortie.push(f.shift()!);
  return sortie;
}

/** Lien normalisé (`.trim()`), vide si absent ou blanc. */
function lienDe(x: { lien?: string }): string {
  return (x.lien ?? "").trim();
}

/** Espacement « même lien » retenu : absent ou invalide → 3, borné à [3, 7]. */
function espacementLienRetenu(valeur?: number): number {
  const brut = typeof valeur === "number" && Number.isFinite(valeur) ? Math.round(valeur) : ESPACEMENT_MEME_LIEN_JOURS;
  return Math.min(Math.max(brut, ESPACEMENT_MEME_LIEN_JOURS), ESPACEMENT_MEME_LIEN_JOURS_MAX);
}

/** Écart calendaire en jours (valeur absolue) entre deux jours « AAAA-MM-JJ ». */
function ecartEnJours(a: string, b: string): number {
  return Math.round(Math.abs(Date.parse(b) - Date.parse(a)) / MS_JOUR);
}

export function planifierEpingles(e: EntreePlanification): ResultatPlanification {
  const avertissements: string[] = [];
  const heures = [...new Set(e.heures)].sort();
  if (!heures.length) return { planning: [], avertissements: ["Aucune heure de publication : rien n'est planifié."] };
  const exclus = new Set(e.joursExclus ?? []);
  const occupes = e.occupes ?? [];
  const espacement = espacementLienRetenu(e.espacementLienJours);
  const occupesJourHeure = new Set(occupes.map((o) => `${o.jour} ${o.heure}`));
  const instantsOccupes = occupes.map((o) => Date.parse(resoudreHeureParis(o.jour, o.heure).instant));
  const ordre = e.alternerTableaux ? alterner(e.epingles) : [...e.epingles];
  const lienParCle = new Map<string, string>();
  for (const p of ordre) {
    const lien = lienDe(p);
    if (lien) lienParCle.set(p.cle, lien);
  }
  const restantes = [...ordre];
  const planning: Placement[] = [];
  // Table lien -> créneaux pris ({jour, tableau}) : construite UNE fois sur les occupés, complétée à chaque placement.
  const prisParLien = new Map<string, { jour: string; tableau?: string }[]>();
  const noterPris = (lien: string, jour: string, tableau?: string) => {
    if (!lien) return;
    const liste = prisParLien.get(lien);
    if (liste) liste.push({ jour, tableau });
    else prisParLien.set(lien, [{ jour, tableau }]);
  };
  for (const o of occupes) noterPris(lienDe(o), o.jour, o.tableau);

  /** La règle du lien est-elle respectée pour l'épingle `p` posée le `jour` donné (occupés + déjà placées) ? */
  const respecteLien = (p: EpinglePlanifiable, jour: string): boolean => {
    const memes = prisParLien.get(lienDe(p));
    if (!memes) return true;
    const memeJour = memes.filter((m) => m.jour === jour);
    if (memeJour.length >= MEME_LIEN_PAR_JOUR_MAX) return false;
    if (memeJour.some((m) => !m.tableau || m.tableau === p.tableau)) return false;
    return memes.every((m) => m.jour === jour || ecartEnJours(m.jour, jour) >= espacement);
  };

  const genreParCle = new Map(ordre.map((p) => [p.cle, p.genre ?? "autre"] as const));
  /** Nombre d'épingles d'un genre déjà posées ce jour (occupés + placées). */
  const nbGenreJour = (jour: string, genre: GenreEpingle): number =>
    occupes.filter((o) => o.jour === jour && o.genre === genre).length + planning.filter((p) => p.jour === jour && genreParCle.get(p.cle) === genre).length;
  /** Le plafond de variété du jour permet-il cette épingle ? */
  const respecteVariete = (p: EpinglePlanifiable, jour: string): boolean =>
    (p.genre !== "photo-will" || nbGenreJour(jour, "photo-will") < PHOTOS_WILL_PAR_JOUR_MAX) &&
    (p.genre !== "formation-ville" || nbGenreJour(jour, "formation-ville") < FORMATIONS_VILLE_PAR_JOUR_MAX);

  let jour = e.jourDepart;
  for (let n = 0; n < JOURS_MAX && restantes.length > 0; n++, jour = ajouterJoursParis(jour, 1)) {
    if (exclus.has(jour)) continue;
    const occupesJour = occupes.filter((o) => o.jour === jour).length;
    for (const heure of heures) {
      if (restantes.length === 0) break;
      if (occupesJour + planning.filter((p) => p.jour === jour).length >= EPINGLES_PAR_JOUR_MAX) break;
      if (occupesJourHeure.has(`${jour} ${heure}`)) continue;
      const r = resoudreHeureParis(jour, heure);
      const t = Date.parse(r.instant);
      if (t < e.maintenant + MARGE_CREATION_EPINGLE_MS) continue;
      const tropProche =
        instantsOccupes.some((b) => Math.abs(t - b) < ECART_MIN_EPINGLES_MINUTES * MS_MINUTE) ||
        planning.some((p) => Math.abs(t - Date.parse(p.instant)) < ECART_MIN_EPINGLES_MINUTES * MS_MINUTE);
      if (tropProche) continue;
      const permis = (p: EpinglePlanifiable) => respecteLien(p, jour) && respecteVariete(p, jour);
      const iPhoto = nbGenreJour(jour, "photo-will") === 0 ? restantes.findIndex((p) => p.genre === "photo-will" && permis(p)) : -1;
      const i = iPhoto !== -1 ? iPhoto : restantes.findIndex(permis);
      if (i === -1) continue;
      const [p] = restantes.splice(i, 1);
      if (r.avertissement) avertissements.push(r.avertissement);
      planning.push({ cle: p.cle, tableau: p.tableau, jour, heure, instant: r.instant });
      noterPris(lienDe(p), jour, p.tableau);
    }
  }
  if (restantes.length > 0) avertissements.push(`${restantes.length} épingle(s) sans créneau : le calendrier est trop chargé sur la période.`);
  const posts: PostPlanifie[] = planning.map((p) => ({ id: p.cle, reseau: "pinterest", jour: p.jour, heure: p.heure, pilier: lienParCle.get(p.cle) ?? p.cle, cible: p.tableau }));
  const regles = { ...REGLES_PAR_DEFAUT, ecartMinH: (e.ecartMinMinutes ?? 210) / 60, quotaParJour: Math.min(Math.max(heures.length, 1), EPINGLES_PAR_JOUR_MAX), repetitionJours: espacement };
  for (const c of verifierEspacement(posts, regles)) if (c.code === "ecart" || c.code === "repetition") avertissements.push(c.message);
  return { planning, avertissements };
}
