"use server";

/** X-19b : les quatre actions du carnet de remarques. La session est vérifiée par les services. */
import { rafraichirFaceCamera } from "@/app/(studio)/face-camera/rafraichir";
import { essayer, type Resultat } from "@/services/_commun";
import { envoyerRemarques } from "@/services/envoi-remarques-facecam";
import { ajouterRemarque, modifierRemarque, retirerRemarque, type VueRemarque } from "@/services/remarques-facecam";

async function geste<T>(videoId: string, faire: () => Promise<T>): Promise<Resultat<T>> {
  const r = await essayer(faire);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function ajouterRemarqueAction(videoId: string, x: { versionId: string; dansMontageSec: number; texte: string }): Promise<Resultat<VueRemarque[]>> {
  return geste(videoId, () => ajouterRemarque(videoId, x));
}

export async function modifierRemarqueAction(videoId: string, id: string, texte: string): Promise<Resultat<VueRemarque[]>> {
  return geste(videoId, () => modifierRemarque(videoId, id, texte));
}

export async function retirerRemarqueAction(videoId: string, id: string): Promise<Resultat<VueRemarque[]>> {
  return geste(videoId, () => retirerRemarque(videoId, id));
}

export async function envoyerRemarquesAction(videoId: string, ids: string[]): Promise<Resultat<Awaited<ReturnType<typeof envoyerRemarques>>>> {
  return geste(videoId, () => envoyerRemarques(videoId, ids));
}
