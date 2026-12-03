import type { IdReseau } from "@/domaine/types";
import { RESEAUX_CALENDRIER } from "./BarreFiltres";

/**
 * Réseaux allumés d'après ?reseaux=a,b (absent : tous ; vide ou inconnu : aucun). Toujours dans l'ordre de la maquette.
 * Les Shorts suivent YouTube (une seule pastille). Aucune règle de compatibilité : un lien sans Pinterest masque Pinterest.
 */
export function lireReseaux(brut: string | string[] | undefined): IdReseau[] {
  if (brut === undefined) return [...RESEAUX_CALENDRIER];
  const demandes = new Set((Array.isArray(brut) ? brut.join(",") : brut).split(","));
  const avecYoutube = demandes.has("youtube");
  return RESEAUX_CALENDRIER.filter((r) => (r === "youtube-shorts" ? avecYoutube : demandes.has(r)));
}
