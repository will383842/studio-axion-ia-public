import React from "react";
/**
 * D-10b · ÉTAPES QUI SE COCHENT (lot 7, éteint) : 2 à 4 étapes DITES, toutes là dès l'entrée, en gris ; chacune se coche
 * au moment où elle est dite. Ni numéro, ni fil, ni frise, ni compteur, aucun son. Carte ivoire à filet encre, en zone haute (M2).
 */
import { useCurrentFrame } from "remotion";
import { Anim, COULEURS, H, INTER, RAYON, TRAIT, W, ombre } from "../lot1/commun-lot1";
import { etatEntreeSortie } from "./TitreFixe";

/** Durée de la coche : vide à l'image `a − 1`, pleine à `a + 3`. */
const IMAGES_COCHE = 4;
/** Gris lisible : encre à 60 % (à 45 %, contraste trop faible sur l'ivoire). */
const GRIS = `${COULEURS.ENCRE}99`;
const LARGEUR = 900;
const MARGE_H = 40;
const MARGE_V = 34;
const CASE = 44;
const ECART = 24;
const ENTRE = 22;
const CORPS = 46;
const CORPS_TITRE = 42;
export const CORPS_MIN = 38;
/** Chasse moyenne d'un caractère Inter Bold, prise large. */
const CHASSE = 0.62;
const HAUTEUR_LIGNE = 64;
const HAUTEUR_TITRE = 56;
/** Milieu de l'emprise M2 (haut 0,035 H, hauteur 566). */
const CENTRE_Y = 0.035 * H + 566 / 2;
const DEDANS = LARGEUR - 2 * MARGE_H - 2 * TRAIT.FIN;

/** Une ligne : le corps qui tient, jamais sous 38 px ; au-delà, le texte est resserré. Rien n'est coupé. */
function ajusterLigne(texte: string, largeur: number, voulu: number) {
  const corps = Math.max(CORPS_MIN, Math.min(voulu, Math.floor(largeur / (Math.max(1, texte.length) * CHASSE))));
  return { corps, serrage: Math.min(1, largeur / (Math.max(1, texte.length) * CHASSE * corps)) };
}

export function mesurerEtapes(titre: string | undefined, textes: string[]) {
  const n = textes.length;
  const hauteur = 2 * MARGE_V + 2 * TRAIT.FIN + (titre ? HAUTEUR_TITRE + ENTRE : 0) + n * HAUTEUR_LIGNE + (n - 1) * ENTRE;
  return {
    largeur: LARGEUR,
    hauteur,
    haut: CENTRE_Y - hauteur / 2,
    titre: titre ? ajusterLigne(titre, DEDANS, CORPS_TITRE) : null,
    lignes: textes.map((t) => ajusterLigne(t, DEDANS - CASE - ECART, CORPS)),
  };
}

const texteSerre = (serrage: number) => ({ display: "inline-block", whiteSpace: "nowrap" as const, transform: serrage < 1 ? `scaleX(${serrage.toFixed(4)})` : undefined, transformOrigin: "0 50%" });

export function EtapesCochees({ titre, lignes, duree }: { titre?: string; lignes: { texte: string; a: number }[]; duree: number }) {
  const i = useCurrentFrame();
  // Une étape ou cinq : rien. Aucune ligne n'est retirée pour faire entrer les autres.
  if (lignes.length < 2 || lignes.length > 4) return null;
  const m = mesurerEtapes(titre, lignes.map((l) => l.texte));
  return (
    <Anim etat={etatEntreeSortie(i, duree)} origine="50% 50%" style={{ position: "absolute", left: (W - m.largeur) / 2, top: m.haut, width: m.largeur, height: m.hauteur }}>
      <div style={{ boxSizing: "border-box", width: m.largeur, height: m.hauteur, padding: `${MARGE_V}px ${MARGE_H}px`, background: COULEURS.IVOIRE, border: `${TRAIT.FIN}px solid ${COULEURS.ENCRE}`, borderRadius: RAYON.CARTE, boxShadow: ombre("S"), display: "flex", flexDirection: "column", gap: ENTRE, fontFamily: `"${INTER}", sans-serif`, fontWeight: 700, lineHeight: 1.1 }}>
        {m.titre && (
          <div style={{ height: HAUTEUR_TITRE, display: "flex", alignItems: "center", color: COULEURS.ENCRE, fontSize: m.titre.corps }}>
            <span style={texteSerre(m.titre.serrage)}>{titre}</span>
          </div>
        )}
        {lignes.map((l, k) => {
          const coche = Math.min(1, Math.max(0, (i - l.a + 1) / IMAGES_COCHE));
          const dite = i >= l.a;
          return (
            <div key={k} data-etape={k} data-coche={coche} style={{ height: HAUTEUR_LIGNE, display: "flex", alignItems: "center", gap: ECART }}>
              <div style={{ position: "relative", flex: "none", boxSizing: "border-box", width: CASE, height: CASE, border: `${TRAIT.FIN}px solid ${dite ? COULEURS.ORANGE_MARQUE : GRIS}`, borderRadius: RAYON.PLAQUE, overflow: "hidden" }}>
                {coche > 0 && (
                  <svg width="100%" height="100%" viewBox="0 0 24 24" style={{ display: "block", background: COULEURS.ORANGE_MARQUE, opacity: coche }}>
                    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke={COULEURS.IVOIRE} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - coche} />
                  </svg>
                )}
              </div>
              <div style={{ color: dite ? COULEURS.ENCRE : GRIS, fontSize: m.lignes[k].corps }}>
                <span style={texteSerre(m.lignes[k].serrage)}>{l.texte}</span>
              </div>
            </div>
          );
        })}
      </div>
    </Anim>
  );
}
