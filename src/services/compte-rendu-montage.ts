/**
 * Compte rendu d'une version face caméra (fiche X-20) : calculé à la lecture, RIEN n'est enregistré (les anciennes
 * versions marchent aussi). Réglage `facecam.compteRendu`, éteint : rien. Serveur seulement.
 */
import "server-only";
import { compteRenduMontage, type CompteRendu } from "@/domaine/compte-rendu-montage";
import { phraseCout } from "@/domaine/phrase-cout";
import type { Id, VersionVideo } from "@/domaine/types";
import { depots } from "./_commun";
import { exigerSession } from "./auth";
import { coutReelVideo } from "./cout-reel-video";
import { lireReglageFacecam } from "./reglages-facecam";

/** Même règle que « Votre vidéo » : vidéo finie, aucune version en fabrication ; une panne ne dit rien. */
async function coutDeLaVideo(videoId: Id): Promise<string | null> {
  try {
    if (!(await lireReglageFacecam<boolean>("facecam.coutNonBloquant"))) return null;
    const d = depots();
    const choisieId = (await d.videos.obtenir(videoId))?.versionChoisieId;
    const versions = await d.versions.lister((v) => v.videoId === videoId);
    const finie = versions.some((v) => v.id === choisieId && v.statut === "prete") && !versions.some((v) => v.statut === "en_fabrication");
    if (!finie) return null;
    return phraseCout({ finie, ...(await coutReelVideo(videoId)), plusieursVersions: versions.filter((v) => v.statut === "prete").length > 1 });
  } catch {
    return null;
  }
}

export async function compteRenduDeLaVersion(versionId: Id): Promise<CompteRendu | null> {
  await exigerSession();
  if (!(await lireReglageFacecam<boolean>("facecam.compteRendu"))) return null;
  const version: VersionVideo | null | undefined = await depots().versions.obtenir(versionId);
  const projet = version?.projetMontage as Record<string, unknown> | undefined;
  if (!version || version.commande.formatId !== "facecam" || projet?.moteur !== "montage-facecam") return null;
  // Les effets réalistes ratés sont ceux d'aujourd'hui : ils ne concernent que la version choisie.
  const choisie = (await depots().videos.obtenir(version.videoId))?.versionChoisieId === version.id;
  const rates = choisie ? await (await import("./effet-realiste-ia")).effetsRealistesRates(version.videoId).catch(() => new Set<string>()) : new Set<string>();
  return compteRenduMontage({ entrees: version.commande.entrees ?? {}, projet, effetsRates: [...rates], phraseCout: await coutDeLaVideo(version.videoId) });
}
