import type { IdReseau } from "@/domaine/types";

/**
 * Couleurs qui remplacent le jeton `--res-<réseau>` de globals.css (fichier partagé, non touché) pour séparer
 * LinkedIn / Facebook (tous deux bleus) et Instagram / TikTok. Même principe que couleurs-pinterest.ts : les valeurs vivent ici,
 * clair et sombre, et sont lues par `styleReseau` via `light-dark()`.
 */
export const SURCHARGES_RESEAUX: Readonly<Partial<Record<IdReseau, { clair: string; sombre: string }>>> = {
  facebook: { clair: "#5b3fc4", sombre: "#b4a2f5" },
  tiktok: { clair: "#0b7a75", sombre: "#5fd3cd" },
};

/**
 * Texte posé SUR la couleur d'un réseau (monogramme plein) : le jeton `--surface-1`, blanc en clair (#ffffff) et ardoise sombre en
 * thème sombre (#1d2833). Contraste ≥ 4,5:1 sur les sept couleurs, dans les deux thèmes (voir cal-06-couleurs.test.ts). Aucune couleur en dur :
 * le plan prévoyait `light-dark(#ffffff, #141413)`, refusé par les gardes « aucune couleur hors du thème » des cartes et de l'Agenda.
 */
export const SUR_COULEUR_RESEAU = "var(--surface-1)";
