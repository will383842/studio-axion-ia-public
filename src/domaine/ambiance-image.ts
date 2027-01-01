/**
 * Ambiance de l'image (C-09) : « Intérieur », « Extérieur » ou « Aucune » à la place de noms techniques. PUR, client et
 * serveur. Les LUT existent déjà (`src/donnees/luts-axion.ts`) ; rien n'est importé ici.
 */
import { LUT_AUCUNE } from "@/donnees/luts-axion";

export type Ambiance = "interieur" | "exterieur" | "aucune";

export const NOMS_AMBIANCE: Record<Ambiance, string> = { interieur: "Intérieur", exterieur: "Extérieur", aucune: "Aucune" };

/** Intensité posée avec une ambiance. Provisoire : à confirmer sur de vraies prises. */
export const INTENSITE_DEPART = 40;

const LUT_PAR_AMBIANCE: Record<Ambiance, string> = { interieur: "lut-axion-doux", exterieur: "lut-axion-naturel", aucune: LUT_AUCUNE };

export function lutPourAmbiance(a: Ambiance): string {
  return LUT_PAR_AMBIANCE[a];
}

/** null : rien de choisi. « avancee » : une autre LUT, choisie à la main. */
export function ambianceDeLut(lutId: string | null | undefined): Ambiance | "avancee" | null {
  if (!lutId) return null;
  return (Object.keys(LUT_PAR_AMBIANCE) as Ambiance[]).find((a) => LUT_PAR_AMBIANCE[a] === lutId) ?? "avancee";
}

/** Seuils provisoires sur le b* du mur : chaud = Intérieur, froid = Extérieur, entre les deux = aucun conseil. */
const MUR_CHAUD_B = 8;
const MUR_FROID_B = 4;

/** `murLab` : couleur du mur mesurée par l'aligneur (`mesurer_image`). */
export function ambianceConseillee(m: { murLab?: readonly number[] }): Exclude<Ambiance, "aucune"> | null {
  const b = m.murLab?.[2];
  if (b === undefined || !Number.isFinite(b)) return null;
  if (b >= MUR_CHAUD_B) return "interieur";
  return b < MUR_FROID_B ? "exterieur" : null;
}
