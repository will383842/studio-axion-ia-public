"use server";

/** D-25 et X-19a : ce que le fil du monteur demande au serveur. */
import { essayer, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { dicteePossible } from "@/services/dictee-facecam";
import { lancerProposition, retirerLigneProposition } from "@/services/monteur-facecam";
import { lireReglageFacecam } from "@/services/reglages-facecam";
import { rafraichirFaceCamera } from "./rafraichir";

export async function etatChatAction(): Promise<Resultat<{ dictee: boolean; confirmation: boolean }>> {
  return essayer(async () => {
    await exigerSession();
    return {
      dictee: await dicteePossible().catch(() => false),
      confirmation: (await lireReglageFacecam("facecam.chat.confirmation").catch(() => false)) === true,
    };
  });
}

export async function lancerPropositionAction(videoId: string, propositionId: string): Promise<Resultat<Awaited<ReturnType<typeof lancerProposition>>>> {
  const r = await essayer(() => lancerProposition(videoId, propositionId));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}

export async function retirerLigneAction(videoId: string, propositionId: string, ligneId: string): Promise<Resultat<Awaited<ReturnType<typeof retirerLigneProposition>>>> {
  const r = await essayer(() => retirerLigneProposition(videoId, propositionId, ligneId));
  if (r.ok) rafraichirFaceCamera(videoId);
  return r;
}
