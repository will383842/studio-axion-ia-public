"use server";

/**
 * I1b · Action serveur « insérer une épingle au milieu du calendrier ». Commence par exigerSession().
 * Le rafraîchissement de la page est secondaire et reste HORS du verrou (le verrou global n'est pas réentrant).
 */
import { revalidatePath } from "next/cache";
import { exigerSession } from "@/services/auth";
import { insererEpingle, type ResultatInsertionEpingle, type SaisieInsertion } from "@/services/epingles/inserer-epingle";

export async function insererEpingleAction(s: SaisieInsertion): Promise<ResultatInsertionEpingle> {
  await exigerSession();
  let resultat: ResultatInsertionEpingle;
  try {
    resultat = await insererEpingle(s);
  } catch {
    return { ok: false, message: "Insertion impossible." };
  }
  // L'écriture a eu lieu : un échec du rafraîchissement ne doit pas la faire passer pour ratée.
  if (resultat.ok && resultat.deplaces > 0) {
    try {
      revalidatePath("/calendrier");
    } catch {
      /* muet */
    }
  }
  return resultat;
}
