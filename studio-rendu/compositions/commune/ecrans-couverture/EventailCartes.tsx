/**
 * FICHE 14 (effets V4) : éventail de 2 à 4 cartes vidéo verticales (9:16), ouvert en 0,4 s avec flou de mouvement.
 *
 * Composant NON BRANCHÉ (`EVENTAIL_CARTES_ACTIF` reste éteint) : il lit seulement l'image courante et la
 * configuration vidéo, puis délègue toute la géométrie à la brique pure `eventail-cartes`. Les cartes reçoivent
 * leurs adresses (aucune n'est choisie ici) ; vidéo toujours MUETTE. Sans `src` : carte vide neutre, sans erreur.
 *
 * Une SEULE `OffthreadVideo` muette par carte, comme l'exige la fiche. Pendant l'ouverture, l'amplitude des échos de
 * mouvement de la brique pilote un filtre CSS `blur()` sur le conteneur de la carte : le flou est rendu sans
 * multiplier les vidéos décodées. Au repos les échos sont vides et aucun filtre n'est appliqué.
 */
import React from "react";
import { AbsoluteFill, OffthreadVideo, useCurrentFrame, useVideoConfig } from "remotion";
import { CHARTE_AXION, FAMILLE_CSS_AXION, couleursSur, type FondAxion } from "../../../../src/briques/jetons-motion";
import { type CarteEventail, geometrieEventail } from "../../../../src/briques/motion/ecrans-couverture/eventail-cartes";
import type { EchoMouvement } from "../../../../src/briques/motion/camera-couverture/flou-mouvement";

export type SourceEventail = { src?: string; debutImage?: number };

export type ProprietesEventailCartes = {
  /** Adresses des cartes, de gauche à droite (2 à 4). Hors bornes : rien n'est rendu. */
  sources?: SourceEventail[];
  /** Début de l'ouverture (s). */
  debut?: number;
  fond?: FondAxion;
};

/** Amplitude maximale des échos (px) : pilote le flou de mouvement pendant l'ouverture. */
function amplitudeFlou(echos: EchoMouvement[]): number {
  let max = 0;
  for (const e of echos) max = Math.max(max, Math.hypot(e.dx, e.dy));
  return max;
}

function Carte({ carte, source, fond }: { carte: CarteEventail; source?: SourceEventail; fond: FondAxion }) {
  const c = couleursSur(fond);
  const aVideo = typeof source?.src === "string" && source.src.trim() !== "";
  const flouPx = amplitudeFlou(carte.echos);
  const filtre = flouPx > 0 ? `blur(${(flouPx * 0.6).toFixed(2)}px)` : undefined;
  return (
    <div
      style={{
        position: "absolute",
        left: carte.x,
        top: carte.y,
        width: carte.w,
        height: carte.h,
        borderRadius: carte.rayon,
        overflow: "hidden",
        background: CHARTE_AXION.gris,
        border: `2px solid ${c.filet}`,
        opacity: Math.min(1, Math.max(0, carte.opacite)),
        filter: filtre,
        transform: `rotate(${carte.angleDeg.toFixed(3)}deg)`,
        transformOrigin: "50% 50%",
      }}
    >
      {aVideo ? (
        <OffthreadVideo
          src={source?.src as string}
          trimBefore={source?.debutImage ?? 0}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : null}
    </div>
  );
}

export function EventailCartes({ sources = [], debut = 0, fond = "noir" }: ProprietesEventailCartes) {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const cartes = geometrieEventail({ largeur: width, hauteur: height, cartes: sources.length, t: frame / fps, debut });
  return (
    <AbsoluteFill style={{ background: CHARTE_AXION[fond], fontFamily: FAMILLE_CSS_AXION }}>
      {cartes ? cartes.map((carte, i) => <Carte key={i} carte={carte} source={sources[i]} fond={fond} />) : null}
    </AbsoluteFill>
  );
}
