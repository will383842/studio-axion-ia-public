"use server";

/**
 * PARTIE 2 du geste « Valider les brouillons Pinterest » : l'action serveur du bouton du calendrier.
 *
 * Un clic explicite seulement : rien ne passe ici tout seul. L'action commence par exigerSession(), puis appelle le
 * service `validerBrouillonsPinterest` avec les VRAIS dépôts du Studio (mêmes dépôts que `depots()` dans statuts.ts),
 * l'heure réelle et la session comme auteur. Le service ne fait aucun appel réseau : l'envoi chez Zernio reste le
 * travail des tours existants. Le calendrier est revalidé ensuite, et l'action rend le compte des épingles validées
 * et la liste des épingles laissées avec leur raison (en français).
 */
import { revalidatePath } from "next/cache";
import { exigerSession } from "@/services/auth";
import { depots, maintenant } from "@/services/_commun";
import { validerBrouillonsPinterest } from "@/services/valider-brouillons-pinterest";

/** Compte rendu sérialisable du geste : le nombre validé et chaque épingle laissée avec sa raison. */
export interface ResultatValidationBrouillonsPinterest {
  validees: number;
  laissees: { cle: string; raison: string }[];
}

/**
 * Valide les brouillons Pinterest des 7 prochains jours (jour de Paris) d'un clic du fondateur.
 * Aucun appel automatique : l'action n'est déclenchée que par le bouton du calendrier.
 */
export async function validerBrouillonsPinterestAction(): Promise<ResultatValidationBrouillonsPinterest> {
  const session = await exigerSession();
  const d = depots();
  const resultats = await validerBrouillonsPinterest(
    { publications: d.publications, visuels: d.visuels },
    { maintenant: maintenant(), joursMax: 7, validePar: session.id },
  );
  revalidatePath("/calendrier");
  return {
    validees: resultats.filter((r) => r.etat === "validee").length,
    laissees: resultats.filter((r) => r.etat === "laissee").map((r) => ({ cle: r.cle, raison: r.raison })),
  };
}
