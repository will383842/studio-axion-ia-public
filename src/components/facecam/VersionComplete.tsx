"use client";

/**
 * X-27 : « Version complète », sous le bilan d'une vidéo livrée sans retouche du visage parce que la prise est longue.
 * La vidéo actuelle reste en place pendant le travail. Ni durée ni prix.
 */
import { useState } from "react";
import type { Resultat } from "@/services/_commun";

export type EtatVersionComplete = "pret" | "en-cours" | "echec";

type Demander = () => Promise<Resultat<{ travailId: string }>>;

const PANNE = "Un souci est survenu. Réessayez dans un instant.";

const LIBELLES: Record<EtatVersionComplete, string> = { pret: "Version complète", "en-cours": "Version complète en cours", echec: "Réessayer" };

export async function demanderVersionComplete(demander: Demander, poser: (etat: EtatVersionComplete, message?: string) => void): Promise<void> {
  poser("en-cours");
  const r = await demander().catch(() => null);
  if (!r?.ok) poser("echec", r?.message ?? PANNE);
}

export function VueVersionComplete({ etat, message, surClic }: { etat: EtatVersionComplete; message?: string; surClic: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={surClic}
        disabled={etat === "en-cours"}
        className="min-h-11 rounded-full bg-[var(--charte-orange)] px-5 text-base font-semibold text-[var(--sur-orange)] focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--charte-orange)] disabled:opacity-60"
      >
        {LIBELLES[etat]}
      </button>
      <p className="text-sm">Plus long : la vidéo actuelle reste en place pendant ce temps.</p>
      <p aria-live="polite" className="text-sm">
        {etat === "echec" ? message : etat === "en-cours" ? "La version complète se prépare." : ""}
      </p>
    </div>
  );
}

export function VersionComplete({ retoucheSautee, demander }: { retoucheSautee: boolean; demander: Demander }) {
  const [vue, setVue] = useState<{ etat: EtatVersionComplete; message?: string }>({ etat: "pret" });
  if (!retoucheSautee) return null;
  return <VueVersionComplete etat={vue.etat} message={vue.message} surClic={() => void demanderVersionComplete(demander, (etat, message) => setVue({ etat, message }))} />;
}
