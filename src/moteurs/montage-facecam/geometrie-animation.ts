/**
 * LES ANIMATIONS EN 4:5, EN CARRÉ ET EN 16:9, partie pure (fiche A-10b). PUR.
 * Une seule mise à l'échelle, pas un dessin par format : le plan de 1 080 × 1 920 des plaquettes est réduit et posé en
 * haut, centré. Rien ne l'appelle encore : le branchement est noté dans `pilotage/journal/A-10b.md`.
 */
import { DIMENSIONS_FACECAM, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { DESCENTE_V4, EMPRISE_V4, SLOTS_V4, type SlotV4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";

export interface GeometrieAnimation {
  /** Échelle du plan de 1 080 × 1 920 dans l'image du format. */
  echelle: number;
  /** Part de grossissement ajoutée pour que le texte reste lisible. */
  grossi: number;
  /** Descente de la personne (fraction de H) à partir de la descente du 9:16. */
  descente: (d: number) => number;
  /** Centre des sous-titres sous une carte haute (fraction de H). */
  ligneCarte: number;
  /** Emplacements animés dans ce format. */
  slots: readonly SlotV4[];
}

const PLAN = DIMENSIONS_FACECAM["9:16"];
/** Sous cette réduction de hauteur, le plus petit texte (40 px) passerait sous 28 px : on regrossit. */
const REDUCTION_MIN = 0.7;
const GROSSI = 1.25;
const LIGNE_CARTE_916 = 0.375;

/** D-08 étape 6 : les modèles qui cachent la personne et ont un aplat derrière eux hors 9:16 (même liste au rendu). */
const AVEC_APLAT: readonly string[] = ["FenetreTelephone", "FenetreDouble", "AvantApres", "CarrouselFeuillete", "EclatChiffre", "dalle-claquee"];
export const aAplat = (modele: string): boolean => AVEC_APLAT.includes(modele);

/** `pleinEcran` : le conteneur sait poser l'aplat et la commande porte la marque d'incrustation. */
export function geometrieAnimation(ratio: RatioFacecam, pleinEcran = false): GeometrieAnimation {
  const reduction = DIMENSIONS_FACECAM[ratio].hauteur / PLAN.hauteur;
  const grossi = reduction < REDUCTION_MIN ? GROSSI : 1;
  return {
    echelle: reduction * grossi,
    grossi,
    // La tête garde la même marge sous la plaquette grossie : on ajoute ce dont son bas a descendu.
    descente: (d) => (d === 0 ? 0 : d + (grossi - 1) * EMPRISE_V4[d < DESCENTE_V4.D2 ? "M1" : "M2"].y1),
    ligneCarte: LIGNE_CARTE_916 + (grossi - 1) * EMPRISE_V4.M2.y1,
    slots: ratio === "9:16" ? SLOTS_V4 : pleinEcran ? ["tete", "carte", "fenetre", "plein-cadre"] : ["tete", "carte"],
  };
}

/** Rectangle (fractions de l'image du format) de la plaquette posée. */
export function emprisePlaquette(gabarit: "M1" | "M2", ratio: RatioFacecam): { x0: number; y0: number; x1: number; y1: number } {
  const { echelle, grossi } = geometrieAnimation(ratio);
  const e = EMPRISE_V4[gabarit];
  const x = (v: number) => 0.5 + ((v - 0.5) * PLAN.largeur * echelle) / DIMENSIONS_FACECAM[ratio].largeur;
  // En hauteur, le plan réduit couvre l'image fois le grossissement.
  return { x0: ratio === "9:16" ? e.x0 : x(e.x0), y0: e.y0 * grossi, x1: ratio === "9:16" ? e.x1 : x(e.x1), y1: e.y1 * grossi };
}
