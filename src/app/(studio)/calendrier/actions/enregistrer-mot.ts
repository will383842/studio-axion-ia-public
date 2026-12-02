"use server";

/**
 * Action serveur du calendrier : enregistrer le mot à commenter (et le guide, facultatif) d'une publication Facebook/Instagram.
 * Rien ne part d'ici : aucun appel réseau, aucun interrupteur allumé, `reponseAutoMot` n'est jamais touché.
 * Session exigée ; refus = phrase claire en français, sans aucune écriture.
 */
import { revalidatePath } from "next/cache";
import { lireCleFiche } from "@/components/calendrier/FicheEntree";
import { exigerSession } from "@/services/auth";
import { chargerFiche, ETATS_ENVOI_CONFIES } from "@/services/calendrier-fiche";
import { lireCiblesSite } from "@/services/cibles-site";
import { verifierMotPublication } from "@/services/mot-publication-saisie";
import type { Publication } from "@/domaine/types";
import { depots, essayer, ErreurStudio, sousVerrou, type Resultat } from "@/services/_commun";

const GUIDE_ID_MAX = 80;
const STATUTS_FERMES: readonly string[] = ["publiee", "publie", "echec", "annule", "annulee"];
const PHRASE_ETAT_CONFIE = "Cette publication est déjà confiée à l'outil de publication ou partie : le mot ne s'y écrit plus. Rien n'a été changé.";

/** Vrai si la publication est confiée à Zernio/Buffer, publiée, en échec ou annulée : plus aucune écriture permise. */
function publicationFigee(p: Pick<Publication, "statut" | "idExterne" | "etatEnvoi">): boolean {
  return (
    p.statut === "programmee" ||
    Boolean(p.idExterne) ||
    ETATS_ENVOI_CONFIES.includes(p.etatEnvoi ?? "") ||
    STATUTS_FERMES.includes(String(p.statut))
  );
}

/** Guide saisi : `undefined` si absent/vide ; refuse tout ce qui n'est pas une chaîne courte. Ne lève jamais autre chose qu'un refus. */
function guideSaisi(brut: unknown): string | undefined {
  if (brut === undefined || brut === null) return undefined;
  if (typeof brut !== "string") throw new ErreurStudio("MOT_REFUSE", "Le guide choisi n'est pas valide. Choisissez-le dans la liste.");
  const g = brut.trim();
  if (g === "") return undefined;
  if (g.length > GUIDE_ID_MAX) throw new ErreurStudio("MOT_REFUSE", `Le guide choisi n'est pas valide (${GUIDE_ID_MAX} caractères au plus).`);
  return g;
}

/** Le guide doit exister (et être actif) dans le catalogue du site ; catalogue illisible = refus clair. Appel réseau : jamais sous verrou. */
async function exigerGuideDuCatalogue(guide: string): Promise<void> {
  let site: Awaited<ReturnType<typeof lireCiblesSite>> = null;
  try {
    site = await lireCiblesSite();
  } catch {
    site = null;
  }
  if (!site) throw new ErreurStudio("MOT_REFUSE", "Le catalogue des guides du site est indisponible : impossible de vérifier le guide. Réessayez dans un instant. Rien n'a été changé.");
  if (!site.catalogue.some((e) => e.code === guide && e.type === "guide" && e.actif)) throw new ErreurStudio("MOT_REFUSE", "Ce guide est introuvable ou inactif dans le catalogue du site. Rien n'a été changé.");
}

export async function enregistrerMotPublicationAction(
  cle: string,
  mot: string,
  guideId?: unknown,
): Promise<Resultat<{ motCommentaire: string | null; guideId: string | null }>> {
  await exigerSession();
  return essayer(async () => {
    const guide = guideSaisi(guideId);
    if (guide !== undefined) await exigerGuideDuCatalogue(guide);
    return sousVerrou(async () => {
      const k = lireCleFiche(cle);
      if (k?.origine !== "publication") throw new ErreurStudio("MOT_REFUSE", "Le mot se saisit sur une publication Facebook ou Instagram du calendrier.");
      const fiche = await chargerFiche(cle);
      if (fiche.source.origine !== "publication") throw new ErreurStudio("MOT_REFUSE", "Cette publication est introuvable. Rechargez la page.");
      if (fiche.entree.confiee || publicationFigee(fiche.source.publication)) throw new ErreurStudio("MOT_REFUSE", PHRASE_ETAT_CONFIE);
      const p = fiche.source.publication;
      // Relecture juste avant de vérifier et d'écrire : d'autres écritures de publication ne passent pas par ce verrou.
      const frais = await depots().publications.obtenir(p.id);
      if (!frais || publicationFigee(frais) || frais.statut !== p.statut || frais.idExterne !== p.idExterne || frais.etatEnvoi !== p.etatEnvoi) {
        throw new ErreurStudio("MOT_REFUSE", "Cette publication vient de changer d'état. Rechargez la page : rien n'a été changé.");
      }
      const autres = await depots().publications.lister((x) => x.id !== frais.id && !!x.motCommentaire);
      const verdict = verifierMotPublication(frais, fiche.entree.premierCommentaire ?? "", autres, { mot, guideId: guide ?? frais.guideId });
      if (!verdict.ok) throw new ErreurStudio("MOT_REFUSE", verdict.message);
      // On réécrit la publication entière : `modifier` ne sait pas retirer un champ.
      const { motCommentaire: _m, guideId: _g, ...reste } = frais;
      await depots().publications.enregistrer({
        ...reste,
        ...(verdict.motCommentaire ? { motCommentaire: verdict.motCommentaire } : {}),
        ...(verdict.motCommentaire && verdict.guideId ? { guideId: verdict.guideId } : {}),
        modifieLe: new Date().toISOString(),
      });
      revalidatePath("/calendrier");
      return { motCommentaire: verdict.motCommentaire, guideId: verdict.guideId };
    });
  });
}
