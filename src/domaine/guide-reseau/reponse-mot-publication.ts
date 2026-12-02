// Réponse privée au mot d'une publication (T10 PR3) : DÉCISION PURE. Aucun réseau, aucune base, aucune lecture d'environnement.
// Le mot comparé est celui de CETTE publication (retrouvée par l'identifiant du post chez la plateforme), jamais celui d'une autre.
// Rien ne part si : interrupteur global éteint, réseau ni Facebook ni Instagram, Story, publication inactive, `reponseAutoMot` pas
// exactement `true` (alors hors périmètre : parcours historique inchangé), commentaire qui n'est pas EXACTEMENT le mot (comparaison normalisée), guide absent, personne déjà servie.
// Aucune donnée de personne n'entre ici : seulement des booléens et des codes.
import type { Publication } from "../types";
import { motAdmissible } from "./mot-publication";
import { normaliserMot } from "./mot-normalise";
import { listerMotsPublications } from "./registre-mots-publication";

/** Les seuls champs lus d'une publication. */
export type PublicationReponseMot = Pick<
  Publication,
  "id" | "reseau" | "statut" | "via" | "story" | "motCommentaire" | "guideId" | "retireeLe" | "idPostPlateforme" | "reponseAutoMot"
>;

export type MotifSilenceMot =
  | "interrupteur_eteint"
  | "reseau_non_admis"
  | "publication_inactive"
  | "publication_ambigue"
  | "mot_different"
  | "guide_absent"
  | "deja_servi"
  | "commentaire_sans_id"
  | "indisponible";

export type DecisionReponseMot =
  /** Aucune publication portant un mot pour ce post : le parcours existant continue comme avant, inchangé. */
  | { action: "hors_perimetre" }
  /** Le mot d'une publication est en jeu mais RIEN ne doit partir : le commentaire est écarté. */
  | { action: "silence"; motif: MotifSilenceMot }
  | { action: "repondre"; publicationId: string; mot: string; guideId: string };

export interface EntreeDecisionReponseMot {
  /** Interrupteur global existant du parcours (éteint par défaut). */
  readonly interrupteurGlobal: boolean;
  /** Réseau du commentaire reçu. */
  readonly reseau: string;
  /** Identifiant du post chez la plateforme, tel que reçu avec le commentaire. */
  readonly idPostPlateforme: string | null | undefined;
  /** Texte du commentaire (jamais conservé, jamais journalisé). */
  readonly texteCommentaire: string | null | undefined;
  readonly publications: readonly PublicationReponseMot[];
  /** Cette personne a déjà été servie pour cette publication (par un AUTRE commentaire). Calculé par l'appelant. */
  readonly dejaServi: boolean;
}

const idPost = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

export function decisionReponseMot(e: EntreeDecisionReponseMot): DecisionReponseMot {
  const post = idPost(e.idPostPlateforme);
  if (post === null) return { action: "hors_perimetre" };
  // Publications portant CE post chez la plateforme, un mot ET `reponseAutoMot === true` (même celles que le registre écarte : Story, retirée, échec…).
  // Éteint par défaut = RIEN ne change : sans `reponseAutoMot` à vrai, la publication est hors périmètre et le commentaire suit le parcours historique.
  const liees = e.publications.filter((p) => idPost(p.idPostPlateforme) === post && p.reponseAutoMot === true && p.motCommentaire !== undefined && p.motCommentaire !== null && String(p.motCommentaire).trim() !== "");
  if (liees.length === 0) return { action: "hors_perimetre" };
  if (!e.interrupteurGlobal) return { action: "silence", motif: "interrupteur_eteint" };
  if (e.reseau !== "facebook" && e.reseau !== "instagram") return { action: "silence", motif: "reseau_non_admis" };
  if (liees.some((p) => !motAdmissible(p) || p.reseau !== e.reseau)) return { action: "silence", motif: "reseau_non_admis" };
  const actives = listerMotsPublications(liees);
  if (actives.length === 0) return { action: "silence", motif: "publication_inactive" };
  if (actives.length > 1) return { action: "silence", motif: "publication_ambigue" };
  const entree = actives[0];
  // Le commentaire doit être EXACTEMENT le mot (normalisé) : « guide ! » oui, « GUIDE merci » ou « guides » non.
  if (normaliserMot(e.texteCommentaire) !== entree.mot) return { action: "silence", motif: "mot_different" };
  if (entree.guideId === null) return { action: "silence", motif: "guide_absent" };
  if (e.dejaServi) return { action: "silence", motif: "deja_servi" };
  return { action: "repondre", publicationId: entree.publicationId, mot: entree.mot, guideId: entree.guideId };
}
