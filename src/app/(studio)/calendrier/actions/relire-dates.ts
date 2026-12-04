"use server";

/**
 * Action serveur du calendrier (lot 9) : relire à l'ouverture les dates chez le diffuseur, pour les publications affichées seulement.
 * Chaque action commence par exigerSession(). Lecture seule chez le diffuseur ; la seule écriture est locale (date réalignée par la synchro).
 */
import { prendreJetonRelecture } from "@/domaine/calendrier/frein-relecture";
import { exigerSession } from "@/services/auth";
import { ErreurStudio, essayer, type Resultat } from "@/services/_commun";
import { synchroniserEtatsZernio } from "@/services/zernio";

const IDS_MAX = 20;

export async function relireDatesAction(ids: unknown): Promise<Resultat<{ datesChangees: number }>> {
  await exigerSession();
  return essayer(async () => {
    if (!Array.isArray(ids) || ids.length > IDS_MAX || !ids.every((i) => typeof i === "string" && i.length > 0 && i.length <= 200)) {
      throw new ErreurStudio("ENTREE_INVALIDE", "Liste de publications invalide.");
    }
    if (ids.length === 0) return { datesChangees: 0 };
    // Frein côté serveur : au-delà du plafond par minute, on ne sollicite pas le diffuseur.
    if (!prendreJetonRelecture()) return { datesChangees: 0 };
    const r = await synchroniserEtatsZernio({ force: true, ids: ids as string[] });
    return { datesChangees: r.datesChangees };
  });
}
