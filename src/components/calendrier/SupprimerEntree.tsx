"use client";

/**
 * Z3 · « Supprimer » une entrée du calendrier : bouton, confirmation accessible (rôle alertdialog, focus sur « Annuler », Échap), résultat.
 * Une entrée à la fois. Désaccord avec le diffuseur : l'entrée reste, signalée en orange avec sa raison.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supprimerEntreeAction } from "@/app/(studio)/calendrier/actions/supprimer";
import { cn } from "@/lib/cn";

const BOUTON = "min-h-11 rounded-[10px] border border-trait-fort bg-surface-2 px-4 py-2 text-sm font-bold text-texte hover:bg-surface-3 disabled:opacity-60";

function useRouteurOuNul() {
  try {
    return useRouter();
  } catch {
    return null;
  }
}

export const PHRASE_SUPPRIMER = "Supprimer cette publication ? Elle sera aussi supprimée chez le diffuseur. Cette action ne peut pas être annulée.";

/** Raison lisible du désaccord, en orange (jetons du thème). */
export function SignalDesaccord({ raison }: { raison: string }) {
  return (
    <p role="alert" data-desaccord className="mt-2 rounded-[10px] bg-orange-doux p-2 text-sm font-bold text-orange-vif">
      Pas d&apos;accord avec le diffuseur : {raison}
    </p>
  );
}

export function SupprimerEntree({ publicationId, raisonDesaccord }: { publicationId: string; raisonDesaccord?: string }) {
  const routeur = useRouteurOuNul();
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [retour, setRetour] = useState<string | null>(null);
  const annuler = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (ouvert) annuler.current?.focus();
  }, [ouvert]);

  async function confirmer() {
    if (enCours) return;
    setEnCours(true);
    setRetour(null);
    try {
      const r = await supprimerEntreeAction(publicationId);
      if (r.ok) {
        setOuvert(false);
        if (routeur) routeur.refresh();
        else window.location.reload();
      } else {
        setRetour(r.message || "La suppression n'a pas pu être faite. Réessayez.");
        setOuvert(false);
        routeur?.refresh();
      }
    } catch {
      setRetour("La suppression n'a pas pu être faite. Réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="mt-6 border-t border-trait pt-3">
      {raisonDesaccord && <SignalDesaccord raison={raisonDesaccord} />}
      {!ouvert ? (
        <button type="button" onClick={() => setOuvert(true)} className={cn(BOUTON, "mt-2")}>
          Supprimer
        </button>
      ) : (
        <div role="alertdialog" aria-labelledby={`supp-${publicationId}`} onKeyDown={(e) => { if (e.key === "Escape" && !enCours) setOuvert(false); }} className="mt-2">
          <p id={`supp-${publicationId}`} className="text-sm text-texte">{PHRASE_SUPPRIMER}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => void confirmer()} disabled={enCours} className={BOUTON}>
              Oui, supprimer
            </button>
            <button ref={annuler} type="button" onClick={() => setOuvert(false)} disabled={enCours} className={BOUTON}>
              Annuler
            </button>
          </div>
        </div>
      )}
      {retour && <SignalDesaccord raison={retour} />}
    </div>
  );
}
