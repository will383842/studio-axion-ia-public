/**
 * LES PLAQUETTES HORS 9:16 (fiche A-10b). PUR, aucun import : le conteneur de rendu n'importe rien de `src/`. Copie de
 * `src/moteurs/montage-facecam/geometrie-animation.ts`, égalité tenue par `tests/facecam/geometrie-animation.test.ts`.
 * Le plan de 1 080 × 1 920 des plaquettes est réduit et posé en haut, centré.
 */
export interface GeometrieFormat {
  echelle: number;
  grossi: number;
  /** Descente de la personne (fraction de H) à partir de la descente du 9:16. */
  descente: (d: number) => number;
  /** Centre des sous-titres sous une carte haute (fraction de H). */
  ligneCarte: number;
}

const REDUCTION_MIN = 0.7;
const GROSSI = 1.25;
const DESCENTE_CARTE = 0.26;
/** Bas de l'emprise des gabarits « tête » et « carte haute ». */
const BAS_M1 = 0.185;
const BAS_M2 = 0.33;

/** `null` en 1 080 × 1 920 : rien n'est ajouté au dessin d'aujourd'hui. */
export function geometrieDeTaille(largeur: number, hauteur: number): GeometrieFormat | null {
  if (largeur === 1080 && hauteur === 1920) return null;
  const reduction = hauteur / 1920;
  const grossi = reduction < REDUCTION_MIN ? GROSSI : 1;
  return {
    echelle: reduction * grossi,
    grossi,
    descente: (d) => (d === 0 ? 0 : d + (grossi - 1) * (d < DESCENTE_CARTE ? BAS_M1 : BAS_M2)),
    ligneCarte: 0.375 + (grossi - 1) * BAS_M2,
  };
}

/** D-08 étape 6 : l'aplat posé derrière une plaquette qui cache la personne, pour qu'aucun bord ne reste vide ; `null` : aucun. */
export function aplatDuModele(modele: string): "ivoire" | "accent" | null {
  if (["FenetreTelephone", "FenetreDouble", "AvantApres", "CarrouselFeuillete"].includes(modele)) return "ivoire";
  return modele === "EclatChiffre" || modele === "dalle-claquee" ? "accent" : null;
}
