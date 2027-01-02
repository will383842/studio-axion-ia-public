/**
 * X-22a — temps et mémoire du rendu final (cartes, sous-titres, composition, contrôle), en taille normale puis réduite.
 *
 * `sons` (sur une machine avec ffmpeg) : fabrique le son des prises avec le banc d'essai face caméra.
 *     node outils/mesure-apercu/composer.mts sons --dossier <d>
 * `rendre` (DANS une copie du conteneur de rendu, après `mesurer.py` ; commandes : docs/facecam/MESURE-APERCU.md) :
 *     tsx outils/mesure-apercu/composer.mts rendre --dossier /travail --prise 60s
 *
 * Aucun code du rendu n'est modifié : ses compositions et ses commandes FFmpeg sont appelées, mêmes données aux deux
 * tailles (`scale` 0,5 pour le navigateur, `crf` 28 pour l'export réduit). Un processus neuf par étape.
 */
import { execFile, spawn } from "node:child_process";
import { appendFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const ICI = fileURLToPath(import.meta.url);
const DUREES: Record<string, number> = { "10s": 10, "60s": 60, "180s": 180 };
const TAILLES = { normale: { echelle: 1, crf: 17 }, reduite: { echelle: 0.5, crf: 28 } } as const;
type Taille = keyof typeof TAILLES;
const ETAPES = ["cartes", "composition", "controle"] as const;
type Etape = (typeof ETAPES)[number];
const FPS = 25;
const CARTE_SEC = 4;
const MODELES = ["liste", "chiffre", "titre"] as const;
const lancer = promisify(execFile);
const ffmpeg = (args: string[], cwd?: string) => lancer("ffmpeg", args, { maxBuffer: 64 * 1024 * 1024, cwd });

const option = (nom: string) => (process.argv.includes(nom) ? process.argv[process.argv.indexOf(nom) + 1] : undefined);
const racineRendu = () => resolve(option("--racine") ?? join(dirname(ICI), "..", "..", "studio-rendu"));
/** Module du conteneur de rendu ou d'une brique partagée, chargé à la demande (le mode `sons` n'en a pas besoin). */
const charger = (chemin: string) => import(pathToFileURL(join(racineRendu(), chemin)).href);

/** Début des trois cartes : réparties sur toute la durée. */
const debutsCartes = (dureeSec: number) => [0.1, 0.4, 0.7].map((p) => +(p * dureeSec).toFixed(2));

/** Durée du montage (la prise moins ses coupes) : c'est elle que le rendu final doit tenir. */
async function dureeDe(fichier: string): Promise<number> {
  const { stdout } = await lancer("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", fichier]);
  return Number(stdout.trim());
}

/** Des sous-titres sur toute la durée : quatre mots par groupe, deux mots par seconde. */
function sousTitres(dureeSec: number) {
  const mots = Array.from({ length: Math.floor(dureeSec * 2) }, (_, i) => ({ mot: ["voici", "une", "phrase", "d'essai"][i % 4], debutSec: i / 2, finSec: i / 2 + 0.45 }));
  const segments = Array.from({ length: Math.ceil(mots.length / 4) }, (_, i) => {
    const groupe = mots.slice(i * 4, i * 4 + 4);
    return { id: `s${i}`, debutSec: groupe[0].debutSec, finSec: groupe[groupe.length - 1].finSec, mots: groupe };
  });
  return { largeur: 1080, hauteur: 1920, segments, base: "karaoke", couleurs: { texte: "#F3EDE4", accent: "#E07040", contour: "#16120F" }, largeurMaxPx: 900, positions: { milieuPct: 48, hautPct: 20, basPct: 75 } };
}

async function cartes(base: string, taille: Taille): Promise<() => Promise<void>> {
  const { preparerCarte, miseEnPage } = await charger("../src/briques/motion/demande.ts");
  const { CATALOGUE_MOTION } = await charger("../src/briques/motion/catalogue.ts");
  const { paquetCompositions, REGLAGES_RENDU } = await charger("src/remotion.ts");
  const { renderMedia, selectComposition } = await import(pathToFileURL(join(racineRendu(), "node_modules/@remotion/renderer/dist/index.js")).href);
  // Le paquet des compositions est construit avant le chronomètre : le conteneur en service le garde.
  const serveUrl = await paquetCompositions();
  return async () => {
    for (const [i, modele] of MODELES.entries()) {
      const { parametres } = preparerCarte({ carte: { modele, donnees: CATALOGUE_MOTION[modele].exemple } }, miseEnPage("9:16", "moitie-haute", CARTE_SEC));
      const composition = await selectComposition({ serveUrl, id: parametres.composition, inputProps: parametres.proprietes });
      await renderMedia({ ...REGLAGES_RENDU, composition, serveUrl, codec: "h264", inputProps: parametres.proprietes, scale: TAILLES[taille].echelle, outputLocation: join(base, taille, `carte-${i}.mp4`) });
    }
  };
}

