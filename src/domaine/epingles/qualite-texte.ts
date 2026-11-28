/**
 * QUALITÉ DU TEXTE D'UNE ÉPINGLE (Q1a, PUR) : lien vers une page précise pour toutes les lignes ; pour une ligne d'article
 * (motCle présent) : mot-clé dans le titre, réponse assez longue, texte alternatif utile. Aucun appel.
 */

/** Longueur minimale d'une description d'article : une vraie réponse, pas un slogan. */
export const DESCRIPTION_ARTICLE_MIN = 120;
/** Longueur minimale du texte alternatif d'une ligne d'article : décrire l'image. */
export const ALT_ARTICLE_MIN = 20;

/** Petits mots ignorés dans la comparaison par mots (accents et majuscules déjà neutralisés). */
const PETITS_MOTS = new Set(["de", "des", "du", "la", "le", "les", "un", "une", "et", "ou", "en", "au", "aux", "pour", "par", "sur", "avec", "a", "l", "d"]);

const sansAccents = (texte: string): string => [...texte.normalize("NFD")].filter((c) => c.charCodeAt(0) < 0x300 || c.charCodeAt(0) > 0x36f).join("");

/** Mots porteurs de sens : minuscules, sans accents, de 2 signes ou plus, hors petits mots. « ia » est gardé. */
export function motsSignificatifs(texte: string): string[] {
  return sansAccents(texte)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((mot) => mot.length >= 2 && !PETITS_MOTS.has(mot));
}

/** Vrai si TOUS les mots significatifs du mot-clé figurent dans le texte (et faux si le mot-clé n'a aucun mot significatif). */
export function contientMotCle(texte: string, motCle: string): boolean {
  const motsDuTexte = new Set(motsSignificatifs(texte));
  const motsDuMotCle = motsSignificatifs(motCle);
  return motsDuMotCle.length > 0 && motsDuMotCle.every((mot) => motsDuTexte.has(mot));
}

/** Vrai si le lien mène à une page précise (pas l'accueil, ni « /fr » ou « /en » seul). */
export function lienVersUnePage(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const segments = u.pathname.split("/").filter((segment) => segment.length > 0);
  const premier = segments[0]?.toLowerCase();
  if (premier === "fr" || premier === "en") segments.shift();
  return segments.length > 0;
}

const normaliserComparaison = (texte: string): string => sansAccents(texte).toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Raisons de refus d'une épingle à la LECTURE du lot : page exacte pour toutes les lignes ; contrôles stricts seulement
 * quand la ligne porte un mot-clé (lignes d'article). Aucune raison = épingle acceptée.
 */
export function raisonsQualiteEpingle(e: { titre: string; description: string; texteAlternatif: string; url: string; motCle?: string }): string[] {
  const raisons: string[] = [];
  if (!lienVersUnePage(e.url)) raisons.push("lien : la page exacte est attendue, pas l'accueil du site");
  if (e.motCle !== undefined) {
    if (!contientMotCle(e.titre, e.motCle)) raisons.push(`titre : le mot-clé « ${e.motCle} » doit y figurer`);
    const motsDuMotCle = new Set(motsSignificatifs(e.motCle));
    const motsDeLaDescription = new Set(motsSignificatifs(e.description));
    if ([...motsDuMotCle].every((mot) => !motsDeLaDescription.has(mot))) raisons.push(`description : le mot-clé « ${e.motCle} » doit y figurer`);
    if (e.description.length < DESCRIPTION_ARTICLE_MIN) raisons.push(`description : ${DESCRIPTION_ARTICLE_MIN} signes au moins (une vraie réponse à la question du dirigeant)`);
    const motsDuTitre = motsSignificatifs(e.titre).join(" ");
    const motsDescription = motsSignificatifs(e.description).join(" ");
    if (motsDuTitre && (motsDescription === motsDuTitre || motsDescription.startsWith(motsDuTitre + " "))) raisons.push("description : elle répète le titre");
    if (e.texteAlternatif.length < ALT_ARTICLE_MIN) raisons.push(`texte alternatif : ${ALT_ARTICLE_MIN} signes au moins (décrire l'image)`);
    if (normaliserComparaison(e.texteAlternatif) === normaliserComparaison(e.titre)) raisons.push("texte alternatif : il recopie le titre");
  }
  return raisons;
}
