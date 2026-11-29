/**
 * THÈME → TABLEAU (T1b) : lit et écrit le réglage `pinterest.tableaux_par_theme` (table des réglages existante, aucune 2e table) et fabrique la ligne du lot donnée à l'import existant. Aucun appel à Zernio ni à Pinterest.
 */
import "server-only";
import type { EpingleDuLot } from "@/domaine/epingles/format-lot";
import {
  CLE_TABLEAUX_PAR_THEME,
  correspondanceEnObjet,
  lireCorrespondanceTableaux,
  lireCorrespondanceTexte,
  tableauDuTheme,
  type Correspondance,
  type LectureCorrespondance,
} from "@/domaine/epingles/tableau-theme";
import { ecrireParametre, ErreurStudio, journaliser, lireParametre } from "../_commun";
import { exigerSession } from "../auth";
import { ligneLotImageArticle } from "./fabriquer-image-article";

/** Longueur maximale du texte saisi (une ligne par thème) : au-delà, aucune lecture, rien n'est écrit. */
export const TEXTE_TABLEAUX_MAX = 20_000;

/**
 * Lit la correspondance enregistrée. Panne de lecture = refus explicite, jamais une table vide silencieuse (sinon on
 * prendrait un tableau au hasard). Ne lève jamais.
 */
export async function lireTableauxParTheme(lire = lireParametre): Promise<LectureCorrespondance> {
  try {
    return lireCorrespondanceTableaux(await lire(CLE_TABLEAUX_PAR_THEME, null));
  } catch {
    return { ok: false, erreurs: ["Réglage des tableaux Pinterest illisible : aucune épingle d'article."] };
  }
}

/**
 * Enregistre la correspondance saisie (une ligne « Thème = Tableau » par thème). Le texte REMPLACE tout : c'est ce que
 * l'écran montre. Un texte vide enregistre `{}` (0 thème), la façon de tout effacer. Une seule écriture complète : deux
 * enregistrements simultanés ne peuvent pas produire une valeur à moitié bonne, aucun verrou nécessaire.
 */
export async function definirTableauxParTheme(texte: unknown): Promise<{ themes: number }> {
  await exigerSession();
  if (typeof texte !== "string" || texte.length > TEXTE_TABLEAUX_MAX) {
    throw new ErreurStudio(
      "TABLEAUX_THEME",
      `La correspondance des tableaux Pinterest doit être un texte de ${TEXTE_TABLEAUX_MAX} signes au plus : rien n'a été enregistré.`,
    );
  }
  const lu = lireCorrespondanceTexte(texte);
  if (!lu.ok) throw new ErreurStudio("TABLEAUX_THEME", `${lu.erreurs.join(" ; ")} : rien n'a été enregistré.`);
  await ecrireParametre(CLE_TABLEAUX_PAR_THEME, correspondanceEnObjet(lu.table));
  await journaliser("reglages", `Pinterest : correspondance thèmes → tableaux enregistrée (${lu.table.size} thèmes)`);
  return { themes: lu.table.size };
}

/**
 * Ligne du lot pour un article, à partir de son thème. PURE : thème inconnu (ou absent) = aucune ligne produite, jamais
 * un tableau par défaut. Recopie les champs via `ligneLotImageArticle` (l'import contrôle ensuite le tableau).
 */
export function ligneLotDepuisTheme(
  t: { theme: string | undefined; titre: string; description: string; url: string; texteAlternatif: string; contenuIA: boolean; cle?: string },
  nomImage: string,
  table: Correspondance,
): { ok: true; ligne: EpingleDuLot } | { ok: false; raison: string } {
  const trouve = tableauDuTheme(t.theme, table);
  if (!trouve.ok) return { ok: false, raison: trouve.raison };
  return {
    ok: true,
    ligne: ligneLotImageArticle(
      {
        titre: t.titre,
        description: t.description,
        url: t.url,
        tableau: trouve.tableau,
        texteAlternatif: t.texteAlternatif,
        contenuIA: t.contenuIA,
        ...(t.cle !== undefined ? { cle: t.cle } : {}),
      },
      nomImage,
    ),
  };
}
