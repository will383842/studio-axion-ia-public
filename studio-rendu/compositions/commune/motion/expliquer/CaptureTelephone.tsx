/**
 * X-23b : la capture dans un téléphone plat, dont on voit le haut. Rien qui ne soit pas dans la capture : ni doigt, ni
 * bouton, ni heure, ni notification, ni marque. Aucun zoom, aucun relief. Les places viennent de `src/`.
 */
import { AbsoluteFill, Img, useCurrentFrame } from "remotion";
import { CHARTE_2027 } from "../../../../../src/briques/charte/charte-2027";
import { POLICE_MOTION } from "../../../../../src/briques/motion/jetons";
import type { ProprietesCaptureTelephone } from "../../../../../src/briques/motion/expliquer-rendu";
import { chargerPolicesMotion } from "../polices";

const ENTREE_IMAGES = 9;
const { encre, ivoire } = CHARTE_2027.couleurs;

export function CaptureTelephone({ src, telephone: t, coupeY, bord, rayon, encoche, image, legende }: ProprietesCaptureTelephone) {
  const i = useCurrentFrame();
  // Jamais un écran vide : le rendu échoue et la chaîne retire la carte.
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
      <div style={{ position: "absolute", left: 0, top: 0, right: 0, height: coupeY, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: t.x, top: t.y, width: t.l, height: t.h, boxSizing: "border-box", padding: bord, borderRadius: rayon, background: encre, boxShadow: `0 ${Math.round(t.l * 0.02)}px ${Math.round(t.l * 0.05)}px rgba(20, 16, 14, 0.35)`, ...entree }}>
          <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: rayon - bord, overflow: "hidden", background: ivoire }}>
            <Img src={src} style={{ position: "absolute", left: 0, top: 0, width: image.l, height: image.h, maxWidth: "none" }} />
            <div style={{ position: "absolute", top: 0, left: (t.l - 2 * bord - encoche.l) / 2, width: encoche.l, height: encoche.h, borderRadius: `0 0 ${encoche.rayon}px ${encoche.rayon}px`, background: encre }} />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}
