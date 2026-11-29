/**
 * FICHE 08 (effets V4) : flou de mouvement MAISON par échos. Enveloppe ses enfants et les répète à la position et
 * à l'opacité données par la brique pure `flou-mouvement` : l'image courante puis quelques copies en arrière du
 * mouvement d'une image. Aucun paquet ajouté.
 *
 * Composant NON BRANCHÉ (l'interrupteur `FLOU_MOUVEMENT_ACTIF` reste éteint) : l'appelant fournit la fonction de
 * position en fonction du temps ; le rendu reste image par image et déterministe.
 */
import type { CSSProperties, ReactNode } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { echosDeMouvement, type PositionMouvement } from "../../../../src/briques/motion/camera-couverture/flou-mouvement";

export type ProprietesFlouMouvement = {
  /** Position de l'élément à l'instant `tS` (secondes) : px, px, degrés. */
  position: (tS: number) => PositionMouvement;
  /** Nombre d'échos, image courante incluse (1 à 5, défaut 4). */
  echos?: number;
  /** Décalage maximal d'un écho en pixels (0 à 12). */
  flouMaxPx?: number;
  style?: CSSProperties;
  children: ReactNode;
};

/**
 * Répète `children` selon les échos de mouvement : chaque copie est une couche en position absolue, décalée et
 * tournée, avec son opacité. À l'arrêt, une seule copie nette est rendue.
 */
export function FlouMouvement({ position, echos, flouMaxPx, style, children }: ProprietesFlouMouvement) {
  const image = useCurrentFrame();
  const { fps } = useVideoConfig();
  const copies = echosDeMouvement(position, image / fps, fps, { echos, flouMaxPx });
  const pleinCadre: CSSProperties = { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" };
  return (
    <div style={{ ...pleinCadre, ...style }}>
      {copies.map((e, i) => (
        <div
          key={i}
          style={{
            ...pleinCadre,
            opacity: e.opacite,
            transform: `translate(${e.dx.toFixed(3)}px, ${e.dy.toFixed(3)}px) rotate(${e.drot.toFixed(3)}deg)`,
            transformOrigin: "50% 50%",
          }}
        >
          {children}
        </div>
      ))}
    </div>
  );
}
