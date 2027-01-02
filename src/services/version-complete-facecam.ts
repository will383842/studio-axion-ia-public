/**
 * X-27 : « Version complète » d'une vidéo face caméra livrée sans retouche du visage (prise trop longue). Une retouche
 * ordinaire avec la demande dans les entrées : la vidéo actuelle reste en place pendant ce temps. Aucun prix.
 */
import "server-only";
import type { TravailVersionComplete } from "@/components/facecam/VersionComplete";
import type { Id } from "@/domaine/types";
import { versionCompleteDemandee } from "@/moteurs/montage-facecam/cas-limites";
import { exigerSession } from "./auth";
import { depots, ErreurStudio } from "./_commun";

const CONSIGNE = "Version complète";

const retoucheSautee = (projetMontage: unknown): boolean => !!(projetMontage as { controleFin?: { lignes?: { cle?: unknown }[] } } | undefined)?.controleFin?.lignes?.some((l) => l.cle === "retouche-sautee");

export async function lancerVersionComplete(videoId: Id): Promise<{ travailId: Id }> {
  await exigerSession();
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  const version = video?.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (!video || video.corbeilleLe || video.formatId !== "facecam" || !version) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
  if (!retoucheSautee(version.projetMontage)) throw new ErreurStudio("DEJA_COMPLETE", "Cette vidéo est déjà complète.");
  const { lancerRetouche } = await import("./fabrication");
  const { travailId } = await lancerRetouche(videoId, [], CONSIGNE, { entrees: { ...version.commande.entrees, facecamVersionComplete: true } });
  return { travailId };
}

/** La dernière version complète demandée après la version choisie ; `null` : aucune. */
export async function travailVersionComplete(videoId: Id): Promise<TravailVersionComplete> {
  await exigerSession();
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  const choisie = video?.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (!choisie) return null;
  const [derniere] = (await d.versions.lister((v) => v.videoId === videoId && v.numero > choisie.numero && versionCompleteDemandee(v.commande))).sort((a, b) => b.numero - a.numero);
  const travail = derniere?.travailId ? await d.travaux.obtenir(derniere.travailId) : null;
  if (!travail) return null;
  return { id: travail.id, etat: travail.statut === "en_cours" || travail.statut === "en_file" ? "en-cours" : travail.statut === "termine" ? "fini" : "echec" };
}
