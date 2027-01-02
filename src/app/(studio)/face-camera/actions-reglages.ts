"use server";

/** D-20a : « Appliquer » les réglages simples d'une vidéo face caméra. */
import { revalidatePath } from "next/cache";
import { essayer, type Resultat } from "@/services/_commun";
import { reglerVideoFacecam } from "@/services/monteur-facecam";
import { rafraichirFaceCamera } from "./rafraichir";

export async function reglerVideoAction(videoId: string, changements: unknown): Promise<Resultat<Awaited<ReturnType<typeof reglerVideoFacecam>>>> {
  const r = await essayer(() => reglerVideoFacecam(videoId, changements));
  if (r.ok) {
    revalidatePath(`/videos/${videoId}`);
    rafraichirFaceCamera(videoId);
  }
  return r;
}
