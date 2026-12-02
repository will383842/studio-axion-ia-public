/**
 * Choix d'une LUT pour une vidéo parmi celles validées : au hasard DÉTERMINISTE (même graine = même choix), en évitant
 * la dernière LUT de l'historique quand une autre existe. PUR : aucun état, aucune horloge.
 * Rien ne l'appelle : le profil du chantier 1 la branchera.
 */
import { hasard } from "../courbes";

/**
 * Rend une LUT de `validees`, ou `null` si aucune n'est validée. `historique` (le plus récent en dernier) sert
 * seulement à écarter la dernière employée quand il reste un autre choix ; une seule LUT validée peut donc revenir.
 */
export function choisirLut(validees: readonly string[], historique: readonly string[], graine: number): string | null {
  if (validees.length === 0) return null;
  const derniere = historique.at(-1);
  const candidates = derniere !== undefined && validees.length > 1 ? validees.filter((lut) => lut !== derniere) : validees;
  const liste = candidates.length > 0 ? candidates : validees;
  return liste[Math.floor(hasard(graine) * liste.length)] ?? null;
}
