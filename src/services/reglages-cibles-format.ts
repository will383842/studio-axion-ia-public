/** Cibles par semaine et par format du calendrier : lecture et écriture dans la table des paramètres. Aucun appel externe. */
import "server-only";
import { CIBLES_FORMAT_DEFAUT, ecrireCibles, lireCibles, type CiblesFormat } from "@/domaine/cadence/cibles-format";
import { ecrireParametre, journaliser, lireParametre } from "@/services/_commun";
import { exigerSession } from "@/services/auth";

export const CLE_CIBLES_FORMAT = "calendrier.ciblesFormat";

/** Ne lève jamais : un paramètre absent ou illisible retombe sur les valeurs de départ. */
export async function lireCiblesFormat(): Promise<CiblesFormat> {
  try {
    return lireCibles(await lireParametre<unknown>(CLE_CIBLES_FORMAT, CIBLES_FORMAT_DEFAUT));
  } catch {
    return { ...CIBLES_FORMAT_DEFAUT };
  }
}

export async function enregistrerCiblesFormat(brut: unknown): Promise<CiblesFormat> {
  await exigerSession();
  const propres = ecrireCibles(brut !== null && typeof brut === "object" ? (brut as Record<string, unknown>) : {});
  await ecrireParametre(CLE_CIBLES_FORMAT, propres);
  await journaliser("reglages", "Calendrier : cibles par semaine et par format enregistrées");
  return propres;
}
