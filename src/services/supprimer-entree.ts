/**
 * Z3 · SUPPRIMER une entrée du calendrier, dans les deux sens. Une entrée à la fois, jamais en masse, après confirmation (côté écran).
 *  - Studio → Zernio : le post est retiré chez le diffuseur par `client.retirer` (relecture comprise) AVANT de retirer l'entrée ; sinon elle reste, signalée.
 *  - Zernio → Studio : un post introuvable chez le diffuseur est signalé au premier constat, retiré de l'entrée au second (jamais sur un seul constat).
 *  - Désaccord : l'entrée reste visible, marquée « à vérifier » avec une raison lisible (`signalDesaccord`, affichée en orange).
 * Rien n'est effacé : l'entrée reçoit `retireeLe`. Tout est injecté : aucun appel réseau ici.
 */
import type { Publication } from "@/domaine/types";
import { estErreurZernio } from "@/fournisseurs/publication/zernio-erreurs";
import type { ClientZernio } from "@/fournisseurs/publication/zernio-client";

export interface DepsSuppression {
  publication(id: string): Promise<Publication | null>;
  ecrire(id: string, modif: Partial<Publication>): Promise<void>;
  client: Pick<ClientZernio, "retirer" | "lirePost">;
  maintenant(): string;
}

export type ResultatSuppression = { ok: true; message: string } | { ok: false; message: string };

export const PHRASES_SUPPRESSION = {
  introuvable: "Cette publication est introuvable. Rechargez la page.",
  publiee: "Cette publication est déjà en ligne : elle ne se supprime pas d'ici.",
  faite: "C'est fait : la publication est supprimée du calendrier et chez le diffuseur.",
  faiteLocale: "C'est fait : la publication est supprimée du calendrier.",
  desaccord: "Le Studio et le diffuseur ne sont pas d'accord sur cette publication : elle reste au calendrier. Vérifiez-la chez le diffuseur.",
  refuse: (raison: string) => `Le diffuseur n'a pas supprimé cette publication (${raison}). Elle reste au calendrier : retirez-la chez le diffuseur.`,
  sansReponse: "Le diffuseur n'a pas répondu : la publication n'a pas été supprimée et reste au calendrier. Réessayez plus tard.",
  absenteDuDiffuseur: "Le diffuseur ne retrouve plus ce post, mais le Studio l'attend encore : à vérifier.",
} as const;

/** Désaccord Studio / diffuseur sur une entrée visible, avec une raison lisible ; `null` si tout est d'accord. */
export function signalDesaccord(p: Pick<Publication, "etatEnvoi" | "erreur" | "retireeLe">): { raison: string } | null {
  if (p.retireeLe || p.etatEnvoi !== "a-verifier") return null;
  return { raison: p.erreur?.trim() || PHRASES_SUPPRESSION.absenteDuDiffuseur };
}

export async function supprimerEntree(d: DepsSuppression, id: string): Promise<ResultatSuppression> {
  const p = await d.publication(id);
  if (!p) return { ok: false, message: PHRASES_SUPPRESSION.introuvable };
  if (p.retireeLe) return { ok: true, message: PHRASES_SUPPRESSION.faiteLocale };
  if (p.statut === "publiee") return { ok: false, message: PHRASES_SUPPRESSION.publiee };
  const maintenant = d.maintenant();
  const garder = async (message: string): Promise<ResultatSuppression> => {
    await d.ecrire(id, { etatEnvoi: "a-verifier", erreur: message, modifieLe: maintenant });
    return { ok: false, message };
  };
  if (p.idExterne) {
    try {
      const r = await d.client.retirer({ postId: p.idExterne, cleJournal: p.cleEnvoi ?? "" });
      if (r.etat === "refuse") return garder(PHRASES_SUPPRESSION.refuse(r.raison));
      if (r.etat === "a-verifier") return garder(PHRASES_SUPPRESSION.desaccord);
    } catch {
      return garder(PHRASES_SUPPRESSION.sansReponse);
    }
  }
  await d.ecrire(id, { retireeLe: maintenant, modifieLe: maintenant });
  return { ok: true, message: p.idExterne ? PHRASES_SUPPRESSION.faite : PHRASES_SUPPRESSION.faiteLocale };
}

/** Lit UN post chez le diffuseur. « introuvable » : signalé au 1er constat, retiré au 2e. Réponse incertaine : rien ne change. */
export async function reconcilierEntree(d: DepsSuppression, id: string): Promise<"accord" | "desaccord" | "retiree" | "incertain"> {
  const p = await d.publication(id);
  if (!p || p.retireeLe || !p.idExterne || p.statut === "publiee") return "accord";
  try {
    await d.client.lirePost(p.idExterne);
  } catch (e) {
    if (!(estErreurZernio(e) && e.code === "introuvable")) return "incertain";
    const maintenant = d.maintenant();
    if ((p.constatsIntrouvable ?? 0) >= 1) {
      await d.ecrire(id, { retireeLe: maintenant, modifieLe: maintenant });
      return "retiree";
    }
    await d.ecrire(id, { etatEnvoi: "a-verifier", erreur: PHRASES_SUPPRESSION.absenteDuDiffuseur, constatsIntrouvable: 1, introuvableDepuis: maintenant, dernierConstatIntrouvable: maintenant, modifieLe: maintenant });
    return "desaccord";
  }
  if (p.etatEnvoi === "a-verifier" && (p.constatsIntrouvable ?? 0) > 0) {
    await d.ecrire(id, { etatEnvoi: undefined, erreur: undefined, introuvableDepuis: undefined, constatsIntrouvable: undefined, dernierConstatIntrouvable: undefined, modifieLe: d.maintenant() });
  }
  return "accord";
}
