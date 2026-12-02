/**
 * Pastilles du calendrier liées au premier commentaire : fonction PURE, sans accès à la base ni au réseau.
 * Règle : le mot à commenter est écrit dans l'image et la légende, JAMAIS « commentez » dans le premier commentaire.
 */

export type EtatPastilleCommentaire = "oui" | "non" | "sans-objet";

export interface EntreePastilleCommentaire {
  /** Identifiant du réseau (« facebook », « instagram », « tiktok »…). */
  reseau: string;
  /** Vrai pour une story : jamais de premier commentaire. */
  story?: boolean;
  /** Le texte du premier commentaire est-il présent (non vide) ? */
  texteCommentaire?: boolean;
  /** Mot à commenter prévu, le cas échéant. */
  mot?: string | null;
}

export interface PastillesCommentaire {
  /** Pastille « 1er commentaire ». */
  commentaire: { etat: EtatPastilleCommentaire; etiquette: string };
  /** Pastille « mot à commenter », seulement Facebook et Instagram, hors story, quand un mot est prévu. */
  mot?: { mot: string; etiquette: string };
}

const SANS_OBJET = new Set(["tiktok", "pinterest", "youtube"]);
const AVEC_MOT = new Set(["facebook", "instagram"]);

export function pastillesCommentaire(e: EntreePastilleCommentaire): PastillesCommentaire {
  const reseau = (e.reseau ?? "").trim().toLowerCase();
  if (e.story || SANS_OBJET.has(reseau)) {
    return { commentaire: { etat: "sans-objet", etiquette: "1er commentaire : sans objet" } };
  }
  const present = e.texteCommentaire === true;
  const resultat: PastillesCommentaire = {
    commentaire: { etat: present ? "oui" : "non", etiquette: `1er commentaire : ${present ? "oui" : "non"}` },
  };
  const mot = (e.mot ?? "").trim();
  if (mot && AVEC_MOT.has(reseau)) {
    resultat.mot = { mot, etiquette: `mot à commenter : ${mot} → guide` };
  }
  return resultat;
}
