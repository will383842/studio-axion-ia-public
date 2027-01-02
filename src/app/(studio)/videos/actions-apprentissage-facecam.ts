"use server";

/** X-34 : « À retenir pour la suite ? ». La session et le réglage sont vérifiés par le service. */
import { rafraichirFaceCamera } from "@/app/(studio)/face-camera/rafraichir";
import { essayer, type Resultat } from "@/services/_commun";
import { proposerRegles, repondreRegle, type VueRegles } from "@/services/apprentissage-facecam";

export async function proposerReglesAction(videoId: string): Promise<Resultat<VueRegles>> {
  return essayer(() => proposerRegles(videoId));
}

export async function repondreRegleAction(videoId: string, regleId: string, reponse: "oui" | "non", numeroLu: number): Promise<Resultat<VueRegles>> {
  const r = await essayer(() => repondreRegle(videoId, regleId, reponse, numeroLu));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}
