/**
 * Z3 · phrases de la suppression d'une entrée du calendrier. Module PUR, sans import serveur : le service
 * `supprimer-entree` les écrit dans `erreur`, les composants du calendrier les reconnaissent pour allumer le signal orange.
 * `erreur` sert aussi à d'autres échecs (envoi refusé, tampon, réconciliation) : seules ces phrases comptent comme « suppression ».
 * Après un refus transitoire (`sansReponse`, `envoiCoupe`), l'erreur reste jusqu'à une nouvelle suppression réussie
 * (l'entrée reçoit alors `retireeLe`, ce qui masque le signal) ou jusqu'à un retrait.
 */
const DEBUT_REFUSE = "Le diffuseur n'a pas supprimé cette publication (";
const FIN_REFUSE = "). Elle reste au calendrier : retirez-la chez le diffuseur.";

export const PHRASES_SUPPRESSION = {
  introuvable: "Cette publication est introuvable. Rechargez la page.",
  publiee: "Cette publication est déjà en ligne : elle ne se supprime pas d'ici.",
  faite: "C'est fait : la publication est supprimée du calendrier et chez le diffuseur.",
  faiteLocale: "C'est fait : la publication est supprimée du calendrier.",
  desaccord: "Le Studio et le diffuseur ne sont pas d'accord sur cette publication : elle reste au calendrier. Vérifiez-la chez le diffuseur.",
  refuse: (raison: string) => `${DEBUT_REFUSE}${raison}${FIN_REFUSE}`,
  sansReponse: "Le diffuseur n'a pas répondu : la publication n'a pas été supprimée et reste au calendrier. Réessayez plus tard.",
  envoiCoupe: "L'envoi vers le diffuseur est coupé par un réglage : rien n'a été supprimé.",
  essai: "C'est un essai : rien n'est parti vers le réseau, il ne se supprime pas d'ici.",
  absenteDuDiffuseur: "Le diffuseur ne retrouve plus ce post, mais le Studio l'attend encore : à vérifier.",
} as const;

/** Les seules phrases que `supprimerEntree` écrit dans `erreur` (via `garder`). */
const ERREURS_FIXES = [PHRASES_SUPPRESSION.sansReponse, PHRASES_SUPPRESSION.envoiCoupe, PHRASES_SUPPRESSION.desaccord] as const;

/** Vrai si ce texte d'erreur a été posé par une suppression refusée (et non par un autre échec). */
export function estErreurSuppression(texte: string | undefined | null): boolean {
  if (typeof texte !== "string") return false;
  const t = texte.trim();
  if ((ERREURS_FIXES as readonly string[]).includes(t)) return true;
  return t.startsWith(DEBUT_REFUSE) && t.endsWith(FIN_REFUSE);
}
