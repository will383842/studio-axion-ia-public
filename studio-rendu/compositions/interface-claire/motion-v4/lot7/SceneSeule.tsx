import React from "react";
/**
 * D-16b · LA SCÈNE SEULE, pour les trois images du « oui » : la scène à sa place sur fond ivoire, une silhouette grise UNIE
 * là où sera la personne, une barre à la place des sous-titres. Aucune prise, aucun visage.
 */
import { AbsoluteFill } from "remotion";
import type { SceneInventee as Scene } from "../../../../../src/domaine/scene-inventee";
import { COULEURS, Polices } from "../lot1/commun-lot1";
import { SceneInventee } from "./SceneInventee";

/** `instants` : images locales ; `duree` : images. */
export type PropsSceneSeule = { scene?: Scene; instants: number[]; duree: number };
export const FORMAT_SCENE_SEULE = { width: 1080, height: 1920, fps: 30, durationInFrames: 120 } as const;
export const DEFAUTS_SCENE_SEULE: PropsSceneSeule = { instants: [], duree: FORMAT_SCENE_SEULE.durationInFrames };
export const metaSceneSeule = ({ props }: { props: PropsSceneSeule }) => ({ durationInFrames: Math.max(1, Math.round(props.duree)) });

export function SceneSeule({ scene, instants, duree }: PropsSceneSeule) {
  return (
    <AbsoluteFill style={{ background: COULEURS.IVOIRE }}>
      <Polices>
        <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0 }} fill={COULEURS.GRIS}>
          <rect x={280} y={695} width={520} height={52} rx={26} />
          <circle cx={540} cy={1150} r={190} />
          <path d="M140 1920 V1640 C140 1470 320 1390 540 1390 C760 1390 940 1470 940 1640 V1920 Z" />
        </svg>
        <SceneInventee scene={scene} instants={instants} duree={duree} />
      </Polices>
    </AbsoluteFill>
  );
}
