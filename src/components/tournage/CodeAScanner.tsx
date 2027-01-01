"use client";

/**
 * CODE À SCANNER à l'écran : il porte une ADRESSE COURTE du studio, jamais le texte à lire. L'adresse complète est
 * faite dans le navigateur. Noir sur blanc dans tous les thèmes, avec sa marge de quatre modules.
 */
import { useSyncExternalStore } from "react";
import { codeAScanner } from "@/lib/code-a-scanner";

const MARGE = 4;
const sansAbonnement = () => () => undefined;
const origine = () => window.location.origin;

export function CodeAScanner({ chemin, libelle }: { chemin: string; libelle: string }) {
  const base = useSyncExternalStore(sansAbonnement, origine, () => "");
  if (!base) return null;
  const adresse = `${base}${chemin}`;
  const code = codeAScanner(adresse);
  let trace = "";
  for (let y = 0; code && y < code.taille; y++) {
    for (let x = 0; x < code.taille; x++) if (code.noir(x, y)) trace += `M${x + MARGE} ${y + MARGE}h1v1h-1z`;
  }
  const cote = code ? code.taille + 2 * MARGE : 0;
  return (
    <section aria-label={libelle} className="mx-auto mb-6 flex max-w-3xl items-center gap-4 rounded-carte border border-trait bg-surface-1 p-4">
      {code && (
        <svg viewBox={`0 0 ${cote} ${cote}`} role="img" aria-label={libelle} shapeRendering="crispEdges" className="size-48 shrink-0">
          <rect width={cote} height={cote} fill="white" />
          <path d={trace} fill="black" />
        </svg>
      )}
      <div className="min-w-0">
        <p className="text-lg font-semibold text-texte">{libelle}</p>
        <p className="break-all text-[15px] text-texte">{adresse}</p>
        <p className="mt-1 text-[15px] text-texte-doux">La première fois, la tablette vous demandera de vous connecter.</p>
      </div>
    </section>
  );
}
