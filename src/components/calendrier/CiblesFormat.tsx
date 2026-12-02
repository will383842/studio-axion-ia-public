"use client";

import { useId } from "react";
import {
  CIBLE_MAX,
  CLES_CIBLES_FORMAT,
  ETIQUETTES_CIBLES_FORMAT,
  type CiblesFormat as CiblesFormatType,
  type CleCibleFormat,
} from "@/domaine/cadence/cibles-format";

/**
 * Formulaire des cibles par semaine (par type de contenu et par réseau). Champs numériques 0 à 99, un libellé visible par
 * champ. Le composant est contrôlé : l'enregistrement reste à la charge de la page qui l'utilise.
 */
export function CiblesFormat({ valeurs, onChange }: { valeurs: CiblesFormatType; onChange: (cle: CleCibleFormat, valeur: number) => void }) {
  const idAide = useId();
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-1 text-sm font-semibold text-texte-doux">Cibles par semaine</legend>
      <p id={idAide} className="text-sm text-texte-doux sm:col-span-2">
        Nombre de publications visé chaque semaine, de 0 à {CIBLE_MAX}. Ce sont des objectifs : rien ne bloque ce que vous planifiez.
      </p>
      {CLES_CIBLES_FORMAT.map((cle) => (
        <label key={cle} className="flex items-center justify-between gap-3 text-sm">
          <span>{ETIQUETTES_CIBLES_FORMAT[cle]}</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={CIBLE_MAX}
            step={1}
            value={valeurs[cle]}
            aria-describedby={idAide}
            onChange={(e) => {
              const n = Math.trunc(Number(e.target.value));
              onChange(cle, Number.isFinite(n) ? Math.min(CIBLE_MAX, Math.max(0, n)) : 0);
            }}
            className="w-20 rounded border border-current bg-transparent px-2 py-1 text-right focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          />
        </label>
      ))}
    </fieldset>
  );
}
