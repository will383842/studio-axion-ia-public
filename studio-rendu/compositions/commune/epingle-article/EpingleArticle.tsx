/**
 * IMAGE D'ÉPINGLE D'ARTICLE (S2s-1) : le titre de l'article en gros sur la page ivoire, le mot-clé en noir souligné
 * d'orange, le pied en petit. Une image fixe 1000 × 1500 (2:3), sans son ni sous-titres. Le plan (`plan.ts`) calcule
 * tout : déterministe. Aucune image externe, aucun appel réseau.
 */
import { useMemo } from "react";
import { AbsoluteFill, Img } from "remotion";
import { COULEURS_VIDEO, POLICES_VIDEO } from "../../../../src/briques/habillage/charte-video";
import { APPROCHE_EM } from "../../../../src/briques/motion/jetons";
import { STYLE_ECRITURE_EXACTE } from "../../../../src/briques/stylo/mesure-ecriture";
import { chargerPoliceMontserrat, chargerPoliceTitre } from "../polices";
import { LOGO_AXION_EPINGLE } from "./logo-axion";
import { cleLigneEpingleArticle, planifierEpingleArticle, type ProprietesEpingleArticle } from "./plan";

export function EpingleArticle(p: ProprietesEpingleArticle) {
  chargerPoliceTitre();
  chargerPoliceMontserrat();
  const plan = useMemo(() => planifierEpingleArticle(p), [p]);
  const titre = POLICES_VIDEO.titre;
  const texte = POLICES_VIDEO.texte;
  return (
    <AbsoluteFill style={{ backgroundColor: COULEURS_VIDEO.page, overflow: "hidden" }}>
      {plan.traits.map((t, i) => (
        <div key={`t${i}`} style={{ position: "absolute", left: t.x, top: t.y, width: t.largeur, height: t.hauteur, borderRadius: t.hauteur, backgroundColor: COULEURS_VIDEO.soulignement }} />
      ))}
      {plan.lignes.map((l, i) => (
        <span
          key={cleLigneEpingleArticle(i, l.texte)}
          style={{ position: "absolute", left: l.px.x, top: l.px.y, height: l.px.hauteur, lineHeight: `${l.px.hauteur}px`, fontFamily: `"${titre.famille}", sans-serif`, fontWeight: titre.graisse, fontSize: plan.taille, letterSpacing: `${APPROCHE_EM.titre}em`, ...STYLE_ECRITURE_EXACTE, color: COULEURS_VIDEO.ecriture, whiteSpace: "pre" }}
        >
          {l.texte}
        </span>
      ))}
      <span
        style={{ position: "absolute", left: plan.pied.px.x, top: plan.pied.px.y, width: plan.pied.px.largeur, height: plan.pied.px.hauteur, lineHeight: `${plan.pied.px.hauteur}px`, fontFamily: `"${texte.famille}", sans-serif`, fontWeight: texte.graisse, fontSize: plan.pied.taille, ...STYLE_ECRITURE_EXACTE, color: COULEURS_VIDEO.ecriture, whiteSpace: "pre" }}
      >
        {plan.pied.texte}
      </span>
      <Img src={LOGO_AXION_EPINGLE.src} alt="Axion-IA" style={{ position: "absolute", left: plan.logo.px.x, top: plan.logo.px.y, width: plan.logo.px.largeur, height: plan.logo.px.hauteur }} />
    </AbsoluteFill>
  );
}
