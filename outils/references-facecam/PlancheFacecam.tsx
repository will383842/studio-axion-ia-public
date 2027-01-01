/**
 * D-26 : le personnage DESSINÉ (aucune photo, aucun visage réel) et, par-dessus, le VRAI calque de texte de la vidéo
 * (`TexteCompose`). Les cartes sont un rectangle uni ; leur géométrie est celle du rendu (`geometrieEcranPartage`).
 *
 * Ce dessin ne voit NI la retouche du visage, NI les coupes, NI le son.
 */
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { entreeEcranPartage, geometrieEcranPartage, planAuTemps, type PlanScene, type ProprietesTexteComposition } from "../../src/briques/composition/scene";
import { TexteCompose } from "../../studio-rendu/compositions/commune/TexteCompose";

/** Le visage placé, en pixels de l'image finale, sur un passage du montage. */
export interface VisageDessine {
  debutSec: number;
  finSec: number;
  yeuxX: number;
  yeuxY: number;
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

export type ProprietesPlanche = {
  fond: "moyen" | "blanc" | "sombre";
  texte: ProprietesTexteComposition;
  plans: PlanScene[];
  visages: VisageDessine[];
};

const FONDS = { moyen: "#8a8f96", blanc: "#ffffff", sombre: "#101216" } as const;

export function PlancheFacecam({ fond, texte, plans, visages }: ProprietesPlanche) {
  const image = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  // La taille de la composition est celle de la vidéo (pleine taille) ; le rendu réduit ensuite de moitié.
  const t = image / fps;
  const v = planAuTemps(visages, t)!;
  const plan = planAuTemps(plans, t);
  const partage = plan?.ecranPartage;
  const geo = partage ? geometrieEcranPartage(partage, entreeEcranPartage(Math.round((t - plan.debutSec) * fps), partage.entreeImages)) : null;
  const dx = geo?.decalagePersonneX ?? 0;
  const dy = geo?.decalagePersonne ?? 0;
  const cx = v.x + v.largeur / 2;
  const menton = v.y + v.hauteur;
  const oeil = v.largeur * 0.2;
  const bouche = v.yeuxY + 0.36 * v.hauteur;
  return (
    <AbsoluteFill style={{ background: FONDS[fond] }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <g transform={`translate(${dx} ${dy})`}>
          <path d={`M ${cx - v.largeur * 1.5} ${height * 2} Q ${cx - v.largeur * 1.35} ${menton + v.hauteur * 0.1} ${cx} ${menton + v.hauteur * 0.15} Q ${cx + v.largeur * 1.35} ${menton + v.hauteur * 0.1} ${cx + v.largeur * 1.5} ${height * 2} Z`} fill="#3d5a80" />
          <ellipse cx={cx} cy={v.y + v.hauteur / 2} rx={v.largeur / 2} ry={v.hauteur / 2} fill="#d9a777" />
          <circle cx={v.yeuxX - oeil} cy={v.yeuxY} r={v.largeur * 0.045} fill="#1b1b1b" />
          <circle cx={v.yeuxX + oeil} cy={v.yeuxY} r={v.largeur * 0.045} fill="#1b1b1b" />
          <rect x={cx - v.largeur * 0.17} y={bouche - v.hauteur * 0.02} width={v.largeur * 0.34} height={v.hauteur * 0.04} rx={v.hauteur * 0.02} fill="#8c3b3b" />
          {/* Le menton, marqué au pixel près. */}
          <rect x={cx - v.largeur * 0.1} y={menton - 4} width={v.largeur * 0.2} height={4} fill="#1b1b1b" />
        </g>
        {partage && geo ? (
          <rect x={geo.gaucheCarte ?? 0} y={geo.hautCarte} width={geo.gaucheCarte === undefined ? width : partage.largeurCarte} height={geo.gaucheCarte === undefined ? partage.hauteurHaut : height} fill="#2b3a55" />
        ) : null}
        {plan?.type === "illustration" ? <rect x={0} y={0} width={width} height={height} fill="#2b3a55" /> : null}
      </svg>
      <TexteCompose {...texte} />
    </AbsoluteFill>
  );
}
