"use client";

/** Trois boutons du niveau de retouche du visage. Aucune action serveur : l'écran qui le pose décide quoi faire. */
import type { NiveauRetouche as Niveau } from "@/domaine/retouche-visage";

const CHOIX: readonly [Niveau, string][] = [
  ["aucun", "Aucun"],
  ["naturel", "Naturel"],
  ["soigne", "Soigné"],
];

export function NiveauRetouche({ niveau, onChoisir, occupe }: { niveau: Niveau; onChoisir: (niveau: Niveau) => void; occupe?: boolean }) {
  return (
    <div role="group" aria-label="Retouche du visage" className="grid grid-cols-3 gap-2">
      {CHOIX.map(([valeur, nom]) => (
        <button
          key={valeur}
          type="button"
          aria-pressed={valeur === niveau}
          disabled={occupe}
          onClick={() => onChoisir(valeur)}
          className={`min-h-11 rounded-xl border border-(--charte-noir) px-3 text-base font-semibold disabled:opacity-50 ${valeur === niveau ? "bg-(--charte-orange) text-(--sur-orange)" : "bg-(--charte-ivoire) text-(--charte-noir)"}`}
        >
          {nom}
        </button>
      ))}
    </div>
  );
}
