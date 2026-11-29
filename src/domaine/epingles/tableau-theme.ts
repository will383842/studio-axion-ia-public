/**
 * THÈME D'ARTICLE → TABLEAU PINTEREST (T1a), PUR. La correspondance vit dans le réglage
 * `pinterest.tableaux_par_theme` (table des réglages existante). Thème inconnu = refus, jamais de tableau par
 * défaut. L'import vérifie ensuite que le tableau existe et est public.
 */
import { motsInterditsEnvoiZernio } from "../../fournisseurs/publication/mots-interdits-envoi";
import { contientPrix } from "./prix";

export const CLE_TABLEAUX_PAR_THEME = "pinterest.tableaux_par_theme";
export const THEMES_MAX = 60;
export const NOM_TABLEAU_MAX = 100;
export const THEME_MAX = 80;

// Marques combinantes (accents) retirées après NFD.
const ACCENTS = /\p{M}/gu;

/** Forme de comparaison d'un thème : minuscules, sans accents, « & » = « et », tout le reste en un seul « - ». */
export function cleTheme(theme: string): string {
  return theme
    .toLowerCase()
    .normalize("NFD")
    .replace(ACCENTS, "")
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Espaces réduits : les suites d'espaces deviennent une espace, début et fin retirés. */
const espacesReduits = (s: string): string => s.replace(/\s+/g, " ").trim();

/** clé (cleTheme) → libellé saisi et nom du tableau, tous deux à espaces réduits. */
export type Correspondance = ReadonlyMap<string, { theme: string; tableau: string }>;

export type LectureCorrespondance = { ok: true; table: Correspondance } | { ok: false; erreurs: string[] };

const ERREUR_FORME = "La correspondance doit être une liste « thème → tableau ».";

/**
 * Lit la correspondance enregistrée dans le réglage (objet { thème: tableau }). Ne lève jamais. Tout ou rien : une
 * seule entrée fautive rend la lecture entière fausse, on n'enregistre jamais une correspondance à moitié bonne.
 */
export function lireCorrespondanceTableaux(brut: unknown): LectureCorrespondance {
  if (brut === undefined || brut === null) return { ok: true, table: new Map() };
  if (typeof brut !== "object" || Array.isArray(brut)) return { ok: false, erreurs: [ERREUR_FORME] };

  const entrees = Object.entries(brut as Record<string, unknown>);
  const erreurs: string[] = [];
  if (entrees.length > THEMES_MAX) erreurs.push(`Au plus ${THEMES_MAX} thèmes dans la correspondance.`);

  const table = new Map<string, { theme: string; tableau: string }>();
  for (const [cle, valeur] of entrees) {
    const theme = espacesReduits(cle);
    const cleNorm = cleTheme(theme);
    if (!cleNorm) {
      erreurs.push("thème vide : aucune correspondance possible");
      continue;
    }
    if (theme.length > THEME_MAX) erreurs.push(`thème « ${theme} » : ${THEME_MAX} signes au plus`);
    if (typeof valeur !== "string") {
      erreurs.push(`thème « ${theme} » : nom de tableau manquant`);
      continue;
    }
    const tableau = espacesReduits(valeur);
    if (!tableau) {
      erreurs.push(`thème « ${theme} » : nom de tableau vide`);
      continue;
    }
    if (tableau.length > NOM_TABLEAU_MAX) erreurs.push(`thème « ${theme} » : nom de tableau de ${NOM_TABLEAU_MAX} signes au plus`);
    if (motsInterditsEnvoiZernio(theme).length > 0 || motsInterditsEnvoiZernio(tableau).length > 0) {
      erreurs.push(`thème « ${theme} » : mot interdit`);
    }
    if (contientPrix(theme) || contientPrix(tableau)) erreurs.push(`thème « ${theme} » : prix interdit`);
    if (table.has(cleNorm)) {
      erreurs.push(`thème « ${theme} » en double`);
      continue;
    }
    table.set(cleNorm, { theme, tableau });
  }
  return erreurs.length > 0 ? { ok: false, erreurs } : { ok: true, table };
}

/**
 * Lit la correspondance en texte : une ligne par thème, « Thème = Nom du tableau » (premier « = » seulement).
 * Lignes vides et lignes commençant par « # » ignorées. Puis mêmes contrôles que `lireCorrespondanceTableaux`.
 */
export function lireCorrespondanceTexte(texte: string): LectureCorrespondance {
  const parCle = new Map<string, { theme: string; tableau: string }>();
  const erreurs: string[] = [];
  const lignes = texte.split("\n");
  for (const [i, ligne] of lignes.entries()) {
    const l = ligne.trim();
    if (!l || l.startsWith("#")) continue;
    const pos = l.indexOf("=");
    if (pos < 0) {
      erreurs.push(`ligne ${i + 1} : « Thème = Tableau » attendu`);
      continue;
    }
    const theme = l.slice(0, pos).trim();
    const tableau = l.slice(pos + 1).trim();
    const cle = cleTheme(theme);
    // Deux lignes au même thème ne doivent pas s'écraser en silence : la dernière gagne sinon.
    if (cle && parCle.has(cle)) {
      erreurs.push(`ligne ${i + 1} : thème « ${theme} » en double`);
      continue;
    }
    parCle.set(cle, { theme, tableau });
  }
  if (erreurs.length > 0) return { ok: false, erreurs };
  return lireCorrespondanceTableaux(Object.fromEntries([...parCle.values()].map(({ theme, tableau }) => [theme, tableau])));
}

/** L'inverse : lignes « theme = tableau » triées par cleTheme (sert à pré-remplir l'écran). */
export function correspondanceEnTexte(table: Correspondance): string {
  return [...table.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([, { theme, tableau }]) => `${theme} = ${tableau}`)
    .join("\n");
}

/** Forme enregistrée dans le réglage : { thème: tableau }. */
export function correspondanceEnObjet(table: Correspondance): Record<string, string> {
  return Object.fromEntries([...table.values()].map(({ theme, tableau }) => [theme, tableau]));
}

/**
 * Nom du tableau pour le thème d'un article. Aucun repli : thème absent, vide ou inconnu = refus (jamais un tableau
 * par défaut, jamais le premier tableau de la correspondance).
 */
export function tableauDuTheme(
  theme: string | undefined | null,
  table: Correspondance,
): { ok: true; tableau: string } | { ok: false; raison: string } {
  const libelle = espacesReduits(theme ?? "");
  const cle = cleTheme(libelle);
  if (!cle) return { ok: false, raison: "thème de l'article manquant : aucune épingle" };
  const trouve = table.get(cle);
  if (!trouve) return { ok: false, raison: `thème « ${libelle} » : aucun tableau Pinterest associé (Réglages › Pinterest)` };
  return { ok: true, tableau: trouve.tableau };
}

/**
 * Noms des tableaux publics reliés (service Pinterest, non déconnectés, identifiant de tableau). Le nom lisible est
 * la partie après le premier « · » (même règle que l'import). Sert seulement à l'écran.
 */
export function nomsTableauxPinterest(canaux: readonly { id: string; service: string; nom: string; deconnecte?: boolean }[]): string[] {
  const parCle = new Map<string, string>();
  for (const c of canaux) {
    if (c.service !== "pinterest" || c.deconnecte || !c.id.includes(":pin:")) continue;
    const nom = c.nom.split(" · ").slice(1).join(" · ").trim();
    if (!nom) continue;
    const cle = nom.toLowerCase();
    if (!parCle.has(cle)) parCle.set(cle, nom);
  }
  return [...parCle.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([, nom]) => nom);
}
