"use server";

/**
 * Déplacer une publication LOCALE programmée depuis l'aperçu du calendrier : la ligne « manuel / programmee » du Studio
 * (épingle Pinterest importée en lot, carrousel programmé) que le tour d'envoi n'a pas encore confiée au diffuseur.
 * Chaque action commence par exigerSession(). Aucun fournisseur n'est importé : changer la date de cette ligne est un
 * changement local, sans aucun appel réseau.
 */
import { revalidatePath } from "next/cache";
import { lireCleFiche } from "@/components/calendrier/FicheEntree";
import { essayer, ErreurStudio, sousVerrou, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import {
  CODES_DEPLACEMENT_LOCAL,
  deplacerPublicationLocaleServeur,
  type ResultatDeplacementLocale,
} from "@/services/deplacer-publication-locale";

const NON_DEPLACABLE = "Seule une publication locale du Studio, pas encore partie, se déplace d'ici.";
const CLE_FORMULAIRE = /^[A-Za-z0-9_-]{1,64}$/;

/** Ce que l'écran reçoit : la phrase à afficher et la publication déplacée. */
export interface DonneesDeplacementLocal {
  publicationId: string;
  message: string;
}

function conclure(r: ResultatDeplacementLocale): DonneesDeplacementLocal {
  if (!r.ok) throw new ErreurStudio(CODES_DEPLACEMENT_LOCAL.refuse, r.message);
  revalidatePath("/calendrier");
  return { publicationId: r.publicationId, message: r.message };
}

/** Déplace une publication locale au jour choisi (l'heure de Paris est gardée, rien n'est envoyé au diffuseur). */
export async function deplacerPublicationLocaleAction(cle: string, nouveauJour: string, cleFormulaire: string): Promise<Resultat<DonneesDeplacementLocal>> {
  await exigerSession();
  return essayer(() =>
    sousVerrou(async () => {
      const k = lireCleFiche(cle);
      if (k?.origine !== "publication") throw new ErreurStudio(CODES_DEPLACEMENT_LOCAL.refuse, NON_DEPLACABLE);
      if (typeof cleFormulaire !== "string" || !CLE_FORMULAIRE.test(cleFormulaire)) throw new ErreurStudio(CODES_DEPLACEMENT_LOCAL.refuse, "Rechargez la page, puis réessayez.");
      return conclure(await deplacerPublicationLocaleServeur({ publicationId: k.id, reseau: k.reseau, nouveauJour, cle: cleFormulaire }));
    }),
  );
}
