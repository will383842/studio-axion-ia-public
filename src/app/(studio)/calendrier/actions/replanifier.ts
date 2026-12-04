"use server";

/**
 * Replanifier UNE publication d'un réseau (date et heure de Paris), aussi chez Zernio (ADR-0017).
 * Chaque action commence par exigerSession(). Aucun fournisseur n'est importé ici : le service décide du chemin
 * (local, Zernio programmé, Zernio brouillon) et ne change rien dans le Studio si Zernio échoue ou est ambigu.
 * Une clé de créneau (`creneau:`) garde l'action CAL-23 (`deplacerProgrammationAction`) : elle déplace tout le créneau.
 */
import { revalidatePath } from "next/cache";
import { lireCleFiche } from "@/components/calendrier/FicheEntree";
import { essayer, ErreurStudio, sousVerrou, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { replanifierPublicationServeur } from "@/services/replanifier-publication";

const CLE_FORMULAIRE = /^[A-Za-z0-9_-]{1,64}$/;

/** Codes rendus à l'écran. */
export const CODES_REPLANIFICATION = {
  refuse: "REPLANIFICATION_REFUSEE",
  conflit: "REPLANIFICATION_CONFLIT",
  "a-verifier": "REPLANIFICATION_A_VERIFIER",
} as const;

export interface DonneesReplanification {
  message: string;
  /** Nouvel instant (ISO UTC). */
  date: string;
}

export async function replanifierPublicationAction(cle: string, jour: string, heure: string, cleFormulaire: string): Promise<Resultat<DonneesReplanification>> {
  await exigerSession();
  return essayer(() =>
    sousVerrou(async () => {
      if (typeof cleFormulaire !== "string" || !CLE_FORMULAIRE.test(cleFormulaire)) throw new ErreurStudio(CODES_REPLANIFICATION.refuse, "Rechargez la page, puis réessayez.");
      const k = typeof cle === "string" ? lireCleFiche(cle) : null;
      if (!k) throw new ErreurStudio(CODES_REPLANIFICATION.refuse, "Cette publication est illisible. Rechargez la page.");
      if (k.origine !== "publication") throw new ErreurStudio(CODES_REPLANIFICATION.refuse, "Seule une publication du calendrier se replanifie d'ici : un créneau se déplace depuis sa carte.");
      const r = await replanifierPublicationServeur({ publicationId: k.id, reseau: k.reseau, jour, heure, cleFormulaire });
      if (!r.ok) {
        if (r.ecritures) revalidatePath("/calendrier");
        throw new ErreurStudio(CODES_REPLANIFICATION[r.etat], r.message);
      }
      revalidatePath("/calendrier");
      return { message: r.message, date: r.date };
    }),
  );
}
