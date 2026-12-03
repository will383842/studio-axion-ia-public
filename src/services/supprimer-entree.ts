/**
 * Z3 · SUPPRIMER une entrée du calendrier. Une entrée à la fois, jamais en masse, après confirmation (côté écran).
 *  - Studio → Zernio : le post est retiré chez le diffuseur par `client.retirer` (relecture comprise) AVANT de retirer l'entrée ; sinon elle reste, signalée.
 *  - Zernio → Studio : inchangé, c'est la règle RAP-3 existante (`introuvableDepuis` / `dernierConstatIntrouvable`, 24 h) ; rien de nouveau ici.
 *  - Désaccord : l'entrée reste visible, avec son champ erreur renseigné et une raison lisible (`signalDesaccord`, affichée en orange).
 * Rien n'est effacé : l'entrée reçoit `retireeLe`. Tout est injecté : aucun appel réseau ici.
 */
import type { Publication } from "@/domaine/types";
import { estErreurZernio } from "@/fournisseurs/publication/zernio-erreurs";
import type { ClientZernio } from "@/fournisseurs/publication/zernio-client";

export interface DepsSuppression {
  publication(id: string): Promise<Publication | null>;
  ecrire(id: string, modif: Partial<Publication>): Promise<void>;
  client: Pick<ClientZernio, "retirer" | "lirePost">;
  /** Les AUTRES lignes rapatriées du même post (même idExterne, réseau et compte), pour les retirer avec la carte visible. */
  autresLignesDuPost?(p: Publication): Promise<Publication[]>;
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
  envoiCoupe: "L'envoi vers le diffuseur est coupé par un réglage : rien n'a été supprimé.",
  essai: "C'est un essai : rien n'est parti vers le réseau, il ne se supprime pas d'ici.",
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
  if (p.via === "simulation") return { ok: false, message: PHRASES_SUPPRESSION.essai };
  const maintenant = d.maintenant();
  // Signal orange : on n'écrit que `erreur` (jamais l'état d'envoi : un « envoyé » le reste).
  const garder = async (message: string): Promise<ResultatSuppression> => {
    await d.ecrire(id, { erreur: message, modifieLe: maintenant });
    return { ok: false, message };
  };
  // Réponse perdue : le post a peut-être été créé chez le diffuseur sans que le Studio le sache. Rien n'est retiré, rien n'est écrit.
  if (!p.idExterne && p.via === "zernio" && (p.etatEnvoi === "en-cours" || p.etatEnvoi === "a-verifier" || p.etatEnvoi === "envoye")) {
    return { ok: false, message: PHRASES_SUPPRESSION.desaccord };
  }
  let message: string = p.idExterne ? PHRASES_SUPPRESSION.faite : PHRASES_SUPPRESSION.faiteLocale;
  if (p.idExterne) {
    let absenceConfirmee = false;
    try {
      await d.client.lirePost(p.idExterne);
    } catch (e) {
      if (estErreurZernio(e) && e.code === "introuvable") absenceConfirmee = true;
      else if (estErreurZernio(e) && e.code === "envoi-coupe") return garder(PHRASES_SUPPRESSION.envoiCoupe);
      else return garder(PHRASES_SUPPRESSION.sansReponse);
    }
    if (absenceConfirmee) {
      message = PHRASES_SUPPRESSION.faiteLocale;
    } else {
      try {
        const r = await d.client.retirer({ postId: p.idExterne, cleJournal: p.cleEnvoi ?? "" });
        if (r.etat === "refuse") return garder(PHRASES_SUPPRESSION.refuse(r.raison));
        if (r.etat === "a-verifier") return garder(PHRASES_SUPPRESSION.desaccord);
      } catch (e) {
        return garder(estErreurZernio(e) && e.code === "envoi-coupe" ? PHRASES_SUPPRESSION.envoiCoupe : PHRASES_SUPPRESSION.sansReponse);
      }
    }
  }
  await d.ecrire(id, { retireeLe: maintenant, modifieLe: maintenant });
  // Les lignes en double (cachées) du même post : sinon elles réapparaissent une fois la carte visible retirée.
  if (p.idExterne && d.autresLignesDuPost) {
    for (const o of await d.autresLignesDuPost(p)) {
      if (o.id !== id && !o.retireeLe) await d.ecrire(o.id, { retireeLe: maintenant, modifieLe: maintenant });
    }
  }
  return { ok: true, message };
}
