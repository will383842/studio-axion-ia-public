"use server";

/** C-07 : les actions de la planche « avant / après ». La session est vérifiée par le service. */
import { rafraichirFaceCamera } from "@/app/(studio)/face-camera/rafraichir";
import type { NiveauRetouche } from "@/domaine/retouche-visage";
import { essayer, type Resultat } from "@/services/_commun";
import { garderNiveauVisage, plancheVisage, type VuePlanche } from "@/services/planche-visage";

export async function plancheVisageAction(videoId: string): Promise<Resultat<VuePlanche>> {
  return essayer(() => plancheVisage(videoId));
}

export async function garderNiveauVisageAction(videoId: string, niveau: NiveauRetouche, numeroLu?: number): Promise<Resultat<{ numero: number }>> {
  const r = await essayer(() => garderNiveauVisage(videoId, niveau, numeroLu));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}
