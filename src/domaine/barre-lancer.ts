/**
 * X-22d : la barre « Lancer » d'une retouche. PUR. Un seul bouton principal, toujours la vraie vidéo : l'aperçu est un
 * détour, jamais le chemin normal. `apercu: null` (réglage `facecam.apercuRapide` éteint) : aucun choix d'aperçu.
 */
export interface EtatBarre {
  changements: number;
  enFabrication: boolean;
  premiereVideo: boolean;
  apercu: null | { possible: true } | { possible: false; raison: string };
  enApercu: "aucun" | "en-file" | "en-cours" | "pret" | "echec";
  perime: boolean;
}
export type GesteBarre = "apercu" | "video" | "annuler-apercu" | "reessayer-apercu";
export interface BoutonBarre {
  geste: GesteBarre;
  libelle: string;
  principal: boolean;
  actif: boolean;
  raison?: string;
}

export function gestesDeLaBarre(e: EtatBarre): BoutonBarre[] {
  const pret = !e.enFabrication;
  const aFaire = e.changements > 0;
  const video = (libelle = "Faire la vidéo"): BoutonBarre => ({ geste: "video", libelle, principal: true, actif: pret && aFaire });
  const autre = (geste: GesteBarre, libelle: string): BoutonBarre => ({ geste, libelle, principal: false, actif: pret });
  /** Un aperçu à lancer : grisé avec la phrase du serveur quand il n'est pas possible. */
  const voir = (geste: "apercu" | "reessayer-apercu", libelle: string): BoutonBarre =>
    e.apercu?.possible === false ? { ...autre(geste, libelle), actif: false, raison: e.apercu.raison } : autre(geste, libelle);

  if (!e.apercu || e.premiereVideo) return [video()];
  // Un aperçu en route s'annule même si les choix de l'écran ont été perdus (page rechargée).
  if (e.enApercu === "en-file" || e.enApercu === "en-cours") return [video("Faire la vidéo maintenant"), autre("annuler-apercu", "Annuler l'aperçu")];
  if (!aFaire) return [video()];
  if (e.enApercu === "pret") {
    return e.perime ? [video(), voir("apercu", "Voir un nouvel aperçu")] : [video("C'est bon, faire la vidéo"), autre("annuler-apercu", "Changer autre chose")];
  }
  if (e.enApercu === "echec") return [video(), voir("reessayer-apercu", "Réessayer l'aperçu")];
  return [video(), voir("apercu", "Voir un aperçu d'abord")];
}
