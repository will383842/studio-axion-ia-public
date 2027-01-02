"use server";

/** Actions serveur des images d'internet (X-25b). Chaque service exige la session et le réglage allumé. */
import { BANQUES_IMAGES, banqueOuverte } from "@/fournisseurs/illustration/images-libres";
import { essayer, type Resultat } from "@/services/_commun";
import { chercherImages, repondreImage, vueImages, type VueImageInternet } from "@/services/images-internet";
import { poserImage } from "@/services/pose-image-facecam";
import { rafraichirFaceCamera } from "./rafraichir";

export async function chercherImagesAction(videoId: string, mots: string): Promise<Resultat<{ etat: "controle" | "rien" | "echec" | "ferme"; images: VueImageInternet[] }>> {
  const r = await essayer(async () => {
    const { etat } = await chercherImages(videoId, mots);
    const ferme = !BANQUES_IMAGES.some((b) => banqueOuverte(b));
    return { etat: ferme ? ("ferme" as const) : etat, images: await vueImages(videoId) };
  });
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

type Reponse = Resultat<VueImageInternet[]> & { phrase?: string };

/** La réponse est gardée même si la pose échoue : l'image reste acceptée, et la phrase le dit. */
export async function repondreImageAction(videoId: string, imageId: string, reponse: "oui" | "non", instantSec?: number): Promise<Reponse> {
  let phrase: string | undefined;
  const r = await essayer(async () => {
    await repondreImage(videoId, imageId, reponse);
    if (reponse === "oui") phrase = await poserImage(videoId, imageId, instantSec).catch(() => "Notée. Elle n'est pas encore dans la vidéo.");
    return vueImages(videoId);
  });
  if (!r.ok) return r;
  rafraichirFaceCamera(videoId);
  return phrase ? { ...r, phrase } : r;
}

/** Une image déjà acceptée, pas encore dans la vidéo : la mettre à l'instant du lecteur. */
export async function poserImageAction(videoId: string, imageId: string, instantSec?: number): Promise<Resultat<string>> {
  const r = await essayer(() => poserImage(videoId, imageId, instantSec));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function imagesDeLaVideoAction(videoId: string): Promise<Resultat<VueImageInternet[]>> {
  return essayer(() => vueImages(videoId));
}
