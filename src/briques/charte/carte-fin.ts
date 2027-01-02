/**
 * CARTE DE FIN AXION (charte 2026) : la SEULE carte sombre d'une vidéo. Page ivoire tout autour, un bloc noir arrondi au
 * centre avec le logo, la marque et l'adresse. Mouvement doux (fondu et glissé court, courbe sans dépassement), 25 i/s.
 * PUR : géométrie et durées calculées depuis les jetons de la charte, sans React ni Remotion.
 */
import { DUREES, ESPACEMENTS, FPS, GRAISSES, PALETTE, RAYONS, SUR_CLAIR, SUR_SOMBRE, images } from "./axion-2026";

export interface PlanCarteFin {
  largeur: number;
  hauteur: number;
  fps: number;
  fondPage: string;
  carte: { x: number; y: number; largeur: number; hauteur: number; rayon: number; fond: string };
  logo: { x: number; y: number; largeur: number; hauteur: number };
  texte: { couleur: string; secondaire: string; accent: string; graisse: number; taillePx: number; y: number };
  entreeImages: number;
  tenueImages: number;
}

/** Rapport largeur/hauteur du fichier du logo (2048 × 1423). */
export const RAPPORT_LOGO = 2048 / 1423;
/** Partie dessinée du fichier du logo, en fraction de sa hauteur : il reste du vide transparent dessous (2048 × 1423). */
export const LOGO_DESSIN = { haut: 52 / 1423, bas: 859 / 1423 } as const;
/** CODE-173, en largeur avec le slogan : taille de la phrase à 1080 de petit côté. */
const TAILLE_SLOGAN_LARGEUR = 76;
/** Interligne des deux lignes du slogan. */
export const INTERLIGNE_SLOGAN = 1.3;

export function planifierCarteFin(largeur: number, hauteur: number, dureeSec = 3, options: { slogan?: boolean } = {}): PlanCarteFin {
  // X-17 : avec le slogan, le texte se règle sur le petit côté (16:9 compris) et le logo laisse la place de deux lignes.
  const k = (options.slogan ? Math.min(largeur, hauteur) : largeur) / 1080;
  const marge = ESPACEMENTS.l * k;
  const cl = largeur - 2 * marge;
  const ch = Math.min(hauteur - 2 * marge, cl * 1.1);
  const cx = marge;
  const cy = (hauteur - ch) / 2;
  // CODE-173 : en largeur, la phrase est plus grande et se cale sous le dessin du logo, pas sous le bas du fichier.
  const enLargeur = !!options.slogan && largeur > hauteur;
  const taille = Math.round((enLargeur ? TAILLE_SLOGAN_LARGEUR : 44) * k);
  const ecart = ESPACEMENTS.m * k;
  const texteH = options.slogan ? 2 * taille * INTERLIGNE_SLOGAN : 0;
  const lw = enLargeur ? cl * 0.56 : options.slogan ? Math.min(cl * 0.78, (ch - texteH - ecart - 2 * marge) * RAPPORT_LOGO) : cl * 0.78;
  const lh = lw / RAPPORT_LOGO;
  const dessinH = lh * (LOGO_DESSIN.bas - LOGO_DESSIN.haut);
  const haut = enLargeur ? cy + (ch - dessinH - ecart - texteH) / 2 - lh * LOGO_DESSIN.haut : options.slogan ? cy + (ch - lh - ecart - texteH) / 2 : cy + ch * 0.2;
  const texteY = haut + (enLargeur ? lh * LOGO_DESSIN.bas : lh) + ecart;
  return {
    largeur,
    hauteur,
    fps: FPS,
    fondPage: SUR_CLAIR.fond,
    carte: { x: cx, y: cy, largeur: cl, hauteur: ch, rayon: RAYONS.carte * k, fond: SUR_SOMBRE.fond },
    logo: { x: cx + (cl - lw) / 2, y: haut, largeur: lw, hauteur: lh },
    texte: { couleur: SUR_SOMBRE.texte, secondaire: SUR_SOMBRE.secondaire, accent: PALETTE.orange, graisse: GRAISSES.gras, taillePx: taille, y: texteY },
    entreeImages: images(DUREES.normale),
    tenueImages: Math.max(images(DUREES.longue), images(dureeSec) - images(DUREES.normale)),
  };
}
