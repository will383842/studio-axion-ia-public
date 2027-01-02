"use server";

/** D-25 et X-19a : ce que le fil du monteur demande au serveur. */
import { essayer, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { dicteePossible } from "@/services/dictee-facecam";
import { lireReglageFacecam } from "@/services/reglages-facecam";

export async function etatChatAction(): Promise<Resultat<{ dictee: boolean; confirmation: boolean }>> {
  return essayer(async () => {
    await exigerSession();
    return {
      dictee: await dicteePossible().catch(() => false),
      confirmation: (await lireReglageFacecam("facecam.chat.confirmation").catch(() => false)) === true,
    };
  });
}
