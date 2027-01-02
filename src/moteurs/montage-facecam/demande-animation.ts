/**
 * La demande de rendu des animations sur la vidéo déjà montée (fiche A-09a). PUR : le réglage `facecam.renduSurPiste`
 * arrive en argument ; aucune clé ni adresse signée n'est fabriquée ici, l'appelant signe. Personne ne l'appelle encore.
 */
import { DIMENSIONS_FACECAM, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { versTemps, type BlocAnimation } from "@/domaine/facecam-animation";
import type { MotHorodate } from "@/domaine/types";

export interface EntreeDemandeAnimation {
  allume: boolean;
  bloc: BlocAnimation | null;
  mots: readonly MotHorodate[];
  pisteCle: string;
  dureeSec: number;
  cadence: 25 | 30;
  ratio: RatioFacecam;
  /** Les plaquettes jouent leurs bruitages ; absent : le champ n'est pas envoyé. */
  bruitages?: boolean;
}
export type DemandeAnimation = { operation: "facecam-animation"; file: "longue"; lectures: { piste: string }; parametres: Record<string, unknown> };

export function demandeAnimation(e: EntreeDemandeAnimation): { demande: DemandeAnimation } | { rien: "eteint" | "sans-animation" | "cadence" | "format" } {
  if (!e.allume) return { rien: "eteint" };
  if (!e.bloc?.plaquettes.length) return { rien: "sans-animation" };
  if (e.cadence !== 30) return { rien: "cadence" };
  const taille = DIMENSIONS_FACECAM[e.ratio];
  if (!taille) return { rien: "format" };
  const elementsV4 = versTemps(e.bloc, e.mots);
  if (!elementsV4.length) return { rien: "sans-animation" };
  return {
    demande: {
      operation: "facecam-animation",
      file: "longue",
      lectures: { piste: e.pisteCle },
      parametres: { dureeSec: e.dureeSec, cadence: 30, largeur: taille.largeur, hauteur: taille.hauteur, plan: { elementsV4 }, ...(e.bruitages === undefined ? {} : { bruitages: e.bruitages }) },
    },
  };
}
