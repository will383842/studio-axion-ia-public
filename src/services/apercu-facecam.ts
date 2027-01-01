/** X-22b : un aperçu (version de statut `maquette`) ne sort jamais du studio. Toujours active, aucun réglage. */
import "server-only";
import type { Id } from "@/domaine/types";
import { depots, ErreurStudio } from "./_commun";

/** Version absente ou introuvable (vidéos anciennes ou importées) : `false`, l'appelant garde son comportement. */
export async function estApercu(versionId: Id | null | undefined): Promise<boolean> {
  if (!versionId) return false;
  return (await depots().versions.obtenir(versionId))?.statut === "maquette";
}

export async function exigerVersionFinale(versionId: Id): Promise<void> {
  if (await estApercu(versionId)) throw new ErreurStudio("APERCU_SEULEMENT", "C'est un aperçu, pas la vidéo finale.");
}
