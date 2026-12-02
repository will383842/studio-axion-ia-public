// Mot de commentaire d'une publication : fonctions PURES (T10 PR1). Aucun appel réseau, aucun interrupteur.
import type { Publication } from "../types";
import { cibleDuMot, reseauSite, type ElementCatalogue, type LiaisonMot } from "./cibles-contrat";
import { normaliserMot } from "./mot-normalise";

/** Le mot n'a de sens que sur un post Facebook ou Instagram, jamais sur une Story. */
export function motAdmissible(pub: Pick<Publication, "reseau" | "story">): boolean {
  if (pub.story === true) return false;
  return pub.reseau === "facebook" || pub.reseau === "instagram";
}

/** Texte sans accents, en majuscules, espaces simplifiés (comparaison tolérante). */
function aplatir(texte: string): string {
  return texte.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
}

/** Mot entier dans le texte (jamais au milieu d'un mot plus long). */
function contientMot(texte: string, mot: string): boolean {
  return new RegExp(`(^|[^A-Z0-9])${mot}([^A-Z0-9]|$)`).test(aplatir(texte));
}

/** « comment… » : commente, commentez, commenter, commentaire, « en commentaire »… */
const RE_COMMENT = /(^|[^A-Z0-9])COMMENT[A-Z]*/;
function parleDeCommenter(texte: string): boolean {
  return RE_COMMENT.test(aplatir(texte));
}

export interface ContexteGuideMot {
  readonly liaisons: readonly LiaisonMot[];
  readonly catalogue: readonly ElementCatalogue[];
}

/**
 * Contrôle de la légende d'un post portant un mot. Refuse : réseau/type non admissible, mot absent ou invalide,
 * mot absent de la légende, « comment… » dans la légende ou le 1er commentaire, et (si le contexte est fourni)
 * un mot sans cible, à cible introuvable ou divergente de `guideId`.
 */
export function controlerLegendeMot(
  pub: Pick<Publication, "reseau" | "story" | "motCommentaire" | "guideId">,
  legende: string,
  premierCommentaire: string,
  contexte?: ContexteGuideMot,
): { ok: boolean; raisons: string[] } {
  const raisons: string[] = [];
  if (!motAdmissible(pub)) raisons.push("Le mot n'est admis que sur un post Facebook ou Instagram (pas une Story).");
  const mot = normaliserMot(pub.motCommentaire);
  if (mot === null) {
    raisons.push("Le mot de commentaire est absent ou invalide.");
  } else {
    if (!contientMot(legende, mot)) raisons.push("Le mot n'apparaît pas dans la légende.");
    if (contexte) {
      const reseau = reseauSite(pub.reseau);
      const r = cibleDuMot(mot, reseau ?? "tous", contexte.liaisons, contexte.catalogue, pub.guideId ?? null);
      if (r.element === null) raisons.push("Aucun guide n'est lié à ce mot.");
      else if (r.cibleIntrouvable) raisons.push("Le guide lié à ce mot est introuvable ou inactif.");
      else if (r.divergent) raisons.push("Le mot pointe un autre guide que celui attendu.");
    }
  }
  if (parleDeCommenter(legende)) raisons.push("La légende ne doit pas contenir « comment… ».");
  if (parleDeCommenter(premierCommentaire)) raisons.push("Le 1er commentaire ne doit pas contenir « comment… ».");
  return { ok: raisons.length === 0, raisons };
}
