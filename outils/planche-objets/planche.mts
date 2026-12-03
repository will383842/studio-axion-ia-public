/**
 * PLANCHE D'ATTENTE (C9-40b-a). Lancé à la main, jamais en CI ; aucun générateur n'importe ce fichier ; rien n'est allumé.
 * Usage (racine) : `pnpm exec tsx outils/planche-objets/planche.mts [dossier]` (défaut : dossier temporaire du système).
 * Une entrée Remotion temporaire est créée dans `studio-rendu/.planche-objets-attente-tmp/` puis supprimée, même en cas d'erreur.
 * CORRECTIONS-PLANCHES-V4-V2 (défauts 2 et 7) : les dimensions viennent de la planche elle-même (cases jamais plus
 * petites que le côté lisible), et le 16:9 est rendu comme les deux autres formats.
 * PLANCHE-OBJETS-169-V1 : la planche est découpée en pages (le 16:9 fait exactement 1920 × 1080, aucune page ne
 * dépasse 8000 px de haut) : UNE composition et UNE image par page, `attente-<format>-<fond>-p<n>.png`. La liste des
 * compositions vient de `compositionsPlancheObjets()` : le script ne la reconstruit pas, il la rend telle quelle.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compositionsPlancheObjets } from "./PlancheObjetsAttente";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = resolve(ICI, "..", "..");
const SORTIE = resolve(process.argv[2] ?? join(tmpdir(), "planche-objets-attente"));
mkdirSync(SORTIE, { recursive: true });

const exiger = createRequire(join(RACINE, "studio-rendu", "package.json"));
type Composition = { width: number; height: number };
const { bundle } = exiger("@remotion/bundler") as { bundle: (o: { entryPoint: string }) => Promise<string> };
const { renderStill, selectComposition } = exiger("@remotion/renderer") as {
  selectComposition: (o: { serveUrl: string; id: string; inputProps: Record<string, unknown> }) => Promise<Composition>;
  renderStill: (o: { composition: Composition; serveUrl: string; output: string; frame: number; inputProps: Record<string, unknown>; chromiumOptions?: { gl?: string } }) => Promise<unknown>;
};

/** Une composition par page et par fond, taille et nom de fichier compris : voir `compositionsPlancheObjets`. */
const COMPOSITIONS = compositionsPlancheObjets();

const dossierTmp = join(RACINE, "studio-rendu", ".planche-objets-attente-tmp");
mkdirSync(dossierTmp, { recursive: true });
const entree = join(dossierTmp, "index.tsx");
writeFileSync(
  entree,
  `import React from "react";
import { Composition, registerRoot } from "remotion";
import { PlancheObjetsAttente } from "../../outils/planche-objets/PlancheObjetsAttente";
import { chargerPoliceMarque } from "../../studio-rendu/compositions/commune/police-marque";
const Planche: React.FC<any> = ({ format, fond, page }) => {
  // Manrope chargée DANS le rendu : sans elle, Chromium dessine le repli générique (Arial/DejaVu) au lieu de la police de marque.
  chargerPoliceMarque();
  return <PlancheObjetsAttente format={format} fond={fond} page={page} />;
};
registerRoot(() => (<>${COMPOSITIONS.map((c) => `<Composition id="${c.id}" component={Planche} width={${c.largeur}} height={${c.hauteur}} fps={25} durationInFrames={100} defaultProps={{ format: "${c.format}", fond: "${c.fond}", page: ${c.page} }} />`).join("")}</>));
`,
);
try {
  const serveUrl = await bundle({ entryPoint: entree });
  for (const c of COMPOSITIONS) {
    const inputProps = { format: c.format, fond: c.fond, page: c.page };
    const composition = await selectComposition({ serveUrl, id: c.id, inputProps });
    const output = join(SORTIE, c.fichier);
    await renderStill({ composition, serveUrl, output, frame: 50, inputProps, chromiumOptions: { gl: "swangle" } });
    console.log(output);
  }
} finally {
  rmSync(dossierTmp, { recursive: true, force: true });
}
