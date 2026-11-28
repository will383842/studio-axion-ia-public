/**
 * INSERTION D'UNE ÉPINGLE AU MILIEU (I1a, PUR) : la cible va au jour J (heure gardée) ; les épingles mobiles qui gênent sont poussées de jour en jour, heure gardée, avec les règles du planificateur (planifierEpingles). Les épingles non mobiles ne bougent jamais. Rien n'est écrit ici.
 */
import { planifierEpingles, type CreneauOccupe } from "./planification";

export const INSERTION_DEPLACEMENTS_MAX = 60;

export interface CreneauEpingle {
  id: string;
  jour: string; /* AAAA-MM-JJ Paris */
  heure: string; /* HH:MM Paris */
  tableau: string;
  lien?: string;
  mobile: boolean;
}

export interface EntreeInsertion {
  cibleId: string;
  jour: string;
  creneaux: readonly CreneauEpingle[]; /* tous les créneaux Pinterest du compte, cible comprise */
  maintenant: number;
  espacementLienJours?: number;
}

export interface Deplacement {
  id: string;
  ancienJour: string;
  nouveauJour: string;
}

export type ResultatInsertion = { ok: true; deplacements: Deplacement[] } | { ok: false; raison: string };

/** Jour « AAAA-MM-JJ » valide : forme attendue ET date réelle (rejette « 2026-02-30 »). */
function jourValide(jour: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) return false;
  const [a, m, j] = jour.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}

/** « AAAA-MM-JJ » → « JJ/MM » pour les messages (aucune dépendance à la locale). */
function jourAffiche(jour: string): string {
  return `${jour.slice(8, 10)}/${jour.slice(5, 7)}`;
}

/** Comparaison de chaînes indépendante de la locale (jours, heures et identifiants sont déterministes). */
function comparer(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function versOccupe(c: CreneauEpingle): CreneauOccupe {
  return { jour: c.jour, heure: c.heure, tableau: c.tableau, lien: c.lien };
}

/**
 * Réutilise `planifierEpingles` pour placer UNE épingle à heure fixe, à partir de `jourDepart`.
 * Rend le jour retenu, ou `null` si aucun placement n'est trouvé.
 */
function placer(c: CreneauEpingle, jourDepart: string, occupes: readonly CreneauOccupe[], e: EntreeInsertion): string | null {
  const r = planifierEpingles({
    epingles: [{ cle: c.id, tableau: c.tableau, lien: c.lien }],
    jourDepart,
    heures: [c.heure],
    occupes,
    maintenant: e.maintenant,
    espacementLienJours: e.espacementLienJours,
  });
  return r.planning[0]?.jour ?? null;
}

export function planifierInsertion(e: EntreeInsertion): ResultatInsertion {
  const cible = e.creneaux.find((c) => c.id === e.cibleId);
  if (!cible) return { ok: false, raison: "Épingle introuvable dans le calendrier de ce compte." };
  if (!cible.mobile) return { ok: false, raison: "Cette épingle est déjà confiée au diffuseur : elle ne se déplace pas ici." };
  if (!jourValide(e.jour)) return { ok: false, raison: "Jour invalide (AAAA-MM-JJ attendu)." };
  if (cible.jour === e.jour) return { ok: true, deplacements: [] };

  // Fixes : tout ce qui n'est pas la cible et ne peut pas bouger (non mobile, ou déjà avant J).
  const fixes: CreneauOccupe[] = e.creneaux
    .filter((c) => c.id !== cible.id && (!c.mobile || c.jour < e.jour))
    .map(versOccupe);
  // Mobiles à pousser : hors cible et au jour J ou après, dans un ordre stable.
  const aPousser = e.creneaux
    .filter((c) => c.id !== cible.id && c.mobile && c.jour >= e.jour)
    .sort((a, b) => comparer(a.jour, b.jour) || comparer(a.heure, b.heure) || comparer(a.id, b.id));

  // 3. La cible doit se poser EXACTEMENT au jour J, à son heure.
  const jourCible = placer(cible, e.jour, fixes, e);
  if (jourCible !== e.jour) {
    return {
      ok: false,
      raison: `Le ${jourAffiche(e.jour)} n'a pas de place à ${cible.heure} pour cette épingle (publications déjà confiées au diffuseur, ou règles Pinterest) : choisissez un autre jour.`,
    };
  }
  const deplacements: Deplacement[] = [{ id: cible.id, ancienJour: cible.jour, nouveauJour: e.jour }];
  const occupes: CreneauOccupe[] = [...fixes, { jour: e.jour, heure: cible.heure, tableau: cible.tableau, lien: cible.lien }];

  // 4. Pousser chaque mobile gênant d'aussi peu de jours que nécessaire, heure gardée.
  for (const c of aPousser) {
    const jourRetenu = placer(c, c.jour, occupes, e);
    if (jourRetenu === null) {
      return { ok: false, raison: "Impossible de pousser les épingles suivantes sans sortir du calendrier : choisissez un autre jour." };
    }
    if (jourRetenu !== c.jour) deplacements.push({ id: c.id, ancienJour: c.jour, nouveauJour: jourRetenu });
    occupes.push({ jour: jourRetenu, heure: c.heure, tableau: c.tableau, lien: c.lien });
  }

  // 5. Trop de déplacements : l'insertion n'est pas raisonnable.
  if (deplacements.length > INSERTION_DEPLACEMENTS_MAX) {
    return { ok: false, raison: `Trop d'épingles à pousser (${deplacements.length}) : choisissez un jour plus lointain.` };
  }
  return { ok: true, deplacements };
}
