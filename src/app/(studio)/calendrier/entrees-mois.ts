/**
 * D8 · les entrées de la vue Mois : une par publication du mois, construites par `entreeDepuisPublication` (comme la semaine et le jour),
 * donc avec `replanifiable` ou `raisonFixe` (et l'élargissement de D7 pour une rapatriée programmée par le Studio) et le repère de compte (D3).
 * Pure : aucune lecture, aucune écriture. Les simulations (essais) n'y sont pas : ce ne sont pas des publications.
 */
import { entreeDepuisPublication, type EntreeApercu, type PublicationApercu } from "@/components/calendrier/apercu-reseau";
import type { CanalRepere } from "@/components/calendrier/comptes-calendrier";

export function entreesDuMois(
  calendrier: readonly { jour: string; publications: readonly PublicationApercu[] }[],
  plage: { jours: readonly string[] },
  maintenant: Date | number,
  canaux?: readonly CanalRepere[],
): EntreeApercu[] {
  const jours = new Set(plage.jours);
  const instant = new Date(maintenant);
  return calendrier
    .filter((j) => jours.has(j.jour))
    .flatMap((j) =>
      j.publications
        .filter((p) => p.via !== "simulation")
        .flatMap((p) => {
          // Une publication à la date illisible n'a pas de puce (le repère du jour la compte déjà) : jamais d'écran cassé pour elle.
          try {
            return [entreeDepuisPublication(p, instant, canaux)];
          } catch {
            return [];
          }
        }),
    )
    .filter((e) => jours.has(e.jour));
}
