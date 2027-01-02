"use server";

/** X-33 : chercher et choisir un début plus fort. La session et le réglage sont vérifiés par le service. */
import { rafraichirFaceCamera } from "@/app/(studio)/face-camera/rafraichir";
import { essayer, type Resultat } from "@/services/_commun";
import { choisirOuverture, proposerOuvertures, type VueOuvertures } from "@/services/ouverture-facecam";

async function geste(videoId: string, faire: () => Promise<VueOuvertures>): Promise<Resultat<VueOuvertures>> {
  const r = await essayer(faire);
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function proposerOuverturesAction(videoId: string): Promise<Resultat<VueOuvertures>> {
  return geste(videoId, () => proposerOuvertures(videoId));
}

export async function choisirOuvertureAction(videoId: string, ouvertureId: string): Promise<Resultat<VueOuvertures>> {
  return geste(videoId, () => choisirOuverture(videoId, ouvertureId));
}
