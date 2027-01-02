"use server";

/** D-25 et X-19a : ce que le fil du monteur demande au serveur. */
import type { CaptureFacecam } from "@/domaine/captures-facecam";
import { essayer, type Resultat } from "@/services/_commun";
import { lireAttenteRetouche, versionDeScript } from "@/services/attente-retouche";
import { exigerSession } from "@/services/auth";
import { listerCaptures } from "@/services/captures-facecam";
import { dicteePossible } from "@/services/dictee-facecam";
import { lancerProposition, retirerLigneProposition } from "@/services/monteur-facecam";
import { lireReglageFacecam } from "@/services/reglages-facecam";
import { rafraichirFaceCamera } from "./rafraichir";

interface EtatChat {
  dictee: boolean;
  confirmation: boolean;
  /** D-25b : « Joindre une image » ; absent : pas de bouton. */
  joindre?: { varianteId: string; captures: CaptureFacecam[] };
  /** D-25b : la durée habituelle d'une retouche. */
  attente?: string;
}

const allume = async (cle: string) => (await lireReglageFacecam(cle).catch(() => false)) === true;

/** Les trois réglages, et une vidéo qui a une version de script : sinon l'image serait rangée et jamais montrée. */
async function joindreDe(videoId: string): Promise<EtatChat["joindre"]> {
  if (!(await allume("facecam.captures")) || !(await allume("facecam.expliquer.ecranEnGrand"))) return undefined;
  const varianteId = await versionDeScript(videoId);
  return varianteId ? { varianteId, captures: await listerCaptures(varianteId) } : undefined;
}

export async function etatChatAction(videoId?: string): Promise<Resultat<EtatChat>> {
  return essayer(async () => {
    await exigerSession();
    const etat: EtatChat = {
      dictee: await dicteePossible().catch(() => false),
      confirmation: await allume("facecam.chat.confirmation"),
    };
    // Confirmation éteinte : la réponse d'avant, rien d'autre n'est lu. Une panne de lecture : rien de plus.
    if (!videoId || !etat.confirmation) return etat;
    const joindre = await joindreDe(videoId).catch(() => undefined);
    const attente = await lireAttenteRetouche().catch(() => null);
    return { ...etat, ...(joindre ? { joindre } : {}), ...(attente ? { attente } : {}) };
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
