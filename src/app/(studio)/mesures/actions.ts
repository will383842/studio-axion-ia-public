"use server";

/** Actions du lot G7a : saisie des mesures J+3 / J+7 et « Programmer les N ». Chacune commence par exigerSession(). */
import { revalidatePath } from "next/cache";
import type { SaisieMesures } from "@/domaine/mesures";
import type { ReseauDeclinaison } from "@/domaine/types";
import type { CompteEnvoi } from "@/domaine/comptes-envoi";
import { essayer, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { vueEnvoiZernio } from "@/services/comptes-envoi-zernio";
import { controlerDecalageManuel, enregistrerMesures, programmerSujet, type ResultatProgrammation } from "@/services/mesures";
import { cocherAvantDePublier, verificationsAvantProgrammer, type VerificationsVersion } from "@/services/publications";

export async function enregistrerMesuresAction(publicationId: string, saisie: SaisieMesures): Promise<Resultat> {
  await exigerSession();
  return essayer(async () => {
    await enregistrerMesures(publicationId, saisie);
    revalidatePath("/mesures");
    revalidatePath("/");
    return undefined;
  });
}

/** E2E-1 n° 11 : avant « Programmer les N », ce qui manque version par version (lecture seule). */
export async function verificationsAvantProgrammerAction(sujetId: string): Promise<Resultat<VerificationsVersion[]>> {
  await exigerSession();
  return essayer(() => verificationsAvantProgrammer(sujetId));
}

/** E2E-1 n° 11 : cocher une vérification d'une version depuis la feuille « Programmer les N » (une case, un toucher). */
export async function cocherVerificationAction(sujetId: string, videoId: string, cle: VerificationsVersion["manquantes"][number]["cle"], valeur: boolean): Promise<Resultat> {
  await exigerSession();
  return essayer(async () => {
    await cocherAvantDePublier(videoId, cle, valeur);
    revalidatePath(`/videos/${videoId}`);
    revalidatePath(`/ecrire/sujets/${sujetId}`);
    return undefined;
  });
}

/** V1-I : les comptes à choisir pour LinkedIn et Facebook dans « Programmer les N » (lus en base, aucun appel réseau). */
export async function comptesProgrammationAction(): Promise<Resultat<{ linkedin?: CompteEnvoi[]; facebook?: CompteEnvoi[] }>> {
  await exigerSession();
  return essayer(async () => {
    const vue = await vueEnvoiZernio();
    const sortie: { linkedin?: CompteEnvoi[]; facebook?: CompteEnvoi[] } = {};
    for (const reseau of ["linkedin", "facebook"] as const) {
      const choix = vue?.comptes[reseau]?.choix;
      if (choix?.length) sortie[reseau] = choix;
    }
    return sortie;
  });
}

export async function programmerSujetAction(sujetId: string, formatId?: string, comptes?: Record<string, string>): Promise<Resultat<ResultatProgrammation>> {
  await exigerSession();
  return essayer(async () => {
    const r = await programmerSujet(sujetId, { formatId, comptes });
    revalidatePath(`/ecrire/sujets/${sujetId}`);
    revalidatePath("/ecrire");
    revalidatePath("/calendrier");
    revalidatePath("/");
    return r;
  });
}

/** Décalage manuel d'un créneau : revalidé, avertissements seulement (Vous pouvez confirmer). Rien n'est envoyé. */
export async function controlerDecalageAction(sujetId: string, reseau: ReseauDeclinaison, jour: string, heure: string): Promise<Resultat<{ date: string; avertissements: string[] }>> {
  await exigerSession();
  return essayer(async () => {
    const { date, avertissements } = await controlerDecalageManuel(sujetId, reseau, jour, heure);
    return { date, avertissements };
  });
}
