/**
 * Bilan de la semaine en version téléphone : même bilan visuel que `BilanSemaine` (cartes en une colonne), sans tableau
 * ni défilement horizontal. Composant serveur pur : mêmes chiffres, aucun code ajouté au navigateur.
 */
import type { BilanSemaine as Bilan } from "@/domaine/calendrier/format-editorial";
import { CorpsBilan } from "./BilanSemaine";

export function BilanCompact({ bilan, total }: { bilan: Bilan; total?: number }) {
  return (
    <section aria-labelledby="bilan-compact-titre" data-bilan-compact="" className="min-w-0">
      <h2 id="bilan-compact-titre" className="mb-2 text-base font-bold">
        Bilan de la semaine
      </h2>
      {bilan.lignes.length === 0 ? <p className="text-sm text-texte-doux">Aucune cible définie pour cette semaine.</p> : <CorpsBilan bilan={bilan} {...(total !== undefined ? { total } : {})} />}
      {bilan.inconnus > 0 && <p className="mt-2 text-xs text-texte-faible">{bilan.inconnus} publication{bilan.inconnus > 1 ? "s" : ""} de format non reconnu non comptée{bilan.inconnus > 1 ? "s" : ""}.</p>}
    </section>
  );
}
