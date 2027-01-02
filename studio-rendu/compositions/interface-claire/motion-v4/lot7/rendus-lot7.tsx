import React from "react";
/**
 * D-09 · RENDUS DU LOT 7 (éteint) : s'inscrit dans `REPLIS_V4` ; le registre n'importe rien d'ici. SANS le geste de vie : un titre qui
 * saute toutes les 0,4 s ne se lit pas. Les mots et les instants sont ceux du plan (secondes), ramenés en images locales.
 */
import { Sequence } from "remotion";
import type { ElementV4Plan } from "../../../../../src/domaine/facecam-animee/plan";
import { REPLIS_V4 } from "../registre-v4";
import { TitreFixe } from "./TitreFixe";
import { BarreRecherche } from "./BarreRecherche";

const FPS_LOT7 = 30;
type Rendu = (e: ElementV4Plan, duree: number) => React.ReactNode;

export const RENDUS_LOT7: Readonly<Record<string, Rendu>> = Object.freeze({
  "titre-fixe": (e: ElementV4Plan, D: number) => <TitreFixe texte={e.mots?.[0] ?? ""} duree={D} />,
  "barre-recherche": (e: ElementV4Plan, D: number) => (
    <BarreRecherche question={e.mots?.[0] ?? ""} instants={(e.instants ?? []).map((t) => Math.max(0, Math.round((t - e.debut) * FPS_LOT7)))} duree={D} />
  ),
});

/** Pose un modèle du lot 7 sur la ligne de temps : mêmes `from`, durée et clé que les 26. */
export function poserLot7(e: ElementV4Plan): React.ReactNode {
  if (!Object.prototype.hasOwnProperty.call(RENDUS_LOT7, e.id)) return null;
  const D = Math.max(1, Math.round((e.fin - e.debut) * FPS_LOT7));
  return (
    <Sequence key={`${e.id}-${e.debut}`} from={Math.round(e.debut * FPS_LOT7)} durationInFrames={D}>
      {RENDUS_LOT7[e.id](e, D)}
    </Sequence>
  );
}

for (const id of Object.keys(RENDUS_LOT7)) REPLIS_V4.set(id, poserLot7);
