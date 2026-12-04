import { Icone } from "@/components/ui/Icone";
import { cn } from "@/lib/cn";
import { FORMATS_AFFICHES, bouge, iconeFormat, type FormatAffiche } from "./formats-visuels";

const BOUGE = "inline-flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded-md bg-texte px-1.5 py-px text-[11px] font-extrabold leading-tight text-surface-1";
const FIXE = "inline-flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded-md border border-trait-fort bg-surface-2 px-1.5 py-px text-[11px] font-bold leading-tight text-texte";

/**
 * Pastille du format d'une carte : foncée avec lecture si le contenu bouge, claire s'il est fixe. Jamais de couleur de réseau.
 * `duree` est déjà lisible (« 45 s ») ; `visuels` : nombre de pages d'un carrousel. Sans état.
 */
export function PastilleFormat({ format, type, duree, visuels, className }: { format: FormatAffiche; type?: string | null; duree?: string | null; visuels?: number | null; className?: string }) {
  const { libelle } = FORMATS_AFFICHES[format];
  const anime = bouge(format, type);
  return (
    <span data-format={format} data-bouge={anime ? "oui" : "non"} className={cn(anime ? BOUGE : FIXE, className)}>
      <Icone nom={iconeFormat(format, type)} size={11} aria-hidden="true" />
      {libelle}
      {visuels ? (
        <>
          <span data-visuels aria-hidden="true" className="font-semibold tabular-nums">
            · {visuels}
          </span>
          <span className="sr-only"> de {visuels} visuels</span>
        </>
      ) : duree ? (
        <>
          <span data-duree aria-hidden="true" className="font-semibold tabular-nums">
            · {duree}
          </span>
          <span className="sr-only">, durée {duree}</span>
        </>
      ) : null}
    </span>
  );
}
