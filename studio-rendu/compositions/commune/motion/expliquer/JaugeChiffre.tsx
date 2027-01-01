/**
 * X-23c : un chiffre en jauge avec sa source. Le CHIFFRE est le bon dès la première image ; seuls l'arc ou la barre
 * montent, une fois, en 12 images. Aucun décor. Le texte et les places viennent de `src/`.
 */
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { CHARTE_2027 } from "../../../../../src/briques/charte/charte-2027";
import { POLICE_MOTION } from "../../../../../src/briques/motion/jetons";
import type { ProprietesJaugeChiffre } from "../../../../../src/briques/motion/expliquer-rendu";
import { chargerPolicesMotion } from "../polices";

const MONTEE_IMAGES = 12;
const { encre, ivoire, orangeBrique } = CHARTE_2027.couleurs;
const VIDE = "rgba(20, 16, 14, 0.12)";

function Ligne({ l, graisse }: { l: ProprietesJaugeChiffre["nombre"]; graisse: number }) {
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: l.y, height: l.h, display: "flex", alignItems: "center", justifyContent: "center", whiteSpace: "nowrap", color: encre, fontFamily: POLICE_MOTION, fontVariantNumeric: "tabular-nums", fontWeight: graisse, fontSize: l.taille }}>
      {l.texte}
    </div>
  );
}

/** Demi-cercle supérieur, de gauche à droite. */
const arc = (cx: number, cy: number, r: number) => `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;

export function JaugeChiffre({ largeur, hauteur, titreLigne, nombre, jauge: j, sourceLigne }: ProprietesJaugeChiffre) {
  const i = useCurrentFrame();
  chargerPolicesMotion();
  const montee = 1 - (1 - Math.min(1, Math.max(0, i / MONTEE_IMAGES))) ** 3;
  return (
    <AbsoluteFill style={{ backgroundColor: ivoire }}>
      <svg width={largeur} height={hauteur} viewBox={`0 0 ${largeur} ${hauteur}`} style={{ position: "absolute", left: 0, top: 0 }}>
        {j.type === "arc" && (
          <>
            <path d={arc(j.cx, j.cy, j.rayon)} fill="none" stroke={VIDE} strokeWidth={j.epaisseur} />
            <path d={arc(j.cx, j.cy, j.rayon)} fill="none" stroke={orangeBrique} strokeWidth={j.epaisseur} pathLength={1} strokeDasharray={`${(j.part * montee).toFixed(4)} 2`} />
          </>
        )}
        {j.type === "barre" && (
          <>
            <rect x={j.x} y={j.y} width={j.l} height={j.h} fill={VIDE} />
            <rect x={j.x} y={j.y} width={(j.l * j.part * montee).toFixed(2)} height={j.h} fill={orangeBrique} />
          </>
        )}
        {j.type === "crans" &&
          Array.from({ length: j.total }, (_, k) => {
            const ecart = 12;
            const l = (j.l - ecart * (j.total - 1)) / j.total;
            const x = j.x + k * (l + ecart);
            return (
              <g key={k}>
                <rect x={x} y={j.y} width={l} height={j.h} fill={VIDE} />
                {k < j.pleins && <rect x={x} y={j.y} width={(l * Math.min(1, Math.max(0, j.pleins * montee - k))).toFixed(2)} height={j.h} fill={orangeBrique} />}
              </g>
            );
          })}
      </svg>
      {titreLigne && <Ligne l={titreLigne} graisse={CHARTE_2027.polices.graisses.titre} />}
      <Ligne l={nombre} graisse={CHARTE_2027.polices.graisses.titre} />
      <Ligne l={sourceLigne} graisse={CHARTE_2027.polices.graisses.texte} />
    </AbsoluteFill>
  );
}
