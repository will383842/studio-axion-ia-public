"use client";

/**
 * Lot 9 · à l'affichage de la semaine, relit UNE fois les dates chez le diffuseur pour les publications programmées visibles (20 au plus).
 * Une date changée chez le diffuseur rafraîchit la page. Silencieux : aucun rendu, aucune erreur montrée. Pas de nouvelle relecture avant 2 minutes pour la même plage.
 */
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { relireDatesAction } from "@/app/(studio)/calendrier/actions/relire-dates";

export const DELAI_RELECTURE_MS = 2 * 60_000;
const IDS_MAX = 20;
const dernieres = new Map<string, number>();

function useRouteurOuNul() {
  try {
    return useRouter();
  } catch {
    return null;
  }
}

export async function relireDatesVisibles(ids: readonly string[], rafraichir: () => void, maintenant = Date.now()): Promise<void> {
  const retenus = [...new Set(ids)].slice(0, IDS_MAX);
  if (!retenus.length) return;
  const plage = retenus.slice().sort().join("|");
  const avant = dernieres.get(plage);
  if (avant !== undefined && maintenant - avant < DELAI_RELECTURE_MS) return;
  dernieres.set(plage, maintenant);
  try {
    const r = await relireDatesAction(retenus);
    if (r.ok && r.donnees.datesChangees > 0) rafraichir();
  } catch {
    /* silencieux : la synchro périodique reprendra */
  }
}

export function RelectureAuChargement({ ids }: { ids: readonly string[] }) {
  const routeur = useRouteurOuNul();
  const cle = ids.join("|");
  useEffect(() => {
    void relireDatesVisibles(cle ? cle.split("|") : [], () => routeur?.refresh());
    // Une seule relecture par plage affichée : le routeur change d'identité sans que la plage change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle]);
  return null;
}
