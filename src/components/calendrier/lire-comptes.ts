/** Lecture de ?comptes=marque,personne (valeurs inconnues ignorées, ordre fixe), sur le modèle de `lire-reseaux.ts`. Sans "use client" : la page serveur l'appelle. */
import { repereDe, type CanalRepere } from "./comptes-calendrier";

export type FamilleFiltrable = "marque" | "personne";
const FAMILLES: readonly FamilleFiltrable[] = ["marque", "personne"];

export function lireComptes(brut: string | string[] | undefined): FamilleFiltrable[] {
  if (brut === undefined) return [];
  const demandes = new Set((Array.isArray(brut) ? brut.join(",") : brut).split(",").map((v) => v.trim()));
  return FAMILLES.filter((f) => demandes.has(f));
}

/** Noms affichés sur les puces, lus dans les canaux enregistrés (le premier compte de chaque famille). */
export function nomsDesComptes(canaux: readonly CanalRepere[]): Partial<Record<FamilleFiltrable, string>> {
  const noms: Partial<Record<FamilleFiltrable, string>> = {};
  for (const c of canaux) {
    const r = repereDe(c.id, canaux);
    if (r && (r.famille === "marque" || r.famille === "personne") && noms[r.famille] === undefined) noms[r.famille] = r.nomComplet;
  }
  return noms;
}
