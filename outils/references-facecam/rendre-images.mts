/**
 * D-26 : rend les images du jeu d'essai, puis compare deux rendus (l'ancien code et le nouveau). Aucune image n'est
 * rangée dans le dépôt. Rendu sur GitHub (`.github/workflows/images-facecam.yml`), jamais sur le serveur.
 *
 * Ce contrôle ne voit NI la retouche du visage, NI les coupes, NI le son.
 *
 * Usage (racine) :
 *   IMAGES_SORTIE=<d> pnpm exec vitest run tests/references-facecam/scenes-images.test.ts
 *   pnpm exec tsx outils/references-facecam/rendre-images.mts --scenes <d>/scenes.json --sortie <dossier> [--extrait]
 *   pnpm exec tsx outils/references-facecam/rendre-images.mts --comparer <avant> --avec <apres> --sortie <dossier>
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CAS, FPS } from "./cas-images.mjs";
import { comparerCas, nonAcceptes } from "./comparer-images.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = resolve(ICI, "..", "..");
const ECHELLE = 0.5;
/** Demi-hauteur de la bande du texte autour du centre de la ligne, à pleine taille. */
const DEMI_BANDE = 120;
/** L'extrait regardé par le propriétaire : 10 s du texte court, sans son. */
const EXTRAIT = { cas: "court-9x16", secondes: 10 };

