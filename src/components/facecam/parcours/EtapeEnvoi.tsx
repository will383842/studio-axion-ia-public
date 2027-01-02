"use client";

/** « J'envoie » de la page unique : les choix facultatifs, repliés, et l'envoi qui ne les attend jamais. */
import { useCallback, useRef } from "react";
import { EnvoiIphone } from "@/components/facecam/EnvoiIphone";
import type { CaptureFacecam } from "@/domaine/captures-facecam";
import type { CleReglage, ReglagesEcran } from "@/domaine/reglages-facecam-ecran";
import type { VueEnvoi } from "@/services/envoi-facecam";
import { CapturesFacecam } from "./CapturesFacecam";
import { ReglagesSimples } from "./ReglagesSimples";

export function EtapeEnvoi({ vue, ouverts, captures }: { vue: VueEnvoi; ouverts: readonly CleReglage[]; captures: CaptureFacecam[] | null }) {
  const choix = useRef<ReglagesEcran>({});
  const lire = useCallback(() => (Object.keys(choix.current).length ? choix.current : undefined), []);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {(ouverts.length > 0 || captures) && (
        <details className="rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
          <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange">
            Avant d&apos;envoyer, si vous voulez
          </summary>
          <div className="mt-2 space-y-4">
            <ReglagesSimples ouverts={ouverts} valeurs={{}} onChange={(c) => (choix.current = c)} />
            {captures && <CapturesFacecam varianteId={vue.varianteId} actif initiales={captures} />}
          </div>
        </details>
      )}
      <EnvoiIphone vue={vue} prefixeVideo="/face-camera/" reglages={lire} />
    </div>
  );
}
