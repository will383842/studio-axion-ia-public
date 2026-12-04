import type { CSSProperties } from "react";

/**
 * Barre de gauche et onglets du bas en terracotta (plus de bleu) : on reprend les jetons de la barre
 * à partir de l'orange et de la surface, donc clair et sombre suivent tout seuls.
 */
export const STYLE_BARRE_TERRACOTTA = {
  "--barre-fond": "color-mix(in srgb, var(--orange) 16%, var(--surface-1))",
  "--barre-trait": "color-mix(in srgb, var(--orange) 32%, var(--surface-1))",
  "--barre-actif": "color-mix(in srgb, var(--orange) 8%, var(--surface-1))",
  "--barre-texte": "var(--texte)",
  "--barre-doux": "var(--texte)",
  "--barre-faible": "var(--texte-doux)",
  "--barre-accent": "var(--orange-vif)",
  "--barre-encre": "var(--sur-orange)",
} as CSSProperties;
