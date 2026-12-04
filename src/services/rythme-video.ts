/**
 * LECTURE DU RÉGLAGE `rythmeVideo.<générateur>` — fiche 07 du plan des effets V4.
 *
 * SEUL endroit du Studio qui lit ces clés en base. ALLUMÉ par défaut (Williams, 02/12 : allumer les effets de rythme
 * branchés et gratuits) : le défaut passé à la lecture est `true`, et c'est la brique pure (`briques/rythme-video/reglage.ts`)
 * qui décide — seul `true` exact ou `{ actif: true }` allume ; une valeur `false` écrite en base ÉTEINT le générateur.
 * Une lecture en échec vaut « éteint » : ce service ne lève jamais.
 *
 * AUCUN GÉNÉRATEUR N'EST BRANCHÉ : rien n'appelle `lireReglageRythme` en production ; ce service existe pour la fiche
 * suivante du plan. Aucun appel payant, aucun rendu, aucun réseau, aucune écriture.
 *
 * La clé est écrite ici EN GABARIT (`rythmeVideo.${generateur}`) plutôt que par `cleReglageRythme` : le filet de
 * l'inventaire des interrupteurs (`tests/usine/interrupteurs-inventaire.test.ts`) ne reconnaît que les clés littérales
 * et les gabarits à préfixe littéral — c'est ce gabarit qui porte la ligne `rythmeVideo.*` de la table. Le test
 * `tests/briques/rythme-video/reglage.test.ts` vérifie que ce gabarit rend EXACTEMENT `cleReglageRythme(generateur)`,
 * pour les neuf générateurs.
 */
import "server-only";
import { reglageRythme, type ReglageRythme } from "@/briques/rythme-video/reglage";
import { lireParametre } from "./_commun";

/**
 * Réglage du rythme d'un générateur : `{}` (allumé sans niveau), `{ niveau }` (allumé avec son niveau), ou `null`
 * quand l'interrupteur est éteint en base (`false`) ou quand la lecture échoue.
 */
export async function lireReglageRythme(generateur: string): Promise<ReglageRythme | null> {
  // Le lecteur n'a rien à recevoir : la clé est celle que la brique demande (`cleReglageRythme`), la même que ce gabarit.
  const lire = () => lireParametre<unknown>(`rythmeVideo.${generateur}`, true);
  return reglageRythme(lire, generateur);
}
