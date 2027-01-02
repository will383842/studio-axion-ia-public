/**
 * À QUELLE ÉTAPE L'IMAGE PERD DU DÉTAIL (fiche C-16). Rejoue les encodages de la chaîne face caméra avec FFmpeg et note
 * chaque étape contre l'image d'origine. Les réglages sont LUS dans le code de la chaîne (`image.py`,
 * `image-ffmpeg.ts`, `ffmpeg.ts`), jamais recopiés. Le détourage et la retouche (cv2, mediapipe) ne sont pas rejoués.
 *
 *   node outils/mesures-facecam/generations.mjs                       prise « verticale » du banc, 5 s
 *   node outils/mesures-facecam/generations.mjs --prise-privee <d>    dossier HORS du dépôt ; seuls des nombres sortent
 *
 * Aucun réseau. Les fichiers de travail vont dans un dossier temporaire, effacé à la fin.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { tsImport } from "tsx/esm/api";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const IMAGE_PY = readFileSync(join(RACINE, "studio-aligneur/aligneur/image.py"), "utf8");
const MEDIA_PY = readFileSync(join(RACINE, "studio-aligneur/aligneur/media.py"), "utf8");
const FFMPEG_TS = await tsImport("../../studio-rendu/src/composition/ffmpeg.ts", import.meta.url);
const IMAGE_TS = await tsImport("../../studio-rendu/src/composition/image-ffmpeg.ts", import.meta.url);

const DUREE_SEC = 5;
const GRAIN_PCT = 2;
const DEBIT_MAX_KBPS = 20000;
/** Images lues par le contrôle d'alignement : assez pour voir un décalage, sans tripler le temps de calcul. */
const IMAGES_ALIGNEMENT = 12;
const SEUIL_CADRAGE_VMAF = 0.5;

function constante(source, nom) {
  const m = new RegExp(`^${nom} = (?:"([^"]*)"|(\\d+))`, "m").exec(source);
  if (!m) throw new Error(`Constante introuvable dans le code : ${nom}.`);
  return m[1] ?? m[2];
}

function extrait(source, depuis, debut, fin) {
  const i = source.indexOf(depuis);
  const j = source.indexOf(debut, i);
  const k = source.indexOf(fin, j);
  if (i < 0 || j < 0 || k < 0) throw new Error(`Commande introuvable dans le code : ${depuis}.`);
  return source.slice(j, k);
}

/** Réglages d'encodage d'une commande d'image.py, de `"-c:v"` jusqu'à `"-g"` (exclu). */
function encodagePython(fonction) {
  const bloc = extrait(IMAGE_PY, fonction, '"-c:v", "libx264"', '"-g",');
  return [...bloc.matchAll(/"([^"]*)"|str\((\w+)\)/g)].map((m) => m[1] ?? constante(IMAGE_PY, m[2]));
}

const ETIQUETTES = constante(MEDIA_PY, "ETIQUETTES_BT709");

