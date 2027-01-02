import React from "react";
/**
 * D-10 · CAPTURE INCLINÉE (lot 7, éteint) : la capture masquée par la personne, dans un cadre ivoire à filet encre, penchée
 * à plat, en zone haute (M2). Immobile une fois posée. Aucune fausse barre de fenêtre, aucun nom, aucun curseur, aucun texte.
 * Sans image : rien, jamais un cadre vide.
 */
import { Img, useCurrentFrame } from "remotion";
import { Anim, COULEURS, H, RAYON, TRAIT, W, ombre } from "../lot1/commun-lot1";
import { etatEntreeSortie } from "./TitreFixe";

/* Recopie de `captures-animation.ts` (le rendu n'importe rien de `src/`), égalité tenue par un essai. */
export interface Cadre { x: number; y: number; l: number; h: number }
export const CAPTURE = Object.freeze({ largeurMax: 929, hauteurMax: 566, inclinaisonDeg: 3, dureeSec: 3.2, poseMinSec: 1.5, texteMinPx: 24 });
const LARGEUR_DEBOUT = 600;
const LARGEUR_LISIBLE_MAX = 620;
const AGRANDI_MAX = 2;
const ENTIERE: Cadre = { x: 0, y: 0, l: 1, h: 1 };
const px = (v: number) => Math.max(1, Math.floor(v + 1e-6));

export function cadreCapture({ largeur, hauteur, zone }: { largeur: number; hauteur: number; zone?: Cadre }): { largeur: number; hauteur: number; fenetre: Cadre; texteLisible: boolean | null } {
  const { largeurMax, hauteurMax } = CAPTURE;
  if (!(largeur > 1 && hauteur > 1)) return { largeur: largeurMax, hauteur: hauteurMax, fenetre: ENTIERE, texteLisible: null };
  const debout = hauteur > largeur;
  if (zone) {
    const s = Math.min(largeurMax / (zone.l * largeur), hauteurMax / (zone.h * hauteur), AGRANDI_MAX);
    return { largeur: px(zone.l * largeur * s), hauteur: px(zone.h * hauteur * s), fenetre: zone, texteLisible: s >= (debout ? 0.5 : 1.5) };
  }
  if (debout) {
    const s = Math.min(LARGEUR_DEBOUT / largeur, AGRANDI_MAX);
    const h = Math.min(hauteurMax, px(hauteur * s));
    return { largeur: px(largeur * s), hauteur: h, fenetre: { x: 0, y: 0, l: 1, h: Math.min(1, h / (hauteur * s)) }, texteLisible: s >= 0.5 };
  }
  const s = Math.min(largeurMax / largeur, hauteurMax / hauteur, AGRANDI_MAX);
  return { largeur: px(largeur * s), hauteur: px(hauteur * s), fenetre: ENTIERE, texteLisible: largeur <= LARGEUR_LISIBLE_MAX };
}

/* ---------------- Le dessin ---------------- */

export const INCLINAISON_DEG = CAPTURE.inclinaisonDeg;
const MARGE_IVOIRE = 10;
const BORD = MARGE_IVOIRE + TRAIT.FIN;
/** Milieu de l'emprise M2 (haut 0,035 H, hauteur 566). */
const CENTRE_Y = 0.035 * H + CAPTURE.hauteurMax / 2;

/** La carte penchée (ombre comprise) est réduite juste ce qu'il faut pour tenir dans l'emprise M2. */
export function mesurerCapture(c: { largeur: number; hauteur: number }) {
  const a = (INCLINAISON_DEG * Math.PI) / 180;
  const large = c.largeur + 2 * BORD;
  const haut = c.hauteur + 2 * BORD;
  const boiteL = large * Math.cos(a) + haut * Math.sin(a);
  const boiteH = large * Math.sin(a) + haut * Math.cos(a);
  const echelle = Math.min(1, CAPTURE.largeurMax / boiteL, CAPTURE.hauteurMax / boiteH);
  const dx = (boiteL * echelle) / 2;
  const dy = (boiteH * echelle) / 2;
  return { echelle, large, haut, boite: { x0: W / 2 - dx, y0: CENTRE_Y - dy, x1: W / 2 + dx, y1: CENTRE_Y + dy } };
}

export function CaptureInclinee({ src, largeur, hauteur, zone, duree }: { src?: string; largeur: number; hauteur: number; zone?: Cadre; duree: number }) {
  const i = useCurrentFrame();
  if (!src) return null;
  const c = cadreCapture({ largeur, hauteur, zone });
  const { echelle, large, haut } = mesurerCapture(c);
  const f = c.fenetre;
  return (
    <Anim etat={etatEntreeSortie(i, duree)} origine="50% 50%" style={{ position: "absolute", left: (W - large) / 2, top: CENTRE_Y - haut / 2, width: large, height: haut }}>
      <div style={{ boxSizing: "border-box", width: large, height: haut, padding: MARGE_IVOIRE, background: COULEURS.IVOIRE, border: `${TRAIT.FIN}px solid ${COULEURS.ENCRE}`, borderRadius: RAYON.CARTE, boxShadow: ombre("S"), transform: `rotate(-${INCLINAISON_DEG}deg) scale(${echelle.toFixed(4)})` }}>
        <div style={{ position: "relative", width: c.largeur, height: c.hauteur, overflow: "hidden", borderRadius: RAYON.PLAQUE }}>
          <Img src={src} style={{ position: "absolute", left: (-f.x * c.largeur) / f.l, top: (-f.y * c.hauteur) / f.h, width: c.largeur / f.l, height: c.hauteur / f.h, maxWidth: "none", objectFit: "contain" }} />
          {/* Taille inconnue : la fenêtre est l'image entière, aucun filet. */}
          {c.fenetre === zone ? <div data-zone="true" style={{ position: "absolute", inset: 0, border: `${TRAIT.FORT}px solid ${COULEURS.ORANGE_MARQUE}`, borderRadius: RAYON.PLAQUE }} /> : null}
        </div>
      </div>
    </Anim>
  );
}
