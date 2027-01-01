/** Seule façon de lire un réglage inscrit au registre du face caméra (`src/domaine/facecam-reglages.ts`). */
import "server-only";
import { reglageAllume, trouverReglageFacecam } from "@/domaine/facecam-reglages";
import { lireParametre } from "./_commun";

/**
 * Interrupteur neuf : un booléen, éteint s'il est absent ou illisible. Donnée et réglage existant : la valeur brute, ou le
 * défaut du registre si elle est absente. Clé hors registre : erreur.
 */
export async function lireReglageFacecam<T = unknown>(cle: string): Promise<T> {
  const r = trouverReglageFacecam(cle);
  if (!r) throw new Error(`Réglage face caméra inconnu : « ${cle} » (à inscrire dans src/domaine/facecam-reglages.ts).`);
  // Copie : un appelant ne peut pas modifier le défaut du registre.
  const defaut = structuredClone(r.defaut);
  if (r.existant || r.genre === "donnee") return lireParametre<unknown>(cle, defaut) as Promise<T>;
  try {
    return reglageAllume(await lireParametre<unknown>(cle, defaut)) as T;
  } catch {
    return false as T;
  }
}
