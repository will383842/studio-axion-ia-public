"use client";

/** Plan du jour · « Retirer » une entrée proposée : deux temps EN PAGE (bouton, puis confirmation), jamais de boîte du navigateur. L'entrée est archivée, pas effacée. */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { retirerEntreeProposee } from "@/app/(studio)/calendrier/actions/retirer-proposee";

const BOUTON = "min-h-11 rounded-[10px] border border-trait-fort bg-surface-2 px-4 py-2 text-sm font-bold text-texte hover:bg-surface-3 disabled:opacity-60";

function useRouteurOuNul() {
  try {
    return useRouter();
  } catch {
    return null;
  }
}

export function RetirerProposee({ id, titre }: { id: string; titre: string }) {
  const routeur = useRouteurOuNul();
  const [etape, setEtape] = useState<"repos" | "confirmation">("repos");
  const [enCours, setEnCours] = useState(false);
  const [retour, setRetour] = useState<string | null>(null);

  async function confirmer() {
    if (enCours) return;
    setEnCours(true);
    setRetour(null);
    try {
      const r = await retirerEntreeProposee({ id });
      if (r.ok) {
        setRetour("Entrée retirée.");
        routeur?.refresh();
      } else setRetour(r.message || "Le retrait n'a pas pu être fait. Réessayez.");
    } catch {
      setRetour("Le retrait n'a pas pu être fait. Réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div data-retirer-proposee={id} className="flex flex-col gap-2">
      {etape === "repos" ? (
        <button type="button" onClick={() => setEtape("confirmation")} aria-label={`Retirer l'entrée ${titre}`} className={`${BOUTON} w-fit`}>
          Retirer
        </button>
      ) : (
        <div role="group" aria-label="Confirmation du retrait" className="flex flex-col gap-2 rounded-lg border border-trait-fort p-3">
          <p className="text-sm text-texte">Retirer cette entrée du calendrier ? Elle est archivée, rien n&apos;est effacé.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={enCours} onClick={() => void confirmer()} className={BOUTON}>
              Confirmer le retrait
            </button>
            <button type="button" disabled={enCours} onClick={() => setEtape("repos")} className={BOUTON}>
              Garder
            </button>
          </div>
        </div>
      )}
      {retour && (
        <p role="status" className="text-sm text-texte-doux">
          {retour}
        </p>
      )}
    </div>
  );
}
