/**
 * Génère `src/briques/stylo/metriques-ecriture.ts` : chasse de chaque caractère de Manrope ExtraBold (800), Bold (700),
 * Medium (500) et SemiBold (600), lue dans les instances statiques du fichier Manrope du dépôt
 * (`src/briques/sous-titres/polices/`), celles que le rendu DESSINE pour le tableau animé depuis P7-b.
 * Usage (depuis la racine) : npx tsx tests/tableau/polices/generer-metriques.mts
 */
import { writeFileSync } from "node:fs";
import {
  CARACTERES_ECRITURE,
  FICHIER_MANROPE_BOLD,
  FICHIER_MANROPE_EXTRABOLD,
  FICHIER_MANROPE_MEDIUM,
  FICHIER_MANROPE_SEMIBOLD,
  tableDepuis,
} from "./tables";

const texte = [
  "/**",
  " * MÉTRIQUES RÉELLES des polices écrites au stylo (tableau animé) : chasse de chaque caractère, en unités de la police,",
  " * lue dans `src/briques/sous-titres/polices/` (Manrope-Medium.ttf, Manrope-SemiBold.ttf, Manrope-Bold.ttf,",
  " * Manrope-ExtraBold.ttf, instances statiques du fichier variable de la charte).",
  " * GÉNÉRÉ par tests/tableau/polices/generer-metriques.mts : ne pas modifier à la main. PUR (lu aussi par Remotion).",
  " */",
  `export const CARACTERES_ECRITURE = ${JSON.stringify(CARACTERES_ECRITURE)};`,
  `export const MANROPE_EXTRABOLD = ${JSON.stringify(tableDepuis(FICHIER_MANROPE_EXTRABOLD))};`,
  `export const MANROPE_BOLD = ${JSON.stringify(tableDepuis(FICHIER_MANROPE_BOLD))};`,
  `export const MANROPE_MEDIUM = ${JSON.stringify(tableDepuis(FICHIER_MANROPE_MEDIUM))};`,
  `export const MANROPE_SEMIBOLD = ${JSON.stringify(tableDepuis(FICHIER_MANROPE_SEMIBOLD))};`,
  "",
].join("\n");
writeFileSync("src/briques/stylo/metriques-ecriture.ts", texte, "utf8");
console.log("ok", Array.from(CARACTERES_ECRITURE).length);
