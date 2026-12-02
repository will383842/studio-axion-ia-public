/**
 * Pastilles du calendrier liées au premier commentaire : fonction PURE, sans accès à la base ni au réseau.
 * Règle : le mot à commenter est écrit dans l'image et la légende, JAMAIS « commentez » dans le premier commentaire.
 */

export type EtatPastilleCommentaire = "oui" | "non" | "non-evalue" | "sans-objet";

export interface EntreePastilleCommentaire {
  /** Identifiant du réseau (« facebook », « instagram », « tiktok »…). */
  reseau: string;
  /** Vrai pour une story : jamais de premier commentaire. */
  story?: boolean;
  /** Le texte du premier commentaire est-il présent (non vide) ? Absent (undefined) : non évalué, jamais « non ». */
  texteCommentaire?: boolean;
  /** Mot à commenter prévu, le cas échéant. */
  mot?: string | null;
  /** Le mot a-t-il un guide publié lié ? Absent : non évalué (étiquette sans verdict). */
  guide?: "trouve" | "manquant" | "inconnu";
  /** Interrupteur du système des mots (MOTS_ENABLED). */
  systeme?: "allume" | "eteint";
  /** Validations des textes (guide, messages privés). */
  validations?: "ok" | "en-attente";
}

export type EtatPastilleMot = "non-evalue" | "pret" | "manquant" | "non-verifie" | "eteint" | "en-attente";

export interface PastillesCommentaire {
  /** Pastille « 1er commentaire ». */
  commentaire: { etat: EtatPastilleCommentaire; etiquette: string };
  /** Pastille « mot à commenter », seulement Facebook et Instagram, hors story, quand un mot est prévu. */
  mot?: { mot: string; etiquette: string; etat: EtatPastilleMot; alerte: boolean };
}

const SANS_OBJET = new Set(["tiktok", "pinterest", "youtube", "youtube-shorts"]);
const AVEC_MOT = new Set(["facebook", "instagram"]);

export function pastillesCommentaire(e: EntreePastilleCommentaire): PastillesCommentaire {
  const reseau = (e.reseau ?? "").trim().toLowerCase();
  if (e.story || SANS_OBJET.has(reseau)) {
    return { commentaire: { etat: "sans-objet", etiquette: "1er commentaire : sans objet" } };
  }
  const resultat: PastillesCommentaire = {
    commentaire:
      e.texteCommentaire === undefined
        ? { etat: "non-evalue", etiquette: "1er commentaire : à vérifier" }
        : e.texteCommentaire
          ? { etat: "oui", etiquette: "1er commentaire : oui" }
          : { etat: "non", etiquette: "1er commentaire : non" },
  };
  const mot = (e.mot ?? "").trim();
  if (mot && AVEC_MOT.has(reseau)) {
    resultat.mot = pastilleMot(mot, e);
  }
  return resultat;
}

/**
 * « Prêt » seulement si guide trouvé ET système allumé ET validations ok : rien n'est déclaré prêt sans preuve.
 * Ordre du verdict : guide manquant, guide non vérifié, système éteint ou non vérifié, validations en attente ou non vérifiées.
 * `alerte` (vrai pour tout verdict autre que « prêt » ou « non évalué ») : la carte l'affiche en orange #c2410c sur #fff1e6.
 */
function pastilleMot(mot: string, e: EntreePastilleCommentaire): NonNullable<PastillesCommentaire["mot"]> {
  const ok = (etat: EtatPastilleMot, etiquette: string, alerte: boolean) => ({ mot, etiquette, etat, alerte });
  if (e.guide === undefined) return ok("non-evalue", `mot à commenter : ${mot} → guide non vérifié`, false);
  if (e.guide === "manquant") return ok("manquant", `mot ${mot} → guide MANQUANT`, true);
  if (e.guide === "inconnu") return ok("non-verifie", `mot ${mot} → guide non vérifié`, true);
  if (e.systeme === "eteint") return ok("eteint", `mot ${mot} → guide trouvé · système éteint`, true);
  if (e.systeme !== "allume") return ok("non-verifie", `mot ${mot} → guide trouvé · système non vérifié`, true);
  if (e.validations === "en-attente") return ok("en-attente", `mot ${mot} → guide trouvé · validations en attente`, true);
  if (e.validations !== "ok") return ok("non-verifie", `mot ${mot} → guide trouvé · validations non vérifiées`, true);
  return ok("pret", `mot ${mot} → guide trouvé · prêt`, false);
}

/*
 * ORIGINE DES DONNÉES AU CÂBLAGE (pas de câblage ici) :
 * - guide : `cibleDuMot(mot, reseau, liaisons, catalogue)` dans src/domaine/guide-reseau/cibles-contrat.ts ; `element` non nul
 *   et `cibleIntrouvable` faux => « trouve » ; `cibleIntrouvable` vrai ou aucune ligne => « manquant » ; liaisons/catalogue
 *   illisibles => « inconnu ».
 * - systeme : `motsActif(env)` (variable MOTS_ENABLED), exposé par `lireVueMots().interrupteurAllume` (src/services/mots-service.ts) ;
 *   `toutArrete` vrai => « eteint ».
 * - validations : `lireVueMots().guideValide` (pas `guidePerime`) et `adresseRefuseeValide` / `formulations[].valide` => « ok » si tout est vrai.
 */
