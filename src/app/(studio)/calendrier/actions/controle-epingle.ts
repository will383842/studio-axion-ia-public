"use server";

/**
 * Fiche d'une épingle : résultat du contrôle avant départ (lecture seule, rien n'est écrit ni envoyé).
 * Commence par exigerSession(). La lecture de la page cible se fait dans le service, jamais ici.
 */
import type { ResultatControleDepart } from "@/domaine/epingles/controle-avant-depart";
import { essayer, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { controlerCreneauEpingle } from "@/services/epingles/controle-epingle-depart";

const ID = /^[A-Za-z0-9_:-]{1,120}$/;

export async function controlerEpingleFicheAction(creneauId: string): Promise<Resultat<ResultatControleDepart | null>> {
  await exigerSession();
  if (typeof creneauId !== "string" || !ID.test(creneauId)) return { ok: false, message: "Contrôle indisponible : créneau illisible." };
  return essayer(async () => (await controlerCreneauEpingle(creneauId)) ?? null);
}
