/**
 * FICHE 15 (effets V4) : CADRE VERTICAL SUR FOND SOMBRE — #9.
 *
 * Une carte verticale centrée sur le noir de la charte (`PALETTE.noir`), sans moteur 3D :
 * - toile 16:9  → carte 9:16 (portrait) ;
 * - toile 9:16   → carte 4:5 (plus large que haute, sans envahir les bords).
 *
 * La carte est placée par `geometrieCarteVideo` : elle reste dans la zone sûre (marges de 6 %). La vidéo de la
 * face caméra y est MUETTE. Composant NON BRANCHÉ ; sans adresse : carte vide, sans erreur.
 */
import { AbsoluteFill, OffthreadVideo, useVideoConfig } from "remotion";
import { PALETTE } from "../../../../src/briques/charte/axion-2026";
import { geometrieCarteVideo, type RatioVideoCarte } from "../../../../src/briques/motion/ecrans-couverture/carte-video";

/** Interrupteur de la pièce : ÉTEINT (aucun branchement). */
export const CADRE_VERTICAL_SOMBRE_ACTIF = false;

export type ProprietesCadreVerticalSombre = {
  /** Vidéo de la face caméra (muette). Absente : carte vide. */
  src?: string;
  /** Première image de la vidéo à lire. */
  debutImage?: number;
};

/** Ratio de la carte selon l'orientation de la toile : 9:16 en paysage, 4:5 en portrait. */
export function ratioDuCadre(largeur: number, hauteur: number): RatioVideoCarte {
  return largeur >= hauteur ? "9:16" : "4:5";
}

export function CadreVerticalSombre({ src, debutImage = 0 }: ProprietesCadreVerticalSombre) {
  const { width, height } = useVideoConfig();
  const ratio = ratioDuCadre(width, height);
  const g = geometrieCarteVideo({ largeur: width, hauteur: height, ratioVideo: ratio });
  const aVideo = typeof src === "string" && src.trim() !== "";

  return (
    <AbsoluteFill style={{ background: PALETTE.noir }}>
      <div
        data-cadre-vertical=""
        data-ratio={ratio}
        style={{
          position: "absolute",
          left: g.carte.x,
          top: g.carte.y,
          width: g.carte.w,
          height: g.carte.h,
          boxSizing: "border-box",
          borderRadius: g.carte.rayon,
          border: `1px solid ${PALETTE.grisSurNoir}`,
          background: PALETTE.noir,
          overflow: "hidden",
        }}
      >
        {aVideo ? (
          <OffthreadVideo
            src={src as string}
            trimBefore={debutImage}
            muted
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : null}
      </div>
    </AbsoluteFill>
  );
}
