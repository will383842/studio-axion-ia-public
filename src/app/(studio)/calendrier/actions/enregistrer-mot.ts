"use server";

/**
 * Action serveur du calendrier : enregistrer le mot à commenter (et le guide, facultatif) d'une publication Facebook/Instagram.
 * Rien ne part d'ici : aucun appel réseau, aucun interrupteur allumé, `reponseAutoMot` n'est jamais touché.
 * Session exigée ; refus = phrase claire en français, sans aucune écriture.
 */
import { revalidatePath } from "next/cache";
import { lireCleFiche } from "@/components/calendrier/FicheEntree";
import { exigerSession } from "@/services/auth";
import { chargerFiche } from "@/services/calendrier-fiche";
import { verifierMotPublication } from "@/services/mot-publication-saisie";
import { depots, essayer, ErreurStudio, sousVerrou, type Resultat } from "@/services/_commun";

export async function enregistrerMotPublicationAction(
  cle: string,
  mot: string,
  guideId?: string,
): Promise<Resultat<{ motCommentaire: string | null; guideId: string | null }>> {
  await exigerSession();
  return essayer(() =>
    sousVerrou(async () => {
      const k = lireCleFiche(cle);
      if (k?.origine !== "publication") throw new ErreurStudio("MOT_REFUSE", "Le mot se saisit sur une publication Facebook ou Instagram du calendrier.");
      const fiche = await chargerFiche(cle);
      if (fiche.source.origine !== "publication") throw new ErreurStudio("MOT_REFUSE", "Cette publication est introuvable. Rechargez la page.");
      const p = fiche.source.publication;
      const autres = await depots().publications.lister((x) => x.id !== p.id && !!x.motCommentaire);
      const verdict = verifierMotPublication(p, fiche.entree.premierCommentaire ?? "", autres, { mot, guideId: guideId?.trim() ? guideId : p.guideId });
      if (!verdict.ok) throw new ErreurStudio("MOT_REFUSE", verdict.message);
      // On réécrit la publication entière : `modifier` ne sait pas retirer un champ.
      const { motCommentaire: _m, guideId: _g, ...reste } = p;
      await depots().publications.enregistrer({
        ...reste,
        ...(verdict.motCommentaire ? { motCommentaire: verdict.motCommentaire } : {}),
        ...(verdict.motCommentaire && verdict.guideId ? { guideId: verdict.guideId } : {}),
        modifieLe: new Date().toISOString(),
      });
      revalidatePath("/calendrier");
      return { motCommentaire: verdict.motCommentaire, guideId: verdict.guideId };
    }),
  );
}
