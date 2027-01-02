/** Seule façon de lire un réglage inscrit au registre du face caméra (`src/domaine/facecam-reglages.ts`). */
import "server-only";
import { estReservee, raisonRefusAllumage } from "@/domaine/facecam-allumage";
import { reglageAllume, trouverReglageFacecam } from "@/domaine/facecam-reglages";
import { ecrireParametre, ErreurStudio, lireParametre } from "./_commun";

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

/**
 * La porte de l'écran et du chat : une clé réservée ne s'y allume jamais (éteindre reste permis). Les autres clés sont
 * écrites telles quelles : le reste de l'ordre d'allumage (preuves, capacités) ne se juge pas d'ici.
 */
export async function ecrireReglageFacecam(cle: string, valeur: unknown, par: "ecran" | "chat" = "ecran"): Promise<void> {
  if (estReservee(cle)) {
    const etat = { valeurs: { [cle]: await lireParametre<unknown>(cle, null) }, capacites: [], preuves: [], valides: [] };
    const refus = raisonRefusAllumage([{ cle, valeur }], etat, par);
    if (refus) throw new ErreurStudio("REGLAGE_RESERVE", refus);
  }
  await ecrireParametre(cle, valeur);
}
