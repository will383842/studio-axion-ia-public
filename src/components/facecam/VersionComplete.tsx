"use client";

/**
 * X-27 : « Version complète », sous le bilan d'une vidéo livrée sans retouche du visage parce que la prise est longue.
 * La vidéo actuelle reste en place pendant le travail. Ni durée ni prix.
 */
import { useState } from "react";
import type { Resultat } from "@/services/_commun";

export type EtatVersionComplete = "pret" | "en-cours" | "echec";

type Demander = () => Promise<Resultat<{ travailId: string }>>;

/** L'état du travail de version complète, lu par la page ; `null` : aucun. */
export type TravailVersionComplete = { id: string; etat: "en-cours" | "echec" | "fini" } | null;

type Vue = { etat: EtatVersionComplete; message?: string; travailId?: string };

const PANNE = "Un souci est survenu. Réessayez dans un instant.";

const LIBELLES: Record<EtatVersionComplete, string> = { pret: "Version complète", "en-cours": "Version complète en cours", echec: "Réessayer" };

export async function demanderVersionComplete(demander: Demander, poser: (etat: EtatVersionComplete, message?: string) => void): Promise<string | undefined> {
  poser("en-cours");
  const r = await demander().catch(() => null);
  if (r?.ok) return r.donnees.travailId;
  poser("echec", r?.message ?? PANNE);
  return undefined;
}

/** Après un clic, seul l'échec ou la fin du travail demandé libère le bouton ; avant, le travail reçu fait foi. */
export function etatAffiche(vue: Vue, travail: TravailVersionComplete): Vue {
  if (vue.etat === "echec") return vue;
  if (!travail || (vue.etat === "en-cours" && travail.id !== vue.travailId)) return vue;
  if (travail.etat === "echec") return { etat: "echec", message: PANNE };
  return { etat: travail.etat === "fini" ? "pret" : "en-cours" };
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

export function VersionComplete({ retoucheSautee, demander, travail = null }: { retoucheSautee: boolean; demander: Demander; travail?: TravailVersionComplete }) {
  const [vue, setVue] = useState<Vue>({ etat: "pret" });
  if (!retoucheSautee) return null;
  const affiche = etatAffiche(vue, travail);
  const cliquer = async () => {
    const travailId = await demanderVersionComplete(demander, (etat, message) => setVue({ etat, message }));
    if (travailId) setVue({ etat: "en-cours", travailId });
  };
  return <VueVersionComplete etat={affiche.etat} message={affiche.message} surClic={() => void cliquer()} />;
}
