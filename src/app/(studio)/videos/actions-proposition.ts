"use server";

/**
 * D-25 : « Lancer », « Retirer » et « Oublier » de la carte « Voici ce que j'ai compris ». La session et l'appartenance de
 * la proposition à la vidéo sont vérifiées par le service.
 */
import { revalidatePath } from "next/cache";
import { rafraichirFaceCamera } from "@/app/(studio)/face-camera/rafraichir";
import type { Proposition } from "@/domaine/proposition-monteur";
import { essayer, type Resultat } from "@/services/_commun";
import { lancerProposition, oublierProposition, retirerLigneProposition } from "@/services/monteur-facecam";

async function geste<T>(videoId: string, f: () => Promise<T>): Promise<Resultat<T>> {
  const r = await essayer(f);
  revalidatePath("/videos");
  revalidatePath(`/videos/${videoId}`);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function lancerPropositionAction(videoId: string, propositionId: string): Promise<Resultat<Awaited<ReturnType<typeof lancerProposition>>>> {
  return geste(videoId, () => lancerProposition(videoId, propositionId));
}

export async function retirerLigneAction(videoId: string, propositionId: string, ligneId: string): Promise<Resultat<Proposition>> {
  return geste(videoId, () => retirerLigneProposition(videoId, propositionId, ligneId));
}

export async function oublierPropositionAction(videoId: string, propositionId: string): Promise<Resultat<Proposition>> {
  return geste(videoId, () => oublierProposition(videoId, propositionId));
}
