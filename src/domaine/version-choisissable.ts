/**
 * X-32 : la seule règle qui dit si une version peut devenir la version choisie d'une vidéo.
 * `null` = elle peut l'être.
 */
import type { VersionVideo } from "@/domaine/types";

// les fichiers ne sont pas regardés, volontairement
export function raisonDeRefus(version: Pick<VersionVideo, "statut">): string | null {
  if (version.statut === "en_fabrication") return "Cette version est encore en fabrication.";
  if (version.statut === "echec" || version.statut === "annulee") return "Cette version n'a pas été terminée.";
  if (version.statut === "maquette") return "C'est un aperçu, pas une version.";
  return null;
}
