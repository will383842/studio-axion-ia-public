"use server";

/**
 * Action serveur du calendrier (Z3) : supprimer UNE entrée, chez le diffuseur puis au calendrier. Session exigée, sous verrou, une publication à la fois.
 * Désaccord (refus, silence du diffuseur) : l'entrée reste, marquée « à vérifier » avec sa raison.
 */
import { revalidatePath } from "next/cache";
import { depots, essayer, ErreurStudio, maintenant, sousVerrou, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { supprimerEntree } from "@/services/supprimer-entree";
import { clientZernio } from "@/services/zernio";

export async function supprimerEntreeAction(publicationId: string): Promise<Resultat<{ message: string }>> {
  await exigerSession();
  return essayer(() =>
    sousVerrou(async () => {
      const d = depots();
      const r = await supprimerEntree(
        { publication: (id) => d.publications.obtenir(id), ecrire: async (id, modif) => void (await d.publications.modifier(id, modif)), client: clientZernio(), maintenant },
        String(publicationId ?? ""),
      );
      revalidatePath("/calendrier");
      if (!r.ok) throw new ErreurStudio("SUPPRESSION_REFUSEE", r.message);
      return { message: r.message };
    }),
  );
}
