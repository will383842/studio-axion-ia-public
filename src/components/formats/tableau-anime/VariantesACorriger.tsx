"use client";

/**
 * LES VARIANTES PAR RÉSEAU, dans « Corriger à la main » : chacune est affichée en entier, modifiable, avec ses
 * défauts (quelle phrase pose problème). Une variante ÉCARTÉE par les contrôles (elle tutoie, par exemple) est montrée
 * aussi, marquée comme écartée : une fois corrigée et contrôlée, elle redevient utilisable. « Enregistrer » refait les
 * MÊMES contrôles que l'écriture (`controlerVariante`) : le vouvoiement reste obligatoire, une variante qui tutoie
 * n'est jamais enregistrée. Seul `onEnregistrer` garde le résultat (rien n'est dit « enregistré » sans lui).
 * Le parent pose une `key` liée à la version écrite : une autre écriture repart de ses propres textes.
 */
import { useState } from "react";
import { Bouton } from "@/components/ui/Bouton";
import { controlerVariante } from "@/domaine/scripts-tableau-controles";
import { RESEAUX_SCRIPT_INFOS, type AffirmationScript, type SourceChiffre, type VarianteEcartee, type VarianteScript } from "@/domaine/scripts-tableau";

export function VariantesACorriger({
  variantes,
  ecartees = [],
  sources = [],
  affirmations,
  onEnregistrer,
}: {
  variantes: readonly VarianteScript[];
  /** Les variantes écartées par les contrôles : visibles, corrigeables, jamais livrées telles quelles. */
  ecartees?: readonly VarianteEcartee[];
  sources?: readonly SourceChiffre[];
  affirmations?: readonly AffirmationScript[];
  /** Appelé avec TOUTES les variantes (saines, corrigées, ex-écartées) quand elles passent les contrôles. */
  onEnregistrer: (variantes: VarianteScript[]) => void;
}) {
  const toutes: (VarianteScript & { ecartee: boolean })[] = [...variantes.map((v) => ({ ...v, ecartee: false })), ...ecartees.map((v) => ({ reseau: v.reseau, changements: v.changements, texteDit: v.texteDit, ecartee: true }))];
  const [textes, setTextes] = useState<string[]>(() => toutes.map((v) => v.texteDit));
  /** Les défauts relevés au clic sur « Enregistrer » : seuls ceux-là sont annoncés comme une alerte. */
  const [refus, setRefus] = useState<string[][] | null>(null);
  const [enregistree, setEnregistree] = useState(false);
  if (!toutes.length) return null;

  const defautsDe = (i: number) =>
    controlerVariante(textes[i] ?? "", toutes[i].reseau, sources, affirmations)
      .filter((d) => d.eliminatoire)
      .map((d) => d.message);

  function enregistrer() {
    const tous = toutes.map((_, i) => defautsDe(i));
    setRefus(tous);
    if (tous.some((d) => d.length)) {
      setEnregistree(false);
      return;
    }
    setEnregistree(true);
    onEnregistrer(toutes.map((v, i) => ({ reseau: v.reseau, changements: v.changements, texteDit: textes[i] })));
  }

  return (
    <section aria-label="Les variantes par réseau" className="space-y-3">
      <h2 className="text-sm font-semibold text-texte-doux">Les variantes par réseau</h2>
      {toutes.map((v, i) => {
        const defauts = refus ? refus[i] : defautsDe(i);
        const idChamp = `variante-${v.reseau}`;
        const idDefauts = `${idChamp}-defauts`;
        const idChangements = `${idChamp}-changements`;
        const invalide = defauts.length > 0;
        const decrit = [v.changements ? idChangements : "", invalide ? idDefauts : ""].filter(Boolean).join(" ") || undefined;
        return (
          <div key={v.reseau} data-variante={v.reseau} className="space-y-2 rounded-2xl border border-trait bg-surface-1 px-4 py-3">
            <label className="block text-sm font-semibold text-texte-doux" htmlFor={idChamp}>
              {RESEAUX_SCRIPT_INFOS[v.reseau].libelle}
              {v.ecartee && <span className="ml-2 font-normal text-brique">(écartée : à corriger)</span>}
            </label>
            {v.changements && (
              <p id={idChangements} className="text-sm text-texte-doux">
                {v.changements}
              </p>
            )}
            <textarea
              id={idChamp}
              className="min-h-32 w-full rounded-xl border border-trait bg-surface-0 px-3 py-2 text-[15px] text-texte"
              value={textes[i] ?? ""}
              aria-invalid={invalide || undefined}
              aria-describedby={decrit}
              onChange={(e) => {
                setTextes((t) => t.map((x, j) => (j === i ? e.target.value : x)));
                setEnregistree(false);
                setRefus(null);
              }}
            />
            {/* Recalculés à chaque frappe : annonce polie ; l'alerte n'apparaît qu'après le clic sur « Enregistrer ». */}
            <ul id={idDefauts} role={refus && invalide ? "alert" : undefined} aria-live={refus ? undefined : "polite"} className="list-disc space-y-1 pl-5 text-sm text-brique empty:hidden">
              {defauts.map((m, j) => (
                <li key={j}>{m}</li>
              ))}
            </ul>
          </div>
        );
      })}
      <div className="flex items-center gap-3">
        <Bouton variante="secondaire" onClick={enregistrer}>
          Enregistrer les variantes
        </Bouton>
        {enregistree && (
          <p role="status" className="text-sm text-texte-doux">
            Variantes enregistrées : elles passent les contrôles.
          </p>
        )}
      </div>
    </section>
  );
}
