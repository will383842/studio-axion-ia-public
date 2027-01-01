"use server";

/**
 * Action serveur du calendrier : « Retirer » une entrée « propose » du Plan du jour. Session exigée.
 * Seul le statut « propose » se retire ; l'entrée est ARCHIVÉE (jamais effacée) par le service du plan. Aucun appel au diffuseur.
 */
import { revalidatePath } from "next/cache";
import { depots, essayer, ErreurStudio, maintenant, sousVerrou, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { annuler, type DepotsPlan } from "@/services/plan-editorial";

export async function retirerEntreeProposee(saisie: { id: string }): Promise<Resultat<{ id: string }>> {
  await exigerSession();
  const id = typeof saisie?.id === "string" ? saisie.id.trim() : "";
  const r = await essayer(() =>
    sousVerrou(async () => {
      if (!id) throw new ErreurStudio("RETRAIT_REFUSE", "Entrée introuvable.");
      const d = depots();
      const c = await d.creneauxEditoriaux.obtenir(id);
      if (!c) throw new ErreurStudio("RETRAIT_REFUSE", "Entrée introuvable.");
      if (c.statut !== "propose") throw new ErreurStudio("RETRAIT_REFUSE", "Seule une entrée « Proposée » se retire d'ici.");
      const plan: DepotsPlan = { creneaux: d.creneauxEditoriaux as DepotsPlan["creneaux"], journal: d.journalDecalages as unknown as DepotsPlan["journal"] };
      await annuler(plan, id, "studio", maintenant());
      return { id };
    }),
  );
  // Le rafraîchissement est secondaire : l'archivage a eu lieu, un échec ici ne doit pas le faire passer pour raté.
  if (r.ok) {
    try {
      revalidatePath("/calendrier");
    } catch {
      /* muet */
    }
  }
  return r;
}
