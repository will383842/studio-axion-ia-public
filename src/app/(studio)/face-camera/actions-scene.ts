"use server";

/** Actions serveur de la scène inventée (D-16c). Chaque service exige la session et les réglages allumés. */
import { essayer, type Resultat } from "@/services/_commun";
import { proposerScene, repondreScene, type VueScene } from "@/services/scene-inventee-facecam";
import { rafraichirFaceCamera } from "./rafraichir";

export async function proposerSceneAction(videoId: string): Promise<Resultat<VueScene>> {
  const r = await essayer(() => proposerScene(videoId));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function repondreSceneAction(videoId: string, sceneId: string, reponse: "oui" | "non"): Promise<Resultat<{ vue: VueScene; phrase: string }>> {
  const r = await essayer(() => repondreScene(videoId, sceneId, reponse));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}
