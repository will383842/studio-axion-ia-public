/**
 * Compte rendu d'une version face caméra (fiche X-20) : calculé à la lecture, RIEN n'est enregistré (les anciennes
 * versions marchent aussi). Réglage `facecam.compteRendu`, éteint : rien. Serveur seulement.
 */
import "server-only";
import { compteRenduMontage, type CompteRendu, type EntreeCompteRendu } from "@/domaine/compte-rendu-montage";
import { styleDeLaCommande } from "@/domaine/facecam-style";
import { niveauDeLaCommande } from "@/domaine/facecam-style/niveau-animation";
import type { ImageInternet } from "@/domaine/images-internet";
import type { Id, VersionVideo } from "@/domaine/types";
import { depots } from "./_commun";
import { exigerSession } from "./auth";
import { PREFIXE_IMAGE } from "./images-internet";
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
  const video = await depots().videos.obtenir(version.videoId);
  const choisie = video?.versionChoisieId === version.id;
  // X-25b : les sources citées ; une image n'est nommée que si une carte posée la montre.
  const liste = (video?.entrees as { facecamImagesInternet?: ImageInternet[] } | undefined)?.facecamImagesInternet;
  const images = liste?.map((i) => ({ id: `${PREFIXE_IMAGE}${i.id}`, source: i.preuve.source, ...(i.preuve.auteur ? { auteur: i.preuve.auteur } : {}) }));
  const rates = choisie ? await (await import("./effet-realiste-ia")).effetsRealistesRates(version.videoId).catch(() => new Set<string>()) : new Set<string>();
  const rythme = (await lireReglageFacecam<boolean>("facecam.rythmeControle")) ? rythmeDe(version) : undefined;
  return compteRenduMontage({ entrees: version.commande.entrees ?? {}, projet, effetsRates: [...rates], phraseCout: cout, ...(rythme ? { rythme } : {}), ...(images?.length ? { images } : {}) });
}

/** Les choix FIGÉS dans la version, jamais le style d'aujourd'hui. */
function rythmeDe(version: VersionVideo): EntreeCompteRendu["rythme"] {
  const { plans } = styleDeLaCommande(version.commande);
  // Sans `auBonMoment`, ni la densité ni « un seul plan » n'ont servi.
  const servi = plans.auBonMoment === true;
  return { niveau: niveauDeLaCommande(version.commande), densite: servi ? plans.densite : null, unSeulPlan: servi && !plans.plusieurs };
}
