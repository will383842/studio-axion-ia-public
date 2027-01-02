/**
 * B-11a : l'adresse d'écoute du son léger d'une vidéo face caméra. La voix est une donnée personnelle : session exigée,
 * adresse signée de 15 minutes sur notre stockage, jamais le relais public. Aucun journal ne dit la clé ni l'adresse.
 */
import "server-only";
import { prefixeFacecam } from "@/domaine/dossiers-video";
import { estVideoImportee } from "@/domaine/import-video-externe";
import type { DateIso, Id } from "@/domaine/types";
import { lireReprise } from "@/moteurs/montage-facecam/retouche";
import { depots, ErreurStudio, fournisseur } from "./_commun";
import { exigerSession } from "./auth";

const DUREE_ECOUTE_SEC = 900;

export interface SonLeger {
  url: string;
  expireLe: DateIso;
  dureeSec: number;
}

/** `null` : cette vidéo n'en a pas. Chaque appel signe une adresse neuve. */
export async function adresseSonLeger(videoId: Id): Promise<SonLeger | null> {
  await exigerSession();
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  if (!video || video.corbeilleLe || estVideoImportee(video) || video.formatId !== "facecam") throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");
  const version = video.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (!version || version.videoId !== video.id) return null;
  const resultat = lireReprise(version.projetMontage as Record<string, unknown> | undefined)?.travaux.transcrire?.resultat as { sonLegerCle?: unknown; dureeSec?: unknown } | undefined;
  const cle = resultat?.sonLegerCle;
  if (typeof cle !== "string" || !cle) return null;
  // Rien n'est signé hors du dossier de CETTE vidéo, quoi que dise la version.
  if (!cle.startsWith(prefixeFacecam(video.id)) || cle.includes("..") || cle.includes("//")) {
    console.warn("[son léger] clé refusée : hors du dossier de la vidéo");
    return null;
  }
  const stockage = await fournisseur("stockage");
  if (stockage.mode === "simulation" || !stockage.urlLectureDuree) return null;
  return {
    url: await stockage.urlLectureDuree(cle, DUREE_ECOUTE_SEC),
    expireLe: new Date(Date.now() + DUREE_ECOUTE_SEC * 1000).toISOString(),
    dureeSec: typeof resultat?.dureeSec === "number" ? resultat.dureeSec : 0,
  };
}
