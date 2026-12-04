/**
 * FICHE 18 (effets V4) : capture d'écran sur fond flou, ou fiche d'avis sur le même fond (NEUF, non branché).
 *
 * Le fond est une copie floutée et assombrie de la capture fournie par l'appelant ; la carte nette est posée
 * par-dessus. Sans `src` ni avis, rien n'est dessiné. Pour une fiche d'avis, la pièce délègue entièrement à
 * `CarteAvisClient` (aucun texte ni aucune adresse inventés ici). Aucun filtre d'ombre : l'ombre est une seconde
 * forme calculée par la brique pure `capture-sur-flou.ts`.
 */
import React from "react";
import { AbsoluteFill, Img, useCurrentFrame, useVideoConfig } from "remotion";
import { CHARTE_AXION, FAMILLE_CSS_AXION, couleursSur, type FondAxion } from "../../../../src/briques/jetons-motion";
import {
  captureSurFlou,
  type RatioCapture,
} from "../../../../src/briques/motion/ecrans-couverture/capture-sur-flou";
import { CarteAvisClient, type AvisCarte } from "../../avis-client/CarteAvisClient";

export type ProprietesCaptureSurFlou = {
  /** Capture d'écran fournie par l'appelant (adresse lisible par le rendu). Sans elle, rien n'est dessiné. */
  src?: string;
  /** Ratio de la capture (défaut 16:9). */
  ratioCapture?: RatioCapture;
  /** Fiche d'avis : délégation pure à `CarteAvisClient`, sans capture. */
  avis?: AvisCarte | null;
  /** Image de début de l'entrée (défaut 0). */
  debutImage?: number;
  /** Fond du cadre (défaut noir, adapté à une capture sur fond flou). */
  fond?: FondAxion;
};

/** Ratio de la vidéo, pour la mise en page de la carte d'avis. */
function ratioVideo(largeur: number, hauteur: number): RatioCapture {
  if (largeur > hauteur) return "16:9";
  if (largeur < hauteur) return "9:16";
  return "1:1";
}

export function CaptureSurFlou({ src, ratioCapture = "16:9", avis, debutImage = 0, fond = "noir" }: ProprietesCaptureSurFlou) {
  const image = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const aCapture = typeof src === "string" && src.trim() !== "";
  const aAvis = avis !== null && avis !== undefined;

  // Capture absente et aucun avis : rien n'est dessiné (aucune adresse, aucun texte de remplacement).
  if (!aCapture && !aAvis) return null;

  // Cadence et image de départ tolérantes : une configuration absente ou non finie retombe sur 25 i/s et 0.
  const cadence = Number.isFinite(fps) && fps > 0 ? fps : 25;
  const t = (Number.isFinite(image) ? image : 0) / cadence;
  const g = captureSurFlou({
    largeur: width,
    hauteur: height,
    ratioCapture,
    t,
    debut: (Number.isFinite(debutImage) ? debutImage : 0) / cadence,
  });
  const couleurs = couleursSur(fond);
  const flou = g.fond.flouPx > 0 ? `blur(${g.fond.flouPx}px)` : undefined;

  return (
    <AbsoluteFill style={{ background: couleurs.fond, fontFamily: FAMILLE_CSS_AXION, overflow: "hidden" }}>
      {aCapture ? (
        // Le fond : la même capture, floutée et légèrement agrandie pour que le flou ne laisse pas de bord net.
        <Img
          src={src as string}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: flou,
            transform: flou ? "scale(1.06)" : undefined,
          }}
        />
      ) : null}
      <div style={{ position: "absolute", inset: 0, background: `rgba(0, 0, 0, ${g.fond.assombrissement})` }} />

      {aAvis ? (
        // Fiche d'avis : délégation pure, la carte calcule elle-même sa boîte pour le ratio de la vidéo.
        <div
          data-cadre-avis="avis"
          style={{ position: "absolute", inset: 0, transform: `scale(${g.echelle})`, transformOrigin: "50% 50%" }}
        >
          <CarteAvisClient avis={avis} ratio={ratioVideo(width, height)} />
        </div>
      ) : (
        <div
          data-carte="carte"
          style={{
            position: "absolute",
            left: g.carte.x,
            top: g.carte.y,
            width: g.carte.w,
            height: g.carte.h,
            transform: `scale(${g.echelle})`,
            transformOrigin: "50% 50%",
          }}
        >
          {/* Seconde forme : l'ombre est un rectangle décalé, jamais un filtre d'ombre. */}
          <div
            data-ombre="ombre"
            style={{
              position: "absolute",
              left: g.ombre.x - g.carte.x,
              top: g.ombre.y - g.carte.y,
              width: g.ombre.w,
              height: g.ombre.h,
              background: CHARTE_AXION.noir,
              opacity: 0.35,
            }}
          />
          <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: CHARTE_AXION.noir }}>
            {aCapture ? (
              <Img src={src as string} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : null}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
}
