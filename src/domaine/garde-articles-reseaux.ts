/**
 * GARDE « ARTICLES DU GÉNÉRATEUR DE CONTENU » (règle de Will) : jamais d'article (blog, texte long) du générateur de
 * contenu sur Instagram ni sur LinkedIn. PUR : aucune entrée-sortie, importable partout.
 * Les autres réseaux et les autres origines ne changent pas.
 */

/** Origines connues d'un contenu ; toute autre valeur (ou absence) est traitée comme « hors article ». */
export type OrigineContenu = "article" | "generateur" | "article/generateur" | (string & {});

const RESEAUX_SANS_ARTICLE: ReadonlySet<string> = new Set(["instagram", "linkedin"]);
const ORIGINES_ARTICLE: ReadonlySet<string> = new Set(["article", "generateur", "article/generateur", "article-generateur"]);

const normaliser = (s: string): string => s.trim().toLowerCase().replace(/[\s_]+/g, "-");

/** Vrai si l'origine désigne un article du générateur de contenu. */
export function estOrigineArticle(origineContenu: string | null | undefined): boolean {
  return typeof origineContenu === "string" && ORIGINES_ARTICLE.has(normaliser(origineContenu));
}

/** Faux pour une origine « article/générateur » sur Instagram ou LinkedIn ; vrai dans tous les autres cas. */
export function reseauAutoriseAuContenu(reseau: string, origineContenu?: string | null): boolean {
  if (!estOrigineArticle(origineContenu)) return true;
  return !RESEAUX_SANS_ARTICLE.has(normaliser(reseau));
}
