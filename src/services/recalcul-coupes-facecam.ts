/**
 * A-11c : demander des coupes plus serrées ou plus naturelles sur une vidéo face caméra déjà montée. Une retouche avec le
 * style figé de la version choisie, au rythme près ; le style enregistré ne change jamais. Réglage
 * `facecam.recalculCoupes`, ÉTEINT par défaut ; aucun écran n'appelle encore cette fonction.
 */
import "server-only";
import { STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import type { Id } from "@/domaine/types";
import { depots, ErreurStudio } from "./_commun";
import { exigerSession } from "./auth";
import { lancerRetouche } from "./fabrication";
import { lireReglageFacecam } from "./reglages-facecam";

const CONSIGNES: Record<StyleVerrouille["coupes"]["rythmeCoupes"], string> = {
  serre: "Coupes : plus serrées",
  naturel: "Coupes : plus naturelles",
  pose: "Coupes : plus posées",
  actuel: "Coupes : comme d'habitude",
};

export async function recalculerCoupes(videoId: Id, rythme: StyleVerrouille["coupes"]["rythmeCoupes"]): Promise<{ travailId: Id }> {
  await exigerSession();
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  const courante = video?.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (!video || video.corbeilleLe || video.formatId !== "facecam" || !courante) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
  if (!(await lireReglageFacecam<boolean>("facecam.recalculCoupes"))) throw new ErreurStudio("RETOUCHE_INDISPONIBLE", "Cette vidéo garde ses coupes pour le moment.");
  const styles = courante.commande.styles;
  const style = structuredClone(styles?.styleVerrouille ?? STYLE_NEUTRE);
  style.coupes.rythmeCoupes = rythme;
  // La consigne dit le rythme : deux clics font un seul travail, deux rythmes en font deux.
  const { travailId } = await lancerRetouche(videoId, [], CONSIGNES[rythme], { styleVerrouille: style, styleOrigine: { ...styles?.styleOrigine, "coupes.rythmeCoupes": "video" } });
  return { travailId };
}
