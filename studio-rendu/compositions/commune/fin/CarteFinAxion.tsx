/** Carte de fin Axion : page ivoire, UN bloc noir arrondi avec le logo (charte 2026). Plan : `src/briques/charte/carte-fin.ts`. */
import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import { COURBES, PILE_CSS } from "../../../../src/briques/charte/axion-2026";
import { INTERLIGNE_SLOGAN, planifierCarteFin } from "../../../../src/briques/charte/carte-fin";
import { chargerPoliceMarque } from "../police-marque";
import { chargerPoliceTitre } from "../polices";
import logo from "./logo-axion-fond-sombre.png";

/** `slogan` (X-17) : sous le logo, une ligne par phrase, à la place de l'adresse (le logo porte déjà le nom). */
export type ProprietesCarteFin = { largeur: number; hauteur: number; dureeSec: number; adresse: string; slogan?: string };

export function CarteFinAxion(p: ProprietesCarteFin) {
  chargerPoliceMarque();
  chargerPoliceTitre();
  const f = useCurrentFrame();
  const toile = useVideoConfig();
  const plan = planifierCarteFin(p.largeur, p.hauteur, p.dureeSec, { slogan: !!p.slogan });
  const [a, b, c, d] = COURBES.douce;
  const e = interpolate(f, [0, plan.entreeImages], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(a, b, c, d) });
  // Avec le slogan, la carte sert aux quatre formats alors que la toile peut en avoir un autre : le rendu plein écran
  // recadre au centre (« couvrir »), la carte est donc dessinée dans la partie de la toile qui restera visible.
  const echelle = p.slogan ? Math.min(toile.width / p.largeur, toile.height / p.hauteur) : 1;
  const cadre = p.slogan
    ? { position: "absolute" as const, left: (toile.width - p.largeur) / 2, top: (toile.height - p.hauteur) / 2, width: p.largeur, height: p.hauteur, transform: `scale(${echelle})` }
    : { position: "absolute" as const, left: 0, top: 0, right: 0, bottom: 0 };
  const texte = { position: "absolute" as const, left: 0, right: 0, top: plan.texte.y - plan.carte.y, textAlign: "center" as const, fontFamily: PILE_CSS, fontWeight: plan.texte.graisse, fontSize: plan.texte.taillePx, color: plan.texte.couleur };
  return (
    <AbsoluteFill style={{ backgroundColor: plan.fondPage }}>
      <div style={cadre}>
        <div style={{ position: "absolute", left: plan.carte.x, top: plan.carte.y + (1 - e) * 24, width: plan.carte.largeur, height: plan.carte.hauteur, borderRadius: plan.carte.rayon, backgroundColor: plan.carte.fond, opacity: e }}>
          <Img src={logo} style={{ position: "absolute", left: plan.logo.x - plan.carte.x, top: plan.logo.y - plan.carte.y, width: plan.logo.largeur, height: plan.logo.hauteur }} />
          <div style={texte}>
            {p.slogan
              ? p.slogan.split(/(?<=\.) /).map((phrase) => (
                  <div key={phrase} style={{ whiteSpace: "nowrap", lineHeight: INTERLIGNE_SLOGAN }}>{phrase}</div>
                ))
              : p.adresse}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}
