"use server";

/** Actions serveur des extraits courts (X-38). Chaque service exige la session et le réglage allumé. */
import { essayer, type Resultat } from "@/services/_commun";
import { creerExtraits, extraitsDeLaVideo, proposerExtraits, type VueExtraits } from "@/services/extraits-facecam";
import { rafraichirFaceCamera } from "./rafraichir";

export async function proposerExtraitsAction(videoId: string): Promise<Resultat<VueExtraits>> {
  const r = await essayer(() => proposerExtraits(videoId));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function creerExtraitsAction(videoId: string, ids: string[]): Promise<Resultat<{ vue: VueExtraits; echecs: string[] }>> {
  const r = await essayer(async () => {
    const { echecs } = await creerExtraits(videoId, ids);
    return { vue: await extraitsDeLaVideo(videoId), echecs: echecs.map((e) => e.phrase) };
  });
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}