async function composition(base: string, taille: Taille, dureeSec: number): Promise<() => Promise<void>> {
  const { paquetCompositions, REGLAGES_RENDU, coeursDisponibles } = await charger("src/remotion.ts");
  const { instantsTexte } = await charger("src/composition/texte-instants.ts");
  const { argumentsExport, listeConcatTexte } = await charger("src/composition/ffmpeg.ts");
  const { renderFrames, selectComposition } = await import(pathToFileURL(join(racineRendu(), "node_modules/@remotion/renderer/dist/index.js")).href);
  const serveUrl = await paquetCompositions();
  const dossier = join(base, taille, "texte");
  return async () => {
    // Le texte, comme la composition finale : une image PNG par état différent.
    await rm(dossier, { recursive: true, force: true });
    await mkdir(dossier, { recursive: true });
    const texte = { ratio: "9:16", largeur: 1080, hauteur: 1920, fps: FPS, images: Math.round(dureeSec * FPS), incrustations: [], sousTitres: sousTitres(dureeSec) };
    const { instants, durees } = instantsTexte(texte);
    const inputProps = { ...texte, instants };
    const choisie = await selectComposition({ serveUrl, id: "CompositionTexte", inputProps });
    await renderFrames({ ...REGLAGES_RENDU, composition: choisie, serveUrl, inputProps, imageFormat: "png", outputDir: dossier, scale: TAILLES[taille].echelle, onStart: () => undefined, onFrameUpdate: () => undefined });
    const rendues = (await readdir(dossier)).filter((f) => f.endsWith(".png")).sort((a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")));
    if (rendues.length !== durees.length) throw new Error(`calques texte incomplets : ${rendues.length} sur ${durees.length}`);
    const noms: string[] = [];
    for (const [i, f] of rendues.entries()) {
      noms.push(`t-${String(i).padStart(6, "0")}.png`);
      await rename(join(dossier, f), join(dossier, noms[i]));
    }
    await writeFile(join(dossier, "liste.txt"), listeConcatTexte(noms, durees, FPS));

    // Les cartes posées sur la piste (moitié haute), puis le texte : intermédiaire rapide, puis export.
    const montage = join(base, taille, "montage.mov");
    const master = join(base, taille, "master.mov");
    const debuts = debutsCartes(dureeSec);
    const filtres = debuts.map((d, i) => `[${i + 1}:v]setpts=PTS+${d}/TB[c${i}]`);
    let dernier = "0:v";
    debuts.forEach((d, i) => {
      filtres.push(`[${dernier}][c${i}]overlay=0:0:eof_action=pass:enable='between(t,${d},${d + CARTE_SEC})'[v${i}]`);
      dernier = `v${i}`;
    });
    await ffmpeg([
      "-hide_banner", "-v", "error", "-y", "-i", montage, ...MODELES.flatMap((_, i) => ["-i", join(base, taille, `carte-${i}.mp4`)]),
      "-filter_complex", filtres.join(";"), "-map", `[${dernier}]`, "-map", "0:a:0",
      "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-pix_fmt", "yuv420p", "-c:a", "pcm_s24le", "-ar", "48000", "-ac", "2", master,
    ]);
    const exportP = { fps: FPS, mode: "crf", crf: TAILLES[taille].crf, debitKbps: 14_000, debitMaxKbps: 16_000, audioKbps: 256, audioHz: 48_000 };
    const a = argumentsExport(master, join(dossier, "liste.txt"), exportP, "passe", join(base, taille, "video.mp4"), coeursDisponibles());
    await ffmpeg(a.passe2, dossier);
  };
}

async function controle(base: string, taille: Taille, dureeSec: number): Promise<() => Promise<void>> {
  const video = join(base, taille, "video.mp4");
  if (taille === "normale") {
    const { mesurerExport } = await charger("src/operations/composition.ts");
    return async () => void (await mesurerExport(video, []));
  }
  // Aperçu : fichier lisible, durée juste, son présent ; rien d'autre.
  return async () => {
    const { stdout } = await lancer("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", video]);
    const sonde = JSON.parse(stdout) as { format: { duration: string }; streams: { codec_type: string }[] };
    if (Math.abs(Number(sonde.format.duration) - dureeSec) > 0.5) throw new Error("durée fausse");
    if (!sonde.streams.some((s) => s.codec_type === "audio")) throw new Error("son absent");
  };
}

/** Mémoire (Mo) du processus et de toute sa descendance (navigateur, FFmpeg), lue dans /proc. */
async function memoireArbreMo(racine: number): Promise<number> {
  const processus = new Map<number, { parent: number; ko: number }>();
  for (const nom of await readdir("/proc")) {
    if (!/^\d+$/.test(nom)) continue;
    const statut = await readFile(`/proc/${nom}/status`, "utf8").catch(() => "");
    processus.set(Number(nom), { parent: Number(/^PPid:\s+(\d+)/m.exec(statut)?.[1] ?? 0), ko: Number(/^VmRSS:\s+(\d+)/m.exec(statut)?.[1] ?? 0) });
  }
  const descend = (pid: number): boolean => pid === racine || (processus.has(pid) && descend(processus.get(pid)!.parent));
  return [...processus].reduce((s, [pid, p]) => s + (descend(pid) ? p.ko : 0), 0) / 1024;
}

/** Une étape dans un processus neuf : sa durée (dite par elle) et le pic de mémoire de son arbre (échantillonné). */
async function mesurerUne(dossier: string, prise: string, etape: Etape, taille: Taille, essai: number) {
  const enfant = spawn(process.execPath, [...process.execArgv, ICI, "une", "--dossier", dossier, "--prise", prise, "--etape", etape, "--taille", taille, "--racine", racineRendu()], { stdio: ["ignore", "pipe", "pipe"] });
  let sortie = "";
  let erreurs = "";
  enfant.stdout.on("data", (d) => (sortie += d));
  enfant.stderr.on("data", (d) => (erreurs = (erreurs + d).slice(-4000)));
  let pic = 0;
  const sonde = setInterval(() => void memoireArbreMo(enfant.pid!).then((m) => (pic = Math.max(pic, m)), () => undefined), 200);
  const code = await new Promise<number | null>((ok) => enfant.on("close", ok));
  clearInterval(sonde);
  const [, duree, propreKo] = /^MESURE ([\d.]+) (\d+)$/m.exec(sortie) ?? [];
  const mesure = { etape, taille, prise, essai, dureeSec: Number(duree ?? 0), picMo: Math.round(Math.max(pic, Number(propreKo ?? 0) / 1024)) };
  const lignes = erreurs.trim().split("\n");
  const message = lignes.find((l) => /(Error|erreur)\b.*:/i.test(l)) ?? lignes.at(-1);
  return code === 0 && duree ? mesure : { ...mesure, erreur: message?.slice(0, 300) || "aucun message" };
}

/** Le son de chaque prise : la vidéo d'essai du banc (ton et silences calés sur des mots), dont seul le son est repris. */
async function sons(dossier: string) {
  const { commandeFabriquer } = await import("../banc-facecam/fabriquer.mjs");
  const { PRISES } = await import("../banc-facecam/prises.mjs");
  const longue = PRISES.find((p) => p.id === "longue-cadence-variable")!;
  await mkdir(dossier, { recursive: true });
  for (const [nom, dureeSec] of Object.entries(DUREES)) {
    const prise = { ...longue, id: `son-${nom}`, dureeSec, cadence: 25, mots: longue.mots.filter((m) => m.fin <= dureeSec) };
    await ffmpeg(commandeFabriquer(prise as never, dossier));
    console.log(join(dossier, `son-${nom}.mp4`));
  }
}

async function principal() {
  const mode = process.argv[2];
  const dossier = option("--dossier");
  const prise = option("--prise") ?? "60s";
  if (!dossier || !["sons", "rendre", "une"].includes(mode) || !DUREES[prise]) {
    console.error("usage : composer.mts sons|rendre --dossier <d> [--prise 60s|180s] [--essais 3] [--racine <studio-rendu>]");
    process.exitCode = 2;
    return;
  }
  const base = join(dossier, prise);
  if (mode === "sons") return sons(dossier);
  if (mode === "une") {
    const etape = option("--etape") as Etape;
    const taille = option("--taille") as Taille;
    const travail = await { cartes, composition, controle }[etape](base, taille, await dureeDe(join(base, taille, "montage.mov")).catch(() => DUREES[prise]));
    const debut = performance.now();
    await travail();
    const duree = (performance.now() - debut) / 1000;
    // Second nombre : le pic propre au processus (Ko), pour les étapes trop courtes pour être échantillonnées.
    console.log(`MESURE ${duree.toFixed(3)} ${process.resourceUsage().maxRSS}`);
    // Le serveur local du paquet peut garder le processus ouvert : la mesure est dite, on sort.
    process.exit(0);
  }
  const seul = Number(option("--essai") ?? 0);
  for (let essai = seul || 1; essai <= (seul || Number(option("--essais") ?? 3)); essai++) {
    for (const etape of ETAPES.filter((e) => (option("--etapes") ?? ETAPES.join()).split(",").includes(e))) {
      for (const taille of (Object.keys(TAILLES) as Taille[]).filter((t) => (option("--tailles") ?? "normale,reduite").split(",").includes(t))) {
        const m = await mesurerUne(dossier, prise, etape, taille, essai);
        await appendFile(join(dossier, "mesures.jsonl"), JSON.stringify(m) + "\n");
        console.log(JSON.stringify(m));
      }
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === ICI) await principal();
