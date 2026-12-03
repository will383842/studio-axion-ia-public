"use client";

/**
 * LES VARIANTES PAR RÉSEAU, dans « Corriger à la main » : chacune est affichée en entier, modifiable, avec ses
 * défauts (quelle phrase pose problème). « Enregistrer » refait les MÊMES contrôles que l'écriture
 * (`controlerVariante`) : le vouvoiement reste obligatoire, une variante qui tutoie n'est jamais enregistrée.
 */
import { useState } from "react";
import { Bouton } from "@/components/ui/Bouton";
import { controlerVariante } from "@/domaine/scripts-tableau-controles";
import { RESEAUX_SCRIPT_INFOS, type AffirmationScript, type SourceChiffre, type VarianteScript } from "@/domaine/scripts-tableau";

export function VariantesACorriger({
  variantes,
  sources = [],
  affirmations,
  onEnregistrer,
}: {
  variantes: readonly VarianteScript[];
  sources?: readonly SourceChiffre[];
  affirmations?: readonly AffirmationScript[];
  onEnregistrer?: (variantes: VarianteScript[]) => void;
}) {
  const [textes, setTextes] = useState<string[]>(() => variantes.map((v) => v.texteDit));
  const [refus, setRefus] = useState<string[][] | null>(null);
  const [enregistree, setEnregistree] = useState(false);
  if (!variantes.length) return null;

  const defautsDe = (i: number) =>
    controlerVariante(textes[i] ?? "", variantes[i].reseau, sources, affirmations)
      .filter((d) => d.eliminatoire)
      .map((d) => d.message);

  function enregistrer() {
    const tous = variantes.map((_, i) => defautsDe(i));
    setRefus(tous);
    if (tous.some((d) => d.length)) {
      setEnregistree(false);
      return;
    }
    setEnregistree(true);
    onEnregistrer?.(variantes.map((v, i) => ({ ...v, texteDit: textes[i] })));
  }

  return (
    <section aria-label="Les variantes par réseau" className="space-y-3">
      <h2 className="text-sm font-semibold text-texte-doux">Les variantes par réseau</h2>
      {variantes.map((v, i) => {
        const defauts = refus ? refus[i] : defautsDe(i);
        return (
          <div key={v.reseau} data-variante={v.reseau} className="space-y-2 rounded-2xl border border-trait bg-surface-1 px-4 py-3">
            <label className="block text-sm font-semibold text-texte-doux" htmlFor={`variante-${v.reseau}`}>
              {RESEAUX_SCRIPT_INFOS[v.reseau].libelle}
            </label>
            {v.changements && <p className="text-sm text-texte-doux">{v.changements}</p>}
            <textarea
              id={`variante-${v.reseau}`}
              className="min-h-32 w-full rounded-xl border border-trait bg-surface-0 px-3 py-2 text-[15px] text-texte"
              value={textes[i] ?? ""}
              onChange={(e) => {
                setTextes((t) => t.map((x, j) => (j === i ? e.target.value : x)));
                setEnregistree(false);
                setRefus(null);
              }}
            />
            {defauts.length > 0 && (
              <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-brique">
                {defauts.map((m, j) => (
                  <li key={j}>{m}</li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <div className="flex items-center gap-3">
        <Bouton variante="secondaire" onClick={enregistrer}>
          Enregistrer les variantes
        </Bouton>
        {enregistree && <p className="text-sm text-texte-doux">Variantes enregistrées : elles passent les contrôles.</p>}
      </div>
    </section>
  );
}
