/**
 * D-08b · PALETTE DES CARTES. PUR, sans alias « @/ » (lu par le rendu). Sans palette, les cartes gardent les couleurs
 * de `jetons.ts` ; « claire » : fond ivoire, texte encre, accent orange brique (charte 2027). Pas de corail sur ivoire.
 */
import { CHARTE_2027 } from "../charte/charte-2027";
import { COULEURS, type NomCouleur } from "./jetons";
import type { IdModeleMotionTous } from "./types-etendus";

export type PaletteCarte = "claire";
export type CouleursCarte = Readonly<Record<NomCouleur, string>>;

/** Les modèles dont le dessin suit la palette claire (la carte sur mesure, sans modèle, la suit aussi). */
export const MODELES_CLAIRS: readonly IdModeleMotionTous[] = ["liste", "chiffre", "avant-apres", "ligne-de-temps", "deux-colonnes", "titre", "icone-mot", "probleme-solution", "graphique", "check-list", "capture-annotee", "titre-plein-ecran", "documentaire"];

const { encre, ivoire, texteClair, contour, orangeBrique } = CHARTE_2027.couleurs;

const CLAIRE: CouleursCarte = Object.freeze({
  fond: ivoire,
  fondProfond: ivoire,
  surface: texteClair,
  surfaceHaute: texteClair,
  orange: orangeBrique,
  orangeVif: orangeBrique,
  orangeProfond: orangeBrique,
  creme: encre,
  cremeAttenuee: contour,
  filet: contour,
});

/** Sans palette : l'objet `COULEURS` lui-même. */
export function couleursDe(palette?: PaletteCarte): CouleursCarte {
  return palette === "claire" ? CLAIRE : COULEURS;
}

/** La palette d'une carte : claire si le réglage est figé et que le modèle la suit ; sinon rien. */
export function paletteDe(modele: string | undefined, allume: boolean): PaletteCarte | undefined {
  return allume && (MODELES_CLAIRS as readonly string[]).includes(modele ?? "") ? "claire" : undefined;
}
