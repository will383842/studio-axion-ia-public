/**
 * D-09 · règles du titre fixe, PUR (aucun import). Un titre dit une promesse ; il n'est JAMAIS un bandeau de nom.
 * La coupe des lignes est recopiée dans `motion-v4/lot7/TitreFixe.tsx` (le rendu n'importe rien de `src/`) : égalité tenue par un essai.
 */
export const TITRE = Object.freeze({ motsMax: 7, lignesMax: 2, dureeSec: [3, 6] as const });
/** Signes par ligne au plus : au-delà, le corps passerait sous 44 px. */
export const SIGNES_PAR_LIGNE = 23;
/** Signes au plus pour le titre entier, espaces comprises. */
const SIGNES_MAX = 40;
export type RefusTitre = "trop-long" | "nom-de-personne" | "fonction" | "trop-court" | "vide";

const SEUL_SUR_UNE_LIGNE = 14;
const INSEPARABLES = new Set(["de", "le", "la", "et", "à"]);

/** 1 ou 2 lignes, équilibrées, jamais coupées après « de », « le », « la », « et », « à ». */
export function couperTitre(texte: string): string[] {
  const mots = texte.split(/\s+/).filter(Boolean);
  const entier = mots.join(" ");
  if (!entier) return [];
  if (entier.length <= SEUL_SUR_UNE_LIGNE) return [entier];
  let coupe: string[] = [entier];
  let pire = Infinity;
  for (let k = 1; k < mots.length; k++) {
    if (INSEPARABLES.has(mots[k - 1].toLowerCase())) continue;
    const lignes = [mots.slice(0, k).join(" "), mots.slice(k).join(" ")];
    const longue = Math.max(lignes[0].length, lignes[1].length);
    if (longue < pire) [pire, coupe] = [longue, lignes];
  }
  return coupe;
}

/** Mots en minuscules sans accents ni ponctuation, encadrés d'espaces. */
const normer = (t: string) => ` ${t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
/** Fonctions courantes, au masculin et au féminin, sur un texte normé. */
const FONCTION = "(?:(?:co )?(?:directeur|directrice|fondateur|fondatrice|gerant|gerante|president|presidente)|cofondateur|cofondatrice|consultant|consultante|experte? en)";
const EN_TETE = new RegExp(`^ (?:(?:le|la|l|votre|notre) )?${FONCTION} `);
const PARTOUT = new RegExp(` ${FONCTION} `);
const OUTILS = new Set(["avec", "par", "de", "d", "du", "des", "le", "la", "l", "les", "un", "une", "et", "a", "chez", "votre", "notre"]);

/** `null` : le titre est accepté. `nomsInterdits` : les noms de personnes à ne jamais mettre en bandeau. */
export function controlerTitre(texte: string, nomsInterdits: readonly string[]): RefusTitre | null {
  const norme = normer(texte);
  const mots = norme.split(" ").filter(Boolean);
  if (!mots.length) return "vide";
  const parties = new Set(nomsInterdits.flatMap((n) => normer(n).split(" ")).filter((p) => p.length > 1 && !OUTILS.has(p)));
  // Un nom suivi d'une virgule annonce qui parle : c'est un bandeau, quelle que soit la suite.
  if (texte.split(",").slice(0, -1).some((avant) => parties.has(normer(avant).trim().split(" ").at(-1) ?? ""))) return "nom-de-personne";
  if (mots.some((m) => parties.has(m))) {
    // Bandeau de nom : le nom seul, le nom et une fonction, ou le nom et presque rien d'autre.
    const reste = mots.filter((m) => !parties.has(m) && !OUTILS.has(m));
    if (PARTOUT.test(norme) || reste.length <= 2) return "nom-de-personne";
  }
  // Une fonction en tête suivie de deux mots au plus ; au-delà, c'est une phrase.
  const tete = EN_TETE.exec(norme);
  if (tete && norme.slice(tete[0].length).split(" ").filter(Boolean).length <= 2) return "fonction";
  if (mots.length < 2) return "trop-court";
  // Les mots comptés sont ceux écrits (« Axion-IA.com » compte pour un), la ponctuation seule ne compte pas.
  const ecrits = texte.split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m));
  if (ecrits.length > TITRE.motsMax || texte.trim().split(/\s+/).join(" ").length > SIGNES_MAX || couperTitre(texte).some((l) => l.length > SIGNES_PAR_LIGNE)) return "trop-long";
  return null;
}
