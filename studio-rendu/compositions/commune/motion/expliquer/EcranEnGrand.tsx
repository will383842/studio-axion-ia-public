/**
 * X-23a : la capture en grand. Fond ivoire, capture à coins arrondis et filet encre, légende de la personne s'il y en a.
 * Aucun zoom, aucune fausse fenêtre, aucun curseur : rien qui ne soit pas dans la capture. Les places viennent de `src/`.
 */
import { AbsoluteFill, Img, useCurrentFrame } from "remotion";
import { CHARTE_2027 } from "../../../../../src/briques/charte/charte-2027";
import { POLICE_MOTION } from "../../../../../src/briques/motion/jetons";
import type { ProprietesEcranEnGrand } from "../../../../../src/briques/motion/expliquer-rendu";
import { chargerPolicesMotion } from "../polices";

const ENTREE_IMAGES = 9;
const { encre, ivoire } = CHARTE_2027.couleurs;

export function EcranEnGrand({ src, cadre, image, legende }: ProprietesEcranEnGrand) {
  const i = useCurrentFrame();
  // Jamais un cadre vide : le rendu échoue et la chaîne retire la carte.
  if (!/^(https?|data):/.test(src)) throw new Error("Capture introuvable.");
  chargerPolicesMotion();
  const k = Math.min(1, Math.max(0, i / ENTREE_IMAGES));
  const entree = { opacity: k, transform: `translateY(${((1 - k) ** 3 * 40).toFixed(2)}px)` };
  return (
    <AbsoluteFill style={{ backgroundColor: ivoire }}>
      {legende && (
        <div style={{ position: "absolute", left: legende.x, top: legende.y, width: legende.l, height: legende.h, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", color: encre, fontFamily: POLICE_MOTION, fontWeight: CHARTE_2027.polices.graisses.titre, fontSize: legende.taille, lineHeight: 1.2, ...entree }}>
          {legende.texte}
        </div>
      )}
      <div style={{ position: "absolute", left: cadre.x, top: cadre.y, width: cadre.l, height: cadre.h, overflow: "hidden", borderRadius: 18, ...entree }}>
        <Img src={src} style={{ position: "absolute", left: image.x, top: image.y, width: image.l, height: image.h, maxWidth: "none" }} />
        <div style={{ position: "absolute", inset: 0, border: `3px solid ${encre}`, borderRadius: 18 }} />
      </div>
    </AbsoluteFill>
  );
}
