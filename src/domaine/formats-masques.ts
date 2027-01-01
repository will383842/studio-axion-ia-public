/**
 * FORMATS MASQUÉS (fiche A-14a). PUR : importable côté client et serveur.
 * Masquer n'est pas interdire : seules les PROPOSITIONS de création sont filtrées. Toute adresse directe, toute vidéo,
 * tout modèle et tout script déjà faits continuent de s'ouvrir.
 */
import { trouverFormat } from "@/formats";

/** L'outil principal : jamais retiré. */
export const JAMAIS_MASQUES: readonly string[] = ["facecam"];

/** Format des idées sans format utilisable (le premier format actif d'aujourd'hui, enfin nommé). */
export const FORMAT_DES_IDEES = "avocat";

/** Formats dont l'écran de création a un remplaçant (jamais un format qu'on peut masquer à son tour). */
const REMPLACANTS: Readonly<Record<string, string>> = { "facecam-animee": "/nouvelle/facecam" };

/** Où mène l'écran de création d'un format masqué qui a un remplaçant. null : il garde son écran. */
export function remplacantDuFormat(formatId: string, masques: readonly string[]): string | null {
  return masques.includes(formatId) && Object.hasOwn(REMPLACANTS, formatId) ? REMPLACANTS[formatId] : null;
}

/** Réglage `formats.masques` lu avec prudence : formats connus, sans doublon ; toute autre valeur donne une liste vide. */
export function lireFormatsMasques(brut: unknown): string[] {
  if (!Array.isArray(brut)) return [];
  const connus = brut.filter((x): x is string => typeof x === "string" && !!trouverFormat(x) && !JAMAIS_MASQUES.includes(x));
  return [...new Set(connus)];
}

/** Format où ouvrir une idée : le suggéré s'il est actif et proposé, sinon le format des idées, sinon la face caméra. */
export function formatPourIdee(suggere: string | undefined, masques: readonly string[]): string {
  if (suggere && trouverFormat(suggere)?.statut === "actif" && !masques.includes(suggere)) return suggere;
  return masques.includes(FORMAT_DES_IDEES) ? JAMAIS_MASQUES[0] : FORMAT_DES_IDEES;
}
