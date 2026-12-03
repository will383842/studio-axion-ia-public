import type { IdReseau } from "@/domaine/types";
import { cn } from "@/lib/cn";
import { chercherDefinitionAffichage } from "@/reseaux/hors-video";

export interface ProprietesPictoReseau {
  reseau: IdReseau;
  taille?: "sm" | "md";
  /** Écrit le nom du réseau à côté du picto (défaut : oui). La couleur n'est jamais seule. */
  avecNom?: boolean;
  className?: string;
}

/**
 * Pictogramme d'un réseau (monogramme plein, sans logo de marque) suivi du nom du réseau.
 * Le fond est la couleur du réseau (`--c`), la lettre prend `--sur-c` (contraste ≥ 4,5:1) ; le nom reste écrit à côté.
 */
export function PictoReseau({ reseau, taille = "md", avecNom = true, className }: ProprietesPictoReseau) {
  const def = chercherDefinitionAffichage(reseau);
  return (
    <span data-reseau={reseau} className={cn("inline-flex items-center gap-1.5", className)}>
      <span
        aria-hidden="true"
        data-picto={reseau}
        className={cn(
          "inline-grid shrink-0 place-items-center border-0 bg-[color:var(--c)] font-extrabold leading-none text-[color:var(--sur-c)]",
          taille === "sm" ? "size-[18px] rounded-[5px] text-[9px]" : "size-[22px] rounded-md text-[11px]",
        )}
      >
        {def?.monogramme ?? "?"}
      </span>
      {avecNom && <span>{def?.nom ?? "Réseau"}</span>}
    </span>
  );
}
