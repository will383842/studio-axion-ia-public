/**
 * X-23 · ce que `studio-rendu` lit des cartes « expliquer » : identifiants et propriétés. AUCUN alias « @/ » ici, ni dans
 * ce que ce fichier importe : le paquet de rendu et sa vérification des types ne les résolvent pas.
 */
import type { MiseEnPageCarte } from "./types";

export const COMPOSITION_ECRAN_EN_GRAND = "EcranEnGrand";

export interface Place {
  x: number;
  y: number;
  l: number;
  h: number;
}

export type ProprietesEcranEnGrand = MiseEnPageCarte & {
  src: string;
  /** La fenêtre visible, dans la carte. */
  cadre: Place;
  /** L'image entière, dans la fenêtre (positions négatives : la partie cachée). */
  image: Place;
  legende?: Place & { texte: string; taille: number };
};
