/**
 * PLANCHE D'ATTENTE (C11-T4-v19b). Lancé à la main, jamais en CI ; aucun générateur n'importe ce fichier ; rien n'est allumé.
 * Usage (racine) : `pnpm exec tsx outils/planche-apparition/planche.mts [dossier]` (défaut : dossier temporaire du système).
 * Écrit deux pages HTML (ivoire, noir) à ouvrir dans un navigateur.
 * CORRECTIONS-PLANCHES-V4-V2 (défaut 6) : la police de la marque (Manrope variable, SIL OFL 1.1) est copiée à côté des
 * pages et déclarée en `@font-face` — sans elle, le navigateur dessine un repli générique au lieu de la police de marque.
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PlancheApparition } from "./PlancheApparition";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = resolve(ICI, "..", "..");
const SORTIE = resolve(process.argv[2] ?? join(tmpdir(), "planche-apparition"));
mkdirSync(SORTIE, { recursive: true });

/** Fichier de la police de la marque, le même que celui du rendu (`studio-rendu/compositions/commune/polices/`). */
const FICHIER_POLICE = "Manrope-Variable.ttf";
const SOURCE_POLICE = join(RACINE, "studio-rendu", "compositions", "commune", "polices", FICHIER_POLICE);
/** Les deux noms de la charte pointent le même fichier, comme `chargerPoliceMarque` au rendu. */
const STYLE = [
  `@font-face{font-family:"Manrope";src:url("./${FICHIER_POLICE}") format("truetype");font-weight:200 800;font-display:block}`,
  `@font-face{font-family:"Axion Manrope";src:url("./${FICHIER_POLICE}") format("truetype");font-weight:200 800;font-display:block}`,
  "body{margin:0}",
].join("");
copyFileSync(SOURCE_POLICE, join(SORTIE, FICHIER_POLICE));

for (const fond of ["ivoire", "noir"] as const) {
  const corps = renderToStaticMarkup(React.createElement(PlancheApparition, { fond }));
  const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Planche apparition ${fond}</title><style>${STYLE}</style></head><body>${corps}</body></html>`;
  const sortie = join(SORTIE, `apparition-${fond}.html`);
  writeFileSync(sortie, page);
  console.log(sortie);
}
