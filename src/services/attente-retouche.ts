/** D-25b : les retouches face caméra terminées des 30 derniers jours, résumées en une phrase. */
import "server-only";
import { attenteHabituelle } from "@/domaine/attente-retouche";
import { ID_MOTEUR_FACECAM } from "@/moteurs/montage-facecam";
import { ID_MOTEUR_FACECAM_ANIMEE } from "@/moteurs/montage-facecam-animee";
import { depots } from "./_commun";

const FENETRE_MS = 30 * 86_400_000;
const MOTEURS = new Set<string>([ID_MOTEUR_FACECAM, ID_MOTEUR_FACECAM_ANIMEE]);

export async function lireAttenteRetouche(maintenantMs = Date.now()): Promise<string | null> {
  const travaux = await depots().travaux.lister(
    (t) => t.type === "retouche" && t.statut === "termine" && MOTEURS.has(t.fournisseurUtilise) && Date.parse(t.termineLe ?? "") >= maintenantMs - FENETRE_MS,
  );
  return attenteHabituelle(travaux);
}

/** La version de script d'une vidéo (une vidéo « déjà filmée » n'en a pas) : les captures s'ajoutent sous elle. */
export async function versionDeScript(videoId: string): Promise<string | undefined> {
  return (await depots().videos.obtenir(videoId))?.varianteId;
}
