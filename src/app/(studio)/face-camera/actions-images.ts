"use server";

/** Actions serveur des images d'internet (X-25b). Chaque service exige la session et le réglage allumé. */
import { BANQUES_IMAGES, banqueOuverte } from "@/fournisseurs/illustration/images-libres";
import { essayer, type Resultat } from "@/services/_commun";
import { chercherImages, repondreImage, vueImages, type VueImageInternet } from "@/services/images-internet";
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

/** `instantSec` servira à poser l'image dans la vidéo (seconde demande) : pas encore utilisé. */
export async function repondreImageAction(videoId: string, imageId: string, reponse: "oui" | "non", instantSec?: number): Promise<Resultat<VueImageInternet[]>> {
  void instantSec;
  const r = await essayer(async () => {
    await repondreImage(videoId, imageId, reponse);
    return vueImages(videoId);
  });
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function imagesDeLaVideoAction(videoId: string): Promise<Resultat<VueImageInternet[]>> {
  return essayer(() => vueImages(videoId));
}
