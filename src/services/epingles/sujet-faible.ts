/**
 * Lecture du réglage `epingles.sujetFaible` (liste tenue hors dépôt) : `{ aVerifier: string[], gardees: string[] }`.
 * Partagée par le rattrapage et la comparaison quotidienne. Réglage absent ou mal formé : deux ensembles vides.
 */
import "server-only";
import { lireParametre } from "../_commun";

export const PARAM_SUJET_FAIBLE = "epingles.sujetFaible";

/** Pas de `.catch` : si la lecture du réglage échoue, l'erreur remonte et rien ne part (sinon « à vérifier » et « gardées » partiraient comme éligibles). */
export async function lireSujetFaible(): Promise<{ aVerifier: Set<string>; gardees: Set<string> }> {
  const v = await lireParametre<{ aVerifier?: unknown; gardees?: unknown } | null>(PARAM_SUJET_FAIBLE, null);
  const liste = (x: unknown) => new Set(Array.isArray(x) ? x.filter((i): i is string => typeof i === "string") : []);
  return { aVerifier: liste(v?.aVerifier), gardees: liste(v?.gardees) };
}
