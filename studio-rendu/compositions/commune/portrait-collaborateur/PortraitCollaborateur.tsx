/**
 * PORTRAIT DE COLLABORATEUR (fiche G3) : photo, prénom, rôle « du réseau Axion-IA.com », lieu, sur la page ivoire de la
 * charte. Image fixe 1080 × 1080 (1:1) ou 1080 × 1350 (4:5). Tout texte en noir ; l'orange ne sert qu'à la barre.
 */
import { AbsoluteFill, Img } from "remotion";
import { COULEURS_VIDEO, POLICES_VIDEO } from "../../../../src/briques/habillage/charte-video";
import { chargerPoliceMontserrat, chargerPoliceTitre } from "../polices";
import { DIMENSIONS_PORTRAIT, type ProprietesPortrait } from "./plan";

export function PortraitCollaborateur(p: ProprietesPortrait) {
  chargerPoliceTitre();
  chargerPoliceMontserrat();
  const { largeur, hauteur } = DIMENSIONS_PORTRAIT[p.ratio];
  const photo = Math.round(Math.min(largeur, hauteur) * 0.56);
  const titre = POLICES_VIDEO.titre;
  const texte = POLICES_VIDEO.texte;
  return (
    <AbsoluteFill style={{ backgroundColor: COULEURS_VIDEO.page, overflow: "hidden", alignItems: "center", justifyContent: "center", gap: 28 }}>
      <div data-photo style={{ width: photo, height: photo, borderRadius: photo, overflow: "hidden", backgroundColor: COULEURS_VIDEO.sable, border: `8px solid ${COULEURS_VIDEO.soulignement}` }}>
        {p.photo ? <Img src={p.photo} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
      </div>
      <span style={{ fontFamily: `"${titre.famille}", sans-serif`, fontWeight: titre.graisse, fontSize: 96, color: COULEURS_VIDEO.ecriture, lineHeight: 1.1 }}>{p.prenom}</span>
      <span style={{ fontFamily: `"${texte.famille}", sans-serif`, fontWeight: texte.graisse, fontSize: 40, color: COULEURS_VIDEO.ecriture }}>{p.role}</span>
      {p.lieu ? <span style={{ fontFamily: `"${texte.famille}", sans-serif`, fontWeight: texte.graisse, fontSize: 36, color: COULEURS_VIDEO.ecriture }}>{p.lieu}</span> : null}
    </AbsoluteFill>
  );
}
