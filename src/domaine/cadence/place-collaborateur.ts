/**
 * PLACE HEBDOMADAIRE D'UNE PAGE DE COLLABORATEUR (fiche G2). PUR : aucune écriture, aucun réseau, aucune horloge système.
 *
 * Règle DURE : au plus UN créneau « collaborateur » par réseau et par semaine (lundi-dimanche, jours de Paris).
 * LinkedIn n'est jamais le week-end. L'heure est la première heure de cadence du compte.
 * Un créneau est « de source collaborateur » quand son identifiant commence par `collab-`.
 */
import { ajouterJoursParis } from "@/lib/horloge-paris";

export type ReseauCollaborateur = "linkedin" | "instagram" | "facebook";
export const PREFIXE_CRENEAU_COLLAB = "collab-";

/** Ce que la fonction lit d'un créneau occupé (forme commune avec `CreneauOccupe` du service des créneaux). */
export interface OccupeCollab {
  creneauId: string;
  reseau: string;
  /** AAAA-MM-JJ (jour de Paris). */
  jour: string;
}

export interface PlaceCollaborateur {
  jour: string;
  heure: string;
  /** Lundi de la semaine retenue. */
  lundiSemaine: string;
  /** Semaines entre la semaine de demain et la semaine retenue (0 : cette semaine). Sert à l'alerte de file. */
  semainesDAttente: number;
}

/** Garde-fou : jamais plus de 10 ans de semaines à parcourir. */
const SEMAINES_MAX = 520;

/** Jour de la semaine, 0 = dimanche … 6 = samedi, d'un jour « AAAA-MM-JJ ». */
function jourDeSemaine(jour: string): number {
  return new Date(`${jour}T12:00:00Z`).getUTCDay();
}

/** Lundi de la semaine (lundi-dimanche) qui contient ce jour. */
export function lundiDeLaSemaine(jour: string): string {
  return ajouterJoursParis(jour, -((jourDeSemaine(jour) + 6) % 7));
}

/**
 * Première semaine sans créneau « collaborateur » sur ce réseau, à partir de demain ; premier jour permis de cette
 * semaine à partir de demain. Lève si aucune heure de cadence n'est fournie : jamais une heure inventée.
 */
export function prochainePlaceSemaine(
  reseau: ReseauCollaborateur,
  occupes: readonly OccupeCollab[],
  options: { aujourdhui: string; heures: readonly string[] },
): PlaceCollaborateur {
  const heure = options.heures[0];
  if (!heure) throw new Error(`Aucune heure de cadence pour ${reseau}.`);
  const demain = ajouterJoursParis(options.aujourdhui, 1);
  const lundiDemain = lundiDeLaSemaine(demain);
  const semainesPrises = new Set(occupes.filter((o) => o.reseau === reseau && o.creneauId.startsWith(PREFIXE_CRENEAU_COLLAB)).map((o) => lundiDeLaSemaine(o.jour)));
  for (let i = 0; i < SEMAINES_MAX; i++) {
    const lundi = ajouterJoursParis(lundiDemain, 7 * i);
    if (semainesPrises.has(lundi)) continue;
    for (let k = 0; k < 7; k++) {
      const jour = ajouterJoursParis(lundi, k);
      if (jour < demain) continue;
      if (reseau === "linkedin" && (jourDeSemaine(jour) === 0 || jourDeSemaine(jour) === 6)) continue;
      return { jour, heure, lundiSemaine: lundi, semainesDAttente: i };
    }
  }
  throw new Error(`Aucune semaine libre pour ${reseau}.`);
}
