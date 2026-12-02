"use server";
/** Retouche de la prise (face caméra animée) : l'interrupteur. Session exigée, booléen exact seulement. N'appelle aucun fournisseur. */
import { revalidatePath } from "next/cache";
import { ErreurStudio, essayer, journaliser, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { ecrireRetouchePriseActive, lireRetouchePriseActive } from "@/services/reglage-retouche-prise";

export async function definirRetouchePriseActiveAction(valeur: unknown): Promise<Resultat<{ valeur: boolean }>> {
  await exigerSession();
  return essayer(async () => {
    if (valeur !== true && valeur !== false) throw new ErreurStudio("CHOIX_INCONNU", "Ce choix n'existe pas.");
    const avant = await lireRetouchePriseActive();
    await ecrireRetouchePriseActive(valeur);
    if (avant !== valeur) await journaliser("reglages", `Retouche de la prise ${valeur ? "allumée" : "éteinte"}`);
    revalidatePath("/retouche-prise");
    return { valeur };
  });
}
