"use client";

import { useId, useState } from "react";
import { CIBLE_MAX, GROUPES_CIBLES, borneCible, type CiblesFormat as CiblesFormatType, type CleCibleFormat } from "@/domaine/cadence/cibles-format";
import { MonogrammeReseau, nomReseau, styleReseau } from "./CarteEntreeCalendrier";

/**
 * Formulaire des cibles par semaine : un groupe par réseau (couleur, monogramme et nom), un champ numérique de 0 à 99 par format,
 * avec un libellé visible. Le composant est contrôlé : l'enregistrement reste à la charge de la page qui l'utilise.
 */
export function CiblesFormat({ valeurs, onChange, groupes = GROUPES_CIBLES }: { valeurs: CiblesFormatType; onChange: (cle: CleCibleFormat, valeur: number) => void; groupes?: typeof GROUPES_CIBLES }) {
  const idAide = useId();
  // Saisie brute par champ : on peut vider le champ pour retaper ; la borne s'applique à la sortie du champ.
  const [saisies, setSaisies] = useState<Partial<Record<CleCibleFormat, string>>>({});
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <legend className="mb-1 text-sm font-semibold text-texte-doux">Cibles par semaine</legend>
      <p id={idAide} className="text-sm text-texte-doux sm:col-span-2 lg:col-span-3">
        Objectif par semaine, de 0 à {CIBLE_MAX}. Rien ne bloque ce que vous planifiez.
      </p>
      {groupes.map(({ reseau, champs }) => (
        <fieldset key={reseau} data-groupe-cibles={reseau} style={styleReseau(reseau)} className="rounded-lg border border-trait border-l-[5px] border-l-[color:var(--c)] p-2">
          <legend className="flex items-center gap-1.5 px-1 text-sm font-extrabold text-texte">
            <MonogrammeReseau reseau={reseau} taille="sm" /> {nomReseau(reseau)}
          </legend>
          <div className="grid gap-2">
            {champs.map(({ cle, libelle }) => (
              <label key={cle} className="flex items-center justify-between gap-3 text-sm">
                <span>{libelle}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={CIBLE_MAX}
                  step={1}
                  value={saisies[cle] ?? valeurs[cle]}
                  aria-describedby={idAide}
                  onChange={(e) => {
                    const brut = e.target.value;
                    setSaisies((s) => ({ ...s, [cle]: brut }));
                    if (brut !== "") onChange(cle, borneCible(Number(brut)));
                  }}
                  onBlur={(e) => {
                    onChange(cle, borneCible(Number(e.target.value)));
                    setSaisies((s) => {
                      const reste = { ...s };
                      delete reste[cle];
                      return reste;
                    });
                  }}
                  className="min-h-11 w-20 rounded border border-current bg-transparent px-2 py-1 text-right lg:min-h-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </fieldset>
  );
}
