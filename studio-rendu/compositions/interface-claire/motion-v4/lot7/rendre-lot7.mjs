/**
 * Planche du lot 7 : trois images fixes par modèle (9:16). Usage, depuis `studio-rendu/` :
 *   node compositions/interface-claire/motion-v4/lot7/rendre-lot7.mjs <dossier-sortie> <dossier-temporaire>
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";

const racine = resolve(import.meta.dirname, "../../../.."); // studio-rendu/
const [sortie, tmp] = process.argv.slice(2);
if (!sortie || !tmp) throw new Error("usage : rendre-lot7.mjs <dossier-sortie> <dossier-temporaire>");

const publicDir = resolve(tmp, "public");
mkdirSync(join(publicDir, "polices"), { recursive: true });
mkdirSync(sortie, { recursive: true });
copyFileSync(resolve(racine, "../src/briques/sous-titres/polices/Montserrat-Black.ttf"), join(publicDir, "polices/Montserrat-Black.ttf"));
copyFileSync(resolve(racine, "compositions/commune/polices/Inter-Bold.ttf"), join(publicDir, "polices/Inter-Bold.ttf"));

const serveUrl = await bundle({ entryPoint: resolve(import.meta.dirname, "entree-lot7.tsx"), publicDir, outDir: resolve(tmp, "bundle") });
const navigateur = ["/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"].find((c) => existsSync(c));
const opts = { ...(navigateur ? { browserExecutable: navigateur } : {}), chromiumOptions: { gl: "swangle" } };

for (const id of ["PlancheTitreFixe", "PlancheBarreRecherche"]) {
  const composition = await selectComposition({ serveUrl, id, ...opts });
  for (const image of [3, 60, 88]) await renderStill({ composition, serveUrl, ...opts, frame: image, scale: 0.5, imageFormat: "png", output: resolve(sortie, `${id}-${image}.png`) });
  console.log(id, "ok");
}
