/**
 * FIN — LE LOGO AXION SE CONSTRUIT PUIS FONDU AU NOIR (fiche 23, plan des effets V4).
 *
 * Le logo de la carte de fin (même fichier image) apparaît par un masque horizontal sur les 40 % premiers de la
 * durée, tient, puis un voile noir l'efface : la dernière image est noire. Le temps est ramené sur la durée utile
 * pour que la DERNIÈRE image tombe exactement sur la fin (voile noir à 1).
 *
 * Toutes les valeurs animées viennent de `logo-construit.ts` (pur) : le composant ne calcule aucune phase.
 * ÉTEINT : rien ne l'appelle encore (`FIN_LOGO_NOIR_ACTIF` = false).
 */
import { AbsoluteFill, Img, useCurrentFrame } from "remotion";
import { FPS, PALETTE } from "../../../../src/briques/charte/axion-2026";
import { dureeLogoBornee, finLogoAuTemps, geometrieLogo } from "./logo-construit";
import logo from "./logo-axion-fond-sombre.png";

export type ProprietesFinLogoNoir = {
  largeur: number;
  hauteur: number;
  dureeMs: number;
  /** Cadence de la composition (25 i/s par défaut, la cadence du studio). */
  fps?: number;
};

export function FinLogoNoir(p: ProprietesFinLogoNoir) {
  const image = useCurrentFrame();
  const fps = p.fps ?? FPS;
  const dureeMs = dureeLogoBornee(p.dureeMs);
  const nombreImages = Math.max(1, Math.round((dureeMs / 1000) * fps));
  // 0 à la première image, la durée effective à la dernière : le fondu est terminé sur l'image finale.
  const tMs = nombreImages <= 1 ? dureeMs : (image / (nombreImages - 1)) * dureeMs;
  const { revelation, opaciteLogo, opaciteNoir } = finLogoAuTemps(tMs, dureeMs);
  const g = geometrieLogo(p.largeur, p.hauteur);
  const cacheDroite = ((1 - revelation) * 100).toFixed(3);
  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.noir, overflow: "hidden" }}>
      {/* Le logo, dans son carré centré, au-dessus de la bande des sous-titres ; le masque le découvre de gauche à droite. */}
      <div
        style={{
          position: "absolute",
          left: g.x,
          top: g.y,
          width: g.cote,
          height: g.cote,
          opacity: opaciteLogo,
          clipPath: `inset(0 ${cacheDroite}% 0 0)`,
        }}
      >
        <Img src={logo} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      </div>
      {/* Voile noir final : plein écran, devant le logo. */}
      <AbsoluteFill style={{ backgroundColor: PALETTE.noir, opacity: opaciteNoir }} />
    </AbsoluteFill>
  );
}
