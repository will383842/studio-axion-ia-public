/**
 * Compte rendu d'une version face caméra (fiche X-20) : calculé à la lecture, RIEN n'est enregistré (les anciennes
 * versions marchent aussi). Réglage `facecam.compteRendu`, éteint : rien. Serveur seulement.
 */
import "server-only";
import { compteRenduMontage, type CompteRendu } from "@/domaine/compte-rendu-montage";
import type { Id, VersionVideo } from "@/domaine/types";
import { depots } from "./_commun";
import { exigerSession } from "./auth";
import { lireReglageFacecam } from "./reglages-facecam";

/**
 * `cout` : la phrase du coût réel telle que « Votre vidéo » la dit (X-03, seul service qui l'écrit : vidéo finie,
 * aucune version en fabrication, panne = rien). Elle est reprise sans calcul.
 */
export async function compteRenduDeLaVersion(versionId: Id, cout: string | null = null): Promise<CompteRendu | null> {
  await exigerSession();
  if (!(await lireReglageFacecam<boolean>("facecam.compteRendu"))) return null;
  const version: VersionVideo | null | undefined = await depots().versions.obtenir(versionId);
  const projet = version?.projetMontage as Record<string, unknown> | undefined;
  if (!version || version.commande.formatId !== "facecam" || projet?.moteur !== "montage-facecam") return null;
  // Les effets réalistes ratés sont ceux d'aujourd'hui : ils ne concernent que la version choisie.
  const choisie = (await depots().videos.obtenir(version.videoId))?.versionChoisieId === version.id;
  const rates = choisie ? await (await import("./effet-realiste-ia")).effetsRealistesRates(version.videoId).catch(() => new Set<string>()) : new Set<string>();
  return compteRenduMontage({ entrees: version.commande.entrees ?? {}, projet, effetsRates: [...rates], phraseCout: cout });
}
