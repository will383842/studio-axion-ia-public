/**
 * Réglage « Retouche de la prise » (facecamAnimee.ameliorerPrise) : éteint par défaut, seul le booléen exact `true` allume.
 * Clé importée de facecam-animee.ts (jamais recopiée). Serveur seulement, aucun appel payant.
 * La chaîne lit la même clé avec la même règle : un `"true"` ou un `1` reste éteint.
 */
import "server-only";
import { ecrireParametre, lireParametre } from "./_commun";
import { PARAM_AMELIORER_PRISE_FA } from "./facecam-animee";

export async function lireRetouchePriseActive(): Promise<boolean> {
  try {
    return (await lireParametre<unknown>(PARAM_AMELIORER_PRISE_FA, false)) === true;
  } catch {
    return false;
  }
}

export async function ecrireRetouchePriseActive(valeur: boolean): Promise<void> {
  if (valeur !== true && valeur !== false) throw new TypeError("facecamAnimee.ameliorerPrise : un booléen est attendu.");
  await ecrireParametre(PARAM_AMELIORER_PRISE_FA, valeur);
}