const lire = (nom: string) => {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

interface Scene {
  id: string;
  largeur: number;
  hauteur: number;
  images: { image: number; ligneY: number | null }[];
  fond: string;
  texte: unknown;
  plans: unknown;
  visages: unknown;
}

const json = <T,>(f: string) => JSON.parse(readFileSync(f, "utf8")) as T;

async function rendre(fichierScenes: string, sortie: string, extrait: boolean): Promise<void> {
  const scenes = json<Scene[]>(fichierScenes);
  mkdirSync(sortie, { recursive: true });
  const rendu = join(RACINE, "studio-rendu");
  const exiger = createRequire(join(rendu, "package.json"));
  const { bundle } = exiger("@remotion/bundler") as typeof import("@remotion/bundler");
  const { ensureBrowser, renderMedia, renderStill, selectComposition } = exiger("@remotion/renderer") as typeof import("@remotion/renderer");

  const tmp = join(rendu, ".images-facecam-tmp");
  mkdirSync(tmp, { recursive: true });
  const entree = join(tmp, "index.tsx");
  writeFileSync(
    entree,
    `import React from "react";
import { Composition, registerRoot } from "remotion";
import { PlancheFacecam } from "../../outils/references-facecam/PlancheFacecam";
const taille = ({ props }: any) => ({ width: props.largeur, height: props.hauteur, durationInFrames: props.texte.images + 1 });
const Planche: React.FC<any> = (p) => <PlancheFacecam {...p} />;
registerRoot(() => <Composition id="ImagesFacecam" component={Planche} width={1080} height={1920} fps={${FPS}} durationInFrames={1} defaultProps={{}} calculateMetadata={taille} />);
`,
  );
  try {
    const serveUrl = await bundle({
      entryPoint: entree,
      // Un seul React et un seul Remotion : ceux de `studio-rendu`, même pour les fichiers rangés hors de lui.
      webpackOverride: (c) => ({
        ...c,
        resolve: {
          ...c.resolve,
          alias: { ...(c.resolve?.alias ?? {}), "@": join(RACINE, "src"), react: join(rendu, "node_modules", "react"), "react-dom": join(rendu, "node_modules", "react-dom"), remotion: dirname(exiger.resolve("remotion/package.json")) },
        },
      }),
    });
    const navigateur = lire("navigateur") ?? process.env.STUDIO_RENDU_NAVIGATEUR;
    if (!navigateur) await ensureBrowser();
    const reglages = { browserExecutable: navigateur ?? null, chromiumOptions: { gl: "swangle" as const } };
    for (const s of scenes) {
      const inputProps = s as unknown as Record<string, unknown>;
      const composition = await selectComposition({ serveUrl, id: "ImagesFacecam", inputProps, ...reglages });
      for (const { image } of s.images) await renderStill({ composition, serveUrl, frame: image, output: join(sortie, `${s.id}-${image}.png`), scale: ECHELLE, inputProps, ...reglages });
    }
    if (extrait) {
      const s = scenes.find((x) => x.id === EXTRAIT.cas)!;
      const inputProps = s as unknown as Record<string, unknown>;
      const composition = await selectComposition({ serveUrl, id: "ImagesFacecam", inputProps, ...reglages });
      await renderMedia({ composition, serveUrl, codec: "h264", muted: true, scale: ECHELLE, frameRange: [0, EXTRAIT.secondes * FPS - 1], outputLocation: join(sortie, "extrait-10s.mp4"), inputProps, ...reglages });
    }
    copyFileSync(fichierScenes, join(sortie, "scenes.json"));
    const demandes = join(dirname(fichierScenes), "demandes.json");
    if (existsSync(demandes)) copyFileSync(demandes, join(sortie, "demandes.json"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function enImage(png: string) {
  if (!existsSync(png)) return null;
  const b = readFileSync(png);
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", png, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 29 });
  if (r.status !== 0) throw new Error(`ffmpeg n'a pas lu une image : ${r.stderr?.toString()}`);
  return { largeur: b.readUInt32BE(16), hauteur: b.readUInt32BE(20), rgba: new Uint8Array(r.stdout) };
}

const empreinte = (x: Uint8Array | string) => createHash("sha256").update(x).digest("hex").slice(0, 16);
const pourCent = (x: number) => `${(x * 100).toFixed(2).replace(".", ",")} %`;

/** Avant et après côte à côte ; un seul des deux : il est copié tel quel. */
function cote(avant: string, apres: string, sortie: string): void {
  if (existsSync(avant) && existsSync(apres)) {
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", avant, "-i", apres, "-filter_complex", "[0]pad=iw+16:ih:0:0:red[a];[a][1]hstack", "-frames:v", "1", sortie]);
    if (r.status === 0) return;
  }
  if (existsSync(apres)) copyFileSync(apres, sortie);
  else if (existsSync(avant)) copyFileSync(avant, sortie);
}

function comparer(avant: string, apres: string, sortie: string): number {
  mkdirSync(sortie, { recursive: true });
  const scenesAvant = json<Scene[]>(join(avant, "scenes.json"));
  const scenesApres = json<Scene[]>(join(apres, "scenes.json"));
  const ids = [...new Set([...CAS.map((c) => c.id), ...scenesAvant.map((s) => s.id), ...scenesApres.map((s) => s.id)])];
  const changes: { cas: string; image: number; empreinteApres: string; detail: string }[] = [];
  let total = 0;
  for (const id of ids) {
    const a = scenesAvant.find((s) => s.id === id);
    const b = scenesApres.find((s) => s.id === id);
    for (const image of [...new Set([...(a?.images ?? []), ...(b?.images ?? [])].map((i) => i.image))].sort((x, y) => x - y)) {
      total++;
      const fa = join(avant, `${id}-${image}.png`);
      const fb = join(apres, `${id}-${image}.png`);
      const ia = enImage(fa);
      const ib = enImage(fb);
      const bandes = [a, b].flatMap((s) => {
        const y = s?.images.find((i) => i.image === image)?.ligneY;
        return typeof y === "number" ? [{ haut: (y - DEMI_BANDE) * ECHELLE, bas: (y + DEMI_BANDE) * ECHELLE }] : [];
      });
      const r = comparerCas(ia, ib, bandes);
      if (!r.change) continue;
      changes.push({ cas: id, image, empreinteApres: ib ? empreinte(ib.rgba) : "absente", detail: !ia ? "absente avant" : !ib ? "absente après" : `image ${pourCent(r.partImage)}, bande du texte ${pourCent(r.partBande)}` });
      cote(fa, fb, join(sortie, `${id}-${image}.png`));
    }
  }
  // Autres générateurs : leurs demandes de rendu doivent être identiques au caractère près.
  const demandes = (d: string) => (existsSync(join(d, "demandes.json")) ? json<Record<string, string>>(join(d, "demandes.json")) : {});
  const da = demandes(avant);
  const db = demandes(apres);
  for (const nom of [...new Set([...Object.keys(da), ...Object.keys(db)])]) {
    if (da[nom] !== db[nom]) changes.push({ cas: `demande:${nom}`, image: 0, empreinteApres: db[nom] === undefined ? "absente" : empreinte(db[nom]), detail: "demande de rendu différente" });
  }

  const refuses = nonAcceptes(changes, json(join(ICI, "images-acceptees.json")));
  console.log(`## images-facecam\n\n${total} images comparées, ${Object.keys(db).length} demandes d'autres générateurs, ${changes.length} changement(s), ${refuses.length} non accepté(s).`);
  console.log("\nCe contrôle ne voit ni la retouche du visage, ni les coupes, ni le son.");
  if (changes.length) {
    console.log("\n| Cas | Image | Écart | Empreinte après | Accepté |\n|---|---|---|---|---|");
    for (const c of changes) console.log(`| ${c.cas} | ${c.image} | ${c.detail} | ${c.empreinteApres} | ${refuses.includes(c) ? "non" : "oui"} |`);
    console.log("\nPour accepter un changement voulu : une ligne `{ cas, image, empreinteApres, raison }` dans `outils/references-facecam/images-acceptees.json`.");
  }
  return refuses.length ? 1 : 0;
}

const sortie = lire("sortie");
if (!sortie) throw new Error("--sortie <dossier> est obligatoire.");
const avant = lire("comparer");
if (avant) process.exit(comparer(resolve(avant), resolve(lire("avec")!), resolve(sortie)));
const scenes = lire("scenes");
if (!scenes) throw new Error("--scenes <scenes.json> ou --comparer <dossier> est obligatoire.");
await rendre(resolve(scenes), resolve(sortie), process.argv.includes("--extrait"));
