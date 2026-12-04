/**
 * ZOOM À TRAVERS UN MOT (X1-05) : habillage Remotion seulement. Compose la pièce PURE
 * `src/briques/motion/habillage-commun/transition-zoom-mot.ts` — rien n'est recalculé ici.
 *
 * `zoomMotDansCadre` (la version CORRIGÉE, FIX-X1-05-a) donne l'état à l'instant `t` : le mot DIT de la scène sortante
 * grossit tant qu'il reste visible, sans jamais dépasser l'échelle qui le garde ENTIER dans le cadre (largeur du cadre
 * moins deux marges), puis la scène suivante s'ouvre par-dessus lui (échelle 1,15 → 1). La pièce rend `null` dès qu'une
 * des deux scènes porte un visage : dans ce cas la composition ne dessine RIEN (jamais un zoom sur un visage).
 *
 * La largeur du mot à l'échelle 1 est estimée à 0,62 em par caractère (Manrope gras), la même estimation que les autres
 * planches : aucune mesure de police, aucune horloge, aucun hasard — même image = même dessin.
 * ÉTEINT : rien n'importe ce fichier hors les planches de `commune/effets-v4/` (aucun générateur, aucun réglage).
 */
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { couleursSur, FAMILLE_CSS_AXION, type FondAxion } from "../../../../src/briques/jetons-motion";
import { zoomMotDansCadre, type EtatZoomMot, type ScenesZoomMot } from "../../../../src/briques/motion/habillage-commun/transition-zoom-mot";

export interface ProprietesZoomMot {
  /** Le mot dit de la scène sortante : il vient toujours de l'appelant, l'effet n'invente jamais un mot. */
  mot: string;
  /** Taille du mot à l'échelle 1, en px. */
  tailleMotPx: number;
  /** Marge de chaque côté du cadre, en px : le mot entier tient dans « largeur du cadre − 2 × marge ». */
  margePx: number;
  fondAvant: FondAxion;
  fondApres: FondAxion;
  /** Titre de la scène suivante, écrit quand elle s'ouvre (le mot de la scène sortante reste seul mot de l'effet). */
  titreApres: string;
  /** Les deux scènes : un visage d'un côté ou de l'autre fait refuser le zoom par la pièce. */
  visages: ScenesZoomMot;
}

/** Largeur estimée d'un texte Manrope gras, en px (0,62 em par caractère) : suffit à garder le mot entier. */
export function largeurMotEstimee(mot: string, taillePx: number): number {
  return [...mot].length * taillePx * 0.62;
}

export function ZoomMot({ mot, tailleMotPx, margePx, fondAvant, fondApres, titreApres, visages }: ProprietesZoomMot) {
  const image = useCurrentFrame();
  const { durationInFrames, width } = useVideoConfig();
  // `t` couvre la composition entière : 0 à la première image, 1 à la dernière (une seule image : t = 1).
  const t = durationInFrames > 1 ? image / (durationInFrames - 1) : 1;
  const etat: EtatZoomMot | null = zoomMotDansCadre(visages, t, { largeurMot: largeurMotEstimee(mot, tailleMotPx), largeurCadre: width, marge: margePx });
  if (etat === null) return null;

  const avant = couleursSur(fondAvant);
  const apres = couleursSur(fondApres);
  return (
    <AbsoluteFill style={{ background: avant.fond }}>
      {/* Scène sortante : le mot, qui grossit jusqu'à tenir entier dans le cadre (rogné par le cadre, jamais rogné par lui-même). */}
      <AbsoluteFill style={{ overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span
          data-zoom-mot=""
          data-echelle-mot={etat.echelleMot}
          style={{ fontFamily: FAMILLE_CSS_AXION, fontWeight: 800, fontSize: tailleMotPx, lineHeight: 1, color: avant.texte, transform: `scale(${etat.echelleMot})`, opacity: etat.opaciteMot }}
        >
          {mot}
        </span>
      </AbsoluteFill>
      {/* Scène suivante : elle s'ouvre par-dessus le mot (opacité 0 → 1) et se pose (échelle 1,15 → 1). */}
      <AbsoluteFill
        data-zoom-mot-ouverture=""
        data-ouverture={etat.ouverture}
        style={{ background: apres.fond, opacity: etat.ouverture, transform: `scale(${etat.echelleScene})`, display: "flex", alignItems: "center", justifyContent: "center" }}
      >
        <span style={{ fontFamily: FAMILLE_CSS_AXION, fontWeight: 800, fontSize: Math.round(tailleMotPx * 0.6), lineHeight: 1, color: apres.texte }}>{titreApres}</span>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
