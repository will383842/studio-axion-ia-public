"use server";
/** Réglages › Pinterest : enregistrer la correspondance « thème → tableau ». Session exigée, tout ou rien. N'appelle aucun fournisseur. */
import { revalidatePath } from "next/cache";
import { essayer, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { definirTableauxParTheme } from "@/services/epingles/tableau-theme";

export async function definirTableauxParThemeAction(texte: unknown): Promise<Resultat> {
  await exigerSession();
  return essayer(async () => {
    await definirTableauxParTheme(texte);
    revalidatePath("/reglages");
    return undefined;
  });
}
