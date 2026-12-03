/**
 * Fiche 22 (effets V4, #17) : DÉFILÉ D'ÉTIQUETTES — pièce NEUVE, non branchée, pure au sens du rendu (l'état vient de
 * `useCurrentFrame`, jamais d'une horloge). La géométrie (cartes 9:16, entrée réelle, chute de l'étiquette) et la garde
 * des textes viennent de `src/briques/motion/ecrans-couverture/defile-etiquettes.ts` ; ce fichier ne fait que dessiner.
 * Cartes neutres (aucune vidéo reçue ni choisie), fond de la charte, Manrope seule, aucun son.
 */
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { CHARTE_AXION, FAMILLE_CSS_AXION, type FondAxion } from "../../../../src/briques/jetons-motion";
import { defileEtiquettes } from "../../../../src/briques/motion/ecrans-couverture/defile-etiquettes";
import { chargerPoliceMarque } from "../police-marque";

/** Éteint : aucun branchement. */
export const DEFILE_ETIQUETTES_ACTIVE = false;

export type ProprietesDefileEtiquettes = {
  /** Nombre de cartes demandé (borné à 2..6 par la brique pure). */
  cartes?: number;
  /** Une étiquette par carte ; un texte refusé laisse sa carte neutre. */
  etiquettes?: string[];
  graine?: number;
  fond?: FondAxion;
};

export function DefileEtiquettes({ cartes, etiquettes = [], graine = 0, fond = "noir" }: ProprietesDefileEtiquettes) {
  chargerPoliceMarque();
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const g = defileEtiquettes({ largeur: width, hauteur: height, cartes: cartes ?? Math.max(2, etiquettes.length), etiquettes, t: frame / fps, graine });
  return (
    <AbsoluteFill style={{ background: CHARTE_AXION[fond], fontFamily: FAMILLE_CSS_AXION, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: g.zone.x, top: g.zone.y, width: g.zone.w, height: g.zone.h, overflow: "hidden" }}>
        {g.cartes.map((c, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: c.x - g.zone.x,
              top: c.y - g.zone.y,
              width: c.w,
              height: c.h,
              opacity: c.opacite,
              transform: `scale(${c.echelle})`,
              transformOrigin: "50% 50%",
            }}
          >
            <div style={{ position: "absolute", inset: 0, borderRadius: c.rayon, background: CHARTE_AXION.gris, border: `2px solid ${CHARTE_AXION.noir}` }} />
            {c.etiquette ? (
              <div
                style={{
                  position: "absolute",
                  left: c.etiquette.x - c.x,
                  top: c.etiquette.y - c.y,
                  width: c.etiquette.w,
                  height: c.etiquette.h,
                  borderRadius: c.etiquette.h * 0.24,
                  background: CHARTE_AXION.ivoire,
                  color: CHARTE_AXION.noir,
                  border: `2px solid ${CHARTE_AXION.noir}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "0 4%",
                  boxSizing: "border-box",
                  fontWeight: 700,
                  fontSize: Math.round(Math.min(c.etiquette.h * 0.5, height * 0.03)),
                  lineHeight: 1.1,
                  opacity: c.etiquette.opacite,
                  transform: `rotate(${c.etiquette.angle}deg)`,
                }}
              >
                {c.etiquette.texte}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
}
