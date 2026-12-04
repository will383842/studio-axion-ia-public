/**
 * S-14-c2 pièce A : aperçu commun ajouté seulement porte unique allumée et générateur donné. ÉTEINT : aucun appelant (la route le branchera, pièce B). Aucun appel payant, aucune écriture.
 */
import type { PlanValide } from "@/briques/plan-scenes/schema";
import { apercuCommun, type ApercuCommun } from "./apercu-commun";
import { porteUniqueActive } from "./routeur";
import type { LireReglage } from "./generateurs";
import type { ApercuRetouche } from "./service";

export const INSTANT_MAX_MS = 36_000_000;

export function instantValide(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= INSTANT_MAX_MS ? v : null;
}

export async function avecApercuCommun(
  r: ApercuRetouche,
  e: { generateur: string | undefined; videoId: string; instantMs?: unknown },
  deps: { lire: LireReglage; lireVersionChoisie: (videoId: string) => Promise<{ plan: PlanValide } | null> },
): Promise<ApercuRetouche & { commun?: ApercuCommun }> {
  if (e.generateur === undefined) return r;
  if (!(await porteUniqueActive(deps.lire))) return r;
  const courante = await Promise.resolve()
    .then(() => deps.lireVersionChoisie(e.videoId))
    .catch(() => null);
  const ms = instantValide(e.instantMs);
  const commun = apercuCommun({
    generateur: e.generateur,
    format: e.generateur,
    operations: r.operations,
    impact: courante ? r.impact : null,
    plan: courante?.plan ?? null,
    instant: ms === null ? null : { ms },
  });
  return { ...r, commun };
}
