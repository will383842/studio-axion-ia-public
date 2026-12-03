/**
 * FICHE 15 (effets V4) : TÉLÉPHONE 3D (inclinaison, bascule, suite, pile) — #8.
 *
 * CSS `perspective` SEULEMENT : aucune bibliothèque 3D, aucun moteur. La brique pure `telephone-3d` donne l'état de
 * chaque téléphone ; la géométrie 9:16 vient de `geometrieTelephoneRecadre` et l'enveloppe CSS de `styleInclinaison`.
 *
 * Composant NON BRANCHÉ (`TELEPHONE_3D_ACTIF` reste éteint) : la vidéo de la face caméra est MUETTE dans l'écran.
 * Sans adresse : écran vide, sans erreur.
 */
import { AbsoluteFill, OffthreadVideo, useCurrentFrame, useVideoConfig } from "remotion";
import { PALETTE } from "../../../../src/briques/charte/axion-2026";
import { telephoneAuTemps, type ModeTelephone3D } from "../../../../src/briques/motion/ecrans-couverture/telephone-3d";
import { geometrieTelephoneRecadre } from "../../../../src/briques/motion/ecrans-couverture/ecrans-composes";
import { styleInclinaison } from "../../../../src/briques/motion/petits-objets/fenetre-inclinee";

export type ProprietesTelephoneTroisD = {
  /** Vidéo de la face caméra (muette). Absente : écran vide. */
  src?: string;
  /** Première image de la vidéo à lire. */
  debutImage?: number;
  /** Mode de l'effet (défaut : « incline »). */
  mode?: ModeTelephone3D;
  /** Nombre de téléphones : 1 à 3 (défaut : 1). */
  n?: number;
  /** Instant de départ de l'effet, en secondes (défaut : 0). */
  debut?: number;
};

export function TelephoneTroisD({ src, debutImage = 0, mode = "incline", n = 1, debut = 0 }: ProprietesTelephoneTroisD) {
  const image = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const etats = telephoneAuTemps(image / fps, { mode, n, debut });
  const g = geometrieTelephoneRecadre({ largeur: width, hauteur: height });
  const aVideo = typeof src === "string" && src.trim() !== "";
  const rayonEcran = Math.max(0, g.cadre.rayon - g.bordPx);

  return (
    <AbsoluteFill style={{ background: PALETTE.noir }}>
      {(etats ?? []).map((e, i) => {
        const inclinaison = styleInclinaison({ rotateX: e.rotateX, rotateY: e.rotateY });
        return (
          <div
            key={i}
            data-telephone={i}
            data-mode={mode}
            style={{
              position: "absolute",
              left: g.cadre.x,
              top: g.cadre.y,
              width: g.cadre.w,
              height: g.cadre.h,
              perspective: inclinaison.perspective,
              perspectiveOrigin: "50% 50%",
              opacity: e.opacite,
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                transform: `${inclinaison.transform} rotateZ(${e.rotateZ}deg) scale(${e.echelle}) translate(${e.txPct}%, ${e.tyPct}%)`,
                transformOrigin: "50% 50%",
                boxSizing: "border-box",
                borderRadius: g.cadre.rayon,
                border: `${Math.max(1, Math.round(g.bordPx / 2))}px solid ${PALETTE.gris}`,
                background: PALETTE.noir,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: g.bordPx,
                  top: g.bordPx,
                  width: g.video.w,
                  height: g.video.h,
                  borderRadius: rayonEcran,
                  overflow: "hidden",
                  background: PALETTE.noir,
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
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}
