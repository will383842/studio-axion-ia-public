"use server";

/** Calendrier : enregistre les cibles par semaine et par format. Session exigée ; n'appelle aucun fournisseur. */
import { revalidatePath } from "next/cache";
import type { CiblesFormat } from "@/domaine/cadence/cibles-format";
import { essayer, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { enregistrerCiblesFormat } from "@/services/reglages-cibles-format";

export async function enregistrerCiblesFormatAction(valeur: unknown): Promise<Resultat<CiblesFormat>> {
  await exigerSession();
  return essayer(async () => {
    const propres = await enregistrerCiblesFormat(valeur);
    revalidatePath("/calendrier");
    return propres;
  });
}
