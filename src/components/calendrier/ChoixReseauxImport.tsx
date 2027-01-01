/**
 * Pastilles de réseau du formulaire d'import (lot 9). Sans état : l'hôte garde la liste cochée.
 * Un réseau impossible pour le contenu déposé est grisé ET sa raison est écrite à côté (jamais en info-bulle seule) ;
 * la case reste atteignable au clavier (`aria-disabled`, sans effet) et la raison est lue via `aria-describedby`.
 */
import type { IdReseau } from "@/domaine/types";
import { faisabilite, RESEAUX_IMPORT, type FormatImport, type TypeImport } from "@/domaine/calendrier/import-manuel";
import { nomDuReseau } from "@/reseaux/hors-video";
import { PictoReseau } from "./PictoReseau";

/** Raison courte pour laquelle le réseau est grisé ; null si le réseau est possible (ou si rien n'est encore déposé). */
export function raisonGrisee(type: TypeImport | null, format: FormatImport, reseau: IdReseau): string | null {
  if (!type) return null;
  const f = faisabilite(type, format, reseau);
  return f.ok ? null : f.raison;
}

const PASTILLE =
  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-trait-fort bg-surface-1 px-3 text-sm text-texte has-[:checked]:border-accent has-[:checked]:bg-accent-doux has-[:checked]:font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent has-[[aria-disabled=true]]:cursor-not-allowed has-[[aria-disabled=true]]:opacity-60";

export interface PropsChoixReseauxImport {
  reseaux: readonly IdReseau[];
  type: TypeImport | null;
  format: FormatImport;
  onBasculer: (reseau: IdReseau, coche: boolean) => void;
  /** Raisons venues de l'hôte (ex. aucun compte Pinterest relié), qui s'ajoutent à celles du contenu déposé. */
  raisons?: Partial<Record<IdReseau, string>>;
}

export function ChoixReseauxImport({ reseaux, type, format, onBasculer, raisons }: PropsChoixReseauxImport) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
      {RESEAUX_IMPORT.map((r) => {
        const raison = raisonGrisee(type, format, r) ?? raisons?.[r] ?? null;
        const idRaison = `raison-reseau-${r}`;
        return (
          <li key={r} className="flex min-w-0 max-w-full flex-col gap-1">
            <label className={PASTILLE}>
              <input
                type="checkbox"
                name="reseau"
                value={r}
                checked={!raison && reseaux.includes(r)}
                aria-disabled={raison ? "true" : undefined}
                aria-describedby={raison ? idRaison : undefined}
                onChange={(e) => { if (!raison) onBasculer(r, e.target.checked); }}
                className="size-5 accent-orange"
              />
              <PictoReseau reseau={r} taille="sm" avecNom={false} />
              {nomDuReseau(r)}
            </label>
            {raison && (
              <span id={idRaison} data-raison={r} className="max-w-64 px-1 text-xs text-texte-doux">
                {raison}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