/** Filtre de la passe sans LUT (`filtre_lut`). */
const FILTRE_PASSE = /vers_yuv = "([^"]+)"/.exec(IMAGE_PY)[1];
/** Filtre du cadrage, tel qu'écrit dans `executer_cadrage`. */
const FILTRE_CADRAGE = /(crop=\{largeur\}[^"]*\{ETIQUETTES_BT709\})/.exec(IMAGE_PY)[1];

function encodageHabillage(cadence, sortie) {
  const cadrage = { valeur: "large", zoom: 1, zoomFin: 1, pointX: 0.5, pointY: 0.38 };
  const image = {
    ratio: "9:16", largeur: sortie.largeur, hauteur: sortie.hauteur, fps: cadence, images: cadence, source10bits: true, sourcePreCadree: true,
    decor: { teinte: "#2A2420", directionLumiere: "gauche", flouPx: 0, clair: false },
    doubles: { principal: { type: "video", url: "m.mov", transparent: false } },
    plans: [{ debutSec: 0, finSec: 1, type: "double", angle: "principal", cadrage }],
  };
  const args = IMAGE_TS.argumentsImageFfmpeg(image, { grainPct: 0, grainTaillePx: 2, vignettePct: 0 }, { doubles: { principal: { fichier: "m.mov", video: true } }, illustrations: {}, luts: [], son: "s.wav", cartes: {} }, 1, "x.mov");
  return args.slice(args.indexOf("-c:v"), args.indexOf("-color_primaries"));
}

/** La liste des commandes, dans l'ordre. `{entree}` et `{sortie}` sont à remplacer. PUR. */
export function etapes({ cadrage, cadence, sortie, grainPct = GRAIN_PCT }) {
  const couleurs = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"];
  const valeurs = { largeur: cadrage.largeur, hauteur: cadrage.hauteur, x: cadrage.x, y: cadrage.y, W: sortie.largeur, H: sortie.hauteur, ETIQUETTES_BT709: ETIQUETTES };
  const filtreCadrage = FILTRE_CADRAGE.replace(/\{(\w+)\}/g, (_, nom) => String(valeurs[nom]));
  const graphe = FFMPEG_TS.chaineCouleurs({ grainPct, grainTaillePx: 2, vignettePct: 0 }, [], sortie, { entree: "[0:v]", grain: "[1:v]", dejaRvb: false, dixBits: true });
  const exportP = { fps: cadence, debitKbps: 18000, debitMaxKbps: DEBIT_MAX_KBPS, audioKbps: 256, audioHz: 48000, mode: "crf", crf: 17, source10bits: true };
  const transparent = `color=c=black@0.0:s=${sortie.largeur}x${sortie.hauteur}:r=${cadence},format=rgba`;
  return [
    { nom: "passe", avecPerte: false, args: ["-i", "{entree}", "-an", "-filter_complex", `[0:v]format=rgb48le,${FILTRE_PASSE},${ETIQUETTES}[v]`, "-map", "[v]", ...encodagePython("def commande_encodeur"), ...couleurs, "{sortie}"] },
    { nom: "cadrage", avecPerte: false, args: ["-i", "{entree}", "-an", "-vf", filtreCadrage, ...encodagePython("def executer_cadrage"), ...couleurs, "{sortie}"] },
    { nom: "habillage", avecPerte: false, args: ["-i", "{entree}", "-f", "lavfi", "-i", FFMPEG_TS.sourceGrain(sortie, 2, cadence, DUREE_SEC), "-an", "-filter_complex", graphe, "-map", "[v]", ...encodageHabillage(cadence, sortie), ...couleurs, "{sortie}"] },
    { nom: "export", avecPerte: true, args: ["-i", "{entree}", "-f", "lavfi", "-i", transparent, "-an", "-filter_complex", FFMPEG_TS.grapheExport(true), "-map", "[v]", ...FFMPEG_TS.reglagesVideo(exportP), "-shortest", "{sortie}"] },
  ];
}

export function compterEncodages(liste) {
  return { total: liste.length, avecPerte: liste.filter((e) => e.avecPerte).length };
}

/** `notes` : `{ passe: { vmaf }, cadrage: { vmaf } }`. Sans VMAF, rien n'est jugé et rien ne change. PUR. */
export function verdict(notes) {
  const avant = notes?.passe?.vmaf;
  const apres = notes?.cadrage?.vmaf;
  if (!Number.isFinite(avant) || !Number.isFinite(apres)) return { perteCadrage: null, suite: "garder" };
  const perteCadrage = Math.round((avant - apres) * 100) / 100;
  return { perteCadrage, suite: perteCadrage < SEUIL_CADRAGE_VMAF ? "garder" : "ouvrir-une-fiche" };
}

export function refuserDansLeDepot(dossier) {
  const chemin = relative(realpathSync(RACINE), realpathSync(resolve(dossier)));
  if (chemin === "" || (chemin !== ".." && !chemin.startsWith(`..${sep}`))) {
    throw new Error("Le dossier des prises privées doit être hors du dépôt.");
  }
}

function ffmpeg(args, quoi) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-y", ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  // La sortie de FFmpeg cite les fichiers : elle n'est jamais recopiée.
  if (r.status !== 0) throw new Error(`FFmpeg a échoué : ${quoi}.`);
  return r.stderr;
}

const vmafPresent = () => / libvmaf /.test(spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" }).stdout ?? "");

/** Graphe de comparaison : temps remis à zéro (`setpts=N/cadence/TB`), décalage d'images éventuel pour le contrôle. */
function comparaison(cadence, decalage, filtre) {
  const pret = (entree, saut, nom) => `[${entree}:v]${saut ? `trim=start_frame=${saut},` : ""}setpts=N/${cadence}/TB,format=yuv420p10le[${nom}]`;
  return `${pret(1, Math.max(0, -decalage), "d")};${pret(0, Math.max(0, decalage), "r")};[d][r]${filtre}`;
}

function psnr(reference, fichier, cadence, decalage, images) {
  const sortie = ffmpeg(["-i", reference, "-i", fichier, "-filter_complex", comparaison(cadence, decalage, "psnr=shortest=1"), ...(images ? ["-frames:v", String(images)] : []), "-f", "null", "-"], "comparaison");
  return notePsnr(sortie);
}

/** PSNR lu dans la sortie de FFmpeg ; images identiques (« inf ») : 100. */
function notePsnr(sortie) {
  const m = /PSNR .*average:(inf|[\d.]+)/.exec(sortie);
  if (!m) throw new Error("Note PSNR introuvable.");
  return m[1] === "inf" ? 100 : Number(m[1]);
}

/** Note un fichier contre sa référence (même taille, même cadence). Des images décalées : refus, aucune note. */
export function noter(reference, fichier, { cadence }) {
  const debut = (d) => psnr(reference, fichier, cadence, d, IMAGES_ALIGNEMENT);
  const aLaPlace = debut(0);
  if ([-1, 1].some((d) => debut(d) > aLaPlace + 1)) throw new Error("Images décalées : aucune note.");
  const entrees = ["-i", reference, "-i", fichier, "-filter_complex"];
  if (vmafPresent()) {
    const sortie = ffmpeg([...entrees, comparaison(cadence, 0, "libvmaf=shortest=1"), "-f", "null", "-"], "note VMAF");
    return { vmaf: Number(/VMAF score: ([\d.]+)/.exec(sortie)?.[1]), psnr: psnr(reference, fichier, cadence, 0) };
  }
  // PSNR et SSIM en une seule lecture : `psnr` rend son entrée principale telle quelle à `ssim`.
  const graphe = comparaison(cadence, 0, "psnr=shortest=1[p];[p][r2]ssim=shortest=1").replace("[r];[d][r]", "[r0];[r0]split[r][r2];[d][r]");
  const sortie = ffmpeg([...entrees, graphe, "-f", "null", "-"], "note PSNR et SSIM");
  return { psnr: notePsnr(sortie), ssim: Number(/SSIM .*All:([\d.]+)/.exec(sortie)?.[1]) };
}

function lancer(etape, entree, sortie) {
  ffmpeg(etape.args.map((a) => (a === "{entree}" ? entree : a === "{sortie}" ? sortie : a)), etape.nom);
  return sortie;
}

/** Notes après chaque étape, avec et sans grain, pour UNE prise. */
function mesurer(prise, travail) {
  const cadence = 25;
  const sortie = { largeur: 1080, hauteur: 1920 };
  const reference = join(travail, "reference.mkv");
  ffmpeg(["-i", prise, "-t", String(DUREE_SEC), "-an", "-vf", `fps=${cadence},crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=${sortie.largeur}:${sortie.hauteur}:flags=lanczos:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p10le,${ETIQUETTES}`, "-c:v", "ffv1", reference], "image de référence");
  const lignes = [];
  const notes = {};
  for (const grainPct of [0, GRAIN_PCT]) {
    const liste = etapes({ cadrage: { ...sortie, x: 0, y: 0 }, cadence, sortie, grainPct });
    let courant = grainPct === 0 ? reference : join(travail, "cadrage-0.mov");
    // Passe et cadrage ne portent pas de grain : la seconde série repart du cadrage.
    for (const etape of grainPct === 0 ? liste : liste.slice(2)) {
      courant = lancer(etape, courant, join(travail, `${etape.nom}-${grainPct}.${etape.nom === "export" ? "mp4" : "mov"}`));
      const note = noter(reference, courant, { cadence });
      notes[grainPct === 0 ? etape.nom : `${etape.nom}AvecGrain`] = note;
      lignes.push({ etape: etape.nom, grainPct, ...note });
    }
    // L'export seul ne passe pas par l'habillage : il ne porte jamais de grain, une mesure suffit.
    if (grainPct === 0) {
      const seul = lancer(liste.at(-1), reference, join(travail, "seul.mp4"));
      lignes.push({ etape: "export seul, depuis l'original", grainPct, ...noter(reference, seul, { cadence }) });
    }
  }
  return { lignes, verdict: verdict(notes) };
}

export function rapport(resultats) {
  const colonnes = resultats[0]?.lignes[0]?.vmaf !== undefined ? ["vmaf", "psnr"] : ["psnr", "ssim"];
  const texte = [colonnes[0] === "vmaf" ? "Note : VMAF (et PSNR)." : "Note : PSNR et SSIM (libvmaf absent de ce FFmpeg)."];
  resultats.forEach((r, i) => {
    texte.push("", `Prise ${i + 1}`, "", `| Étape | Grain | ${colonnes.map((c) => c.toUpperCase()).join(" | ")} |`, "|---|---|---|---|");
    for (const l of r.lignes) texte.push(`| ${l.etape} | ${l.grainPct} % | ${colonnes.map((c) => (c === "ssim" ? l[c].toFixed(4) : l[c].toFixed(2))).join(" | ")} |`);
    texte.push("", r.verdict.perteCadrage === null ? "Cadrage : non jugé (VMAF nécessaire)." : `Cadrage : ${r.verdict.perteCadrage} point(s) de VMAF, suite : ${r.verdict.suite}.`);
  });
  return texte.join("\n");
}

async function principal(args) {
  const travail = mkdtempSync(join(tmpdir(), "generations-"));
  try {
    const i = args.indexOf("--prise-privee");
    let prises;
    if (i >= 0) {
      if (!args[i + 1]) throw new Error("--prise-privee attend un dossier.");
      refuserDansLeDepot(args[i + 1]);
      prises = readdirSync(args[i + 1]).filter((n) => /\.(mp4|mov|mkv|m4v)$/i.test(n)).sort().map((n) => join(args[i + 1], n));
    } else {
      const { fabriquer } = await import("../banc-facecam/fabriquer.mjs");
      prises = await fabriquer(["verticale"], travail);
    }
    const resultats = [];
    for (const [rang, prise] of prises.entries()) {
      try {
        resultats.push(mesurer(prise, mkdtempSync(join(travail, "prise-"))));
      } catch (e) {
        console.error(`Prise ${rang + 1} : non mesurée (${e instanceof Error && !e.message.includes(sep) ? e.message : "erreur de lecture"})`);
        process.exitCode = 1;
      }
    }
    console.log(rapport(resultats));
  } finally {
    rmSync(travail, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await principal(process.argv.slice(2)).catch((e) => {
    // Les erreurs de fichiers citent des chemins : seuls les messages de l'outil sortent.
    console.error(e?.code ? "Dossier ou fichier illisible." : e.message);
    process.exitCode = 1;
  });
}
