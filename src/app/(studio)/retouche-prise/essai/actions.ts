"use server";
/**
 * P-12B pièce B : action « Tester la retouche » d'une prise.
 *
 * Session exigée. L'identifiant reçu du navigateur doit être celui d'une prise LISTÉE par le serveur : la clé de
 * stockage n'est jamais acceptée telle quelle. C'est le SEUL appelant prévu de `suivreEssaiRetouche`, et il ne part
 * que sur un clic. Aucun réglage n'est écrit, aucun minuteur, aucun appel automatique.
 */
import { depots, ErreurStudio, essayer, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import type { ResultatEssaiRetouche } from "@/services/essai-retouche-prise";
import { suivreEssaiRetouche } from "@/services/essai-retouche-prise";
import { estPriseVideoFA } from "@/services/facecam-animee";

export type { ResultatEssaiRetouche };

/** Nombre de prises proposées à l'essai (les plus récentes), comme la page. */
const PRISES_MAX_ESSAI = 20;

/** Identifiants des prises listées par le serveur : seuls ceux-là sont acceptés par l'action. */
async function identifiantsDesPrises(): Promise<Set<string>> {
  const prises = (await depots().fichiers.lister((f) => estPriseVideoFA(f)))
    .sort((a, b) => (b.creeLe ?? "").localeCompare(a.creeLe ?? ""))
    .slice(0, PRISES_MAX_ESSAI);
  return new Set(prises.map((f) => f.id));
}

/**
 * Lance (ou suit) l'essai de retouche de la prise désignée par son identifiant de fichier. Un identifiant inconnu
 * — dont une clé de stockage venue du navigateur — est refusé AVANT tout appel au service.
 */
export async function demanderEssaiRetoucheAction(identifiant: unknown): Promise<Resultat<ResultatEssaiRetouche>> {
  await exigerSession();
  return essayer(async () => {
    if (typeof identifiant !== "string" || !(await identifiantsDesPrises()).has(identifiant)) {
      throw new ErreurStudio("PRISE_INCONNUE", "Cette prise n'est pas dans la liste.");
    }
    // La clé de stockage est relue côté serveur : elle ne vient jamais du navigateur.
    const prise = await depots().fichiers.obtenir(identifiant);
    if (!prise || !estPriseVideoFA(prise)) throw new ErreurStudio("PRISE_INCONNUE", "Cette prise n'est pas dans la liste.");
    return suivreEssaiRetouche(prise.cleStockage);
  });
}
