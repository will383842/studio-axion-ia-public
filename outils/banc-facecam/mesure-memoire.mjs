/**
 * TEMPORAIRE (branche de mesure, jamais réunie) : détail de la mémoire de la voie « directe », seconde par seconde,
 * lu dans le groupe de contrôle du conteneur. Même mire, même piste et même export que `essai-piste.mjs`.
 */
import { execFile, spawn } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { commandePiste, couleurs, ecartCouleurMax, etiquettes, planEssai } from "./essai-piste.mjs";
import { commandeFabriquer } from "./fabriquer.mjs";
import { PRISES } from "./prises.mjs";

const Mo = 1024 ** 2;
const ICI = fileURLToPath(import.meta.url);
const PAQUET = resolve(ICI, "..", "..", "..", "studio-rendu");
const executer = promisify(execFile);
const ffmpeg = (args) => executer("ffmpeg", args, { maxBuffer: 64 * Mo });
const option = (nom, defaut) => (process.argv.includes(nom) ? process.argv[process.argv.indexOf(nom) + 1] : defaut);
const charger = async (nom) => import(pathToFileURL(createRequire(join(PAQUET, "package.json")).resolve(nom)).href);
const local = (...c) => import(pathToFileURL(join(PAQUET, ...c)).href);

const construirePaquet = async () => (await charger("@remotion/bundler")).bundle({ entryPoint: join(PAQUET, "compositions", "index.ts") });

const EXPORT = ["-c:v", "libx264", "-preset", "slow", "-crf", "22", "-maxrate", "3400k", "-bufsize", "7000k", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-shortest", "-movflags", "+faststart"];

function lire(chemin) {
  try {
    return Object.fromEntries(readFileSync(chemin, "utf8").trim().split("\n").map((l) => l.split(" ")).map(([k, v]) => [k, Number(v)]));
  } catch {
    return null;
  }
}

async function dansLeConteneur() {
  const cache = Number(option("--cache")) * Mo;
  const pages = Number(option("--pages"));
  const duree = Number(option("--duree"));
  const espace = option("--couleur");
  const travail = await mkdtemp(join(tmpdir(), "mesure-"));
  const resultat = { reussi: false };
  try {
    const medias = join(travail, "medias");
    await mkdir(medias);
    await ffmpeg(commandeFabriquer(PRISES.find((p) => p.id === "verticale"), travail));
    const piste = join(medias, "piste.mov");
    const commande = commandePiste(join(travail, "verticale.mp4"), piste);
    commande.splice(commande.indexOf("-i"), 0, "-stream_loop", "-1");
    commande.splice(commande.length - 1, 0, "-t", String(duree));
    await ffmpeg(commande);
    const avant = await couleurs(piste);
    console.log("PHASE paquet");
    const depart = Date.now();
    const serveUrl = option("--paquet") === "separe"
      ? (await executer(join(PAQUET, "node_modules", ".bin", "tsx"), [ICI, "--paquet-seul"], { maxBuffer: 64 * Mo })).stdout.trim().split("\n").at(-1)
      : await construirePaquet();
    resultat.paquetSec = Math.round((Date.now() - depart) / 1000);
    console.log("PHASE rendu");
    const { selectComposition, renderMedia } = await charger("@remotion/renderer");
    const v4 = await local("src", "operations", "facecam-v4.ts");
    const { servirDossier } = await local("src", "composition", "serveur-fichiers.ts");
    const { REGLAGES_RENDU } = await local("src", "remotion.ts");
    await v4.preparerMediasV4(medias, PAQUET);
    const serveur = await servirDossier(medias);
    const rendu = join(travail, "rendu.mp4");
    try {
      const plan = planEssai("piste.mov");
      const inputProps = { ...plan, duree, prise: { ...plan.prise, finSec: duree }, fin: { ...plan.fin, debut: duree }, mediasBase: serveur.base };
      const communs = { chromiumOptions: REGLAGES_RENDU.chromiumOptions, serveUrl, inputProps, timeoutInMilliseconds: 300_000, offthreadVideoCacheSizeInBytes: cache };
      const composition = await selectComposition({ ...communs, id: v4.ID_COMPOSITION_FACECAM_V4 });
      resultat.images = composition.durationInFrames;
      await renderMedia({ ...communs, composition, concurrency: pages, mediaCacheSizeInBytes: cache, outputLocation: rendu, codec: "h264", crf: 18, pixelFormat: "yuv420p", audioCodec: "aac", audioBitrate: "160k", ...(espace === "bt709" ? { colorSpace: "bt709" } : {}) });
    } finally {
      await serveur.fermer();
    }
    resultat.etiquettesRendu = await etiquettes(rendu);
    console.log("PHASE export");
    const finale = join(travail, "finale.mp4");
    await ffmpeg(["-v", "error", "-nostdin", "-y", "-i", rendu, ...EXPORT, finale]);
    resultat.tempsSec = Math.round((Date.now() - depart) / 100) / 10;
    console.log("PHASE fin");
    resultat.tailleMo = Math.round(((await stat(finale)).size / Mo) * 100) / 100;
    resultat.ecart = ecartCouleurMax(avant, await couleurs(finale));
    resultat.etiquettes = await etiquettes(finale);
    resultat.reussi = true;
  } catch (e) {
    resultat.erreur = String(e?.message ?? e).slice(0, 300);
  } finally {
    const evenements = lire("/sys/fs/cgroup/memory.events");
    resultat.oom = evenements?.oom;
    resultat.oomKill = evenements?.oom_kill;
    resultat.max = evenements?.max;
    try {
      resultat.picCgroup = Math.round(Number(readFileSync("/sys/fs/cgroup/memory.peak", "utf8")) / Mo);
    } catch {}
    await rm(travail, { recursive: true, force: true });
  }
  console.log("RESULTAT " + JSON.stringify(resultat));
}

async function passage(image, reglage, numero) {
  const nom = `mesure-${process.pid}-${numero}`;
  const enfant = spawn("docker", ["run", "--rm", "--name", nom, "--cpus", "2", "--memory", "3g", "--memory-swap", "3g", "--shm-size", "1g", "--network", "none",
    "-v", `${resolve(ICI, "..")}:/app/outils/banc-facecam:ro`, image, "node_modules/.bin/tsx", "/app/outils/banc-facecam/mesure-memoire.mjs", "--interne", ...reglage], { stdio: ["ignore", "pipe", "pipe"] });
  let sortie = "";
  let erreurs = "";
  let code = null;
  enfant.stdout.on("data", (d) => (sortie += d));
  enfant.stderr.on("data", (d) => (erreurs = (erreurs + d).slice(-400)));
  const fin = new Promise((ok) => enfant.on("close", (c) => ok((code = c ?? -1))));
  const delai = setTimeout(() => execFile("docker", ["kill", nom], () => {}), 30 * 60 * 1000);
  let groupe = null;
  const pics = {};
  const evenements = { oom: 0, oom_kill: 0, max: 0 };
  let releves = 0;
  const monter = (phase, cle, octets) => {
    pics[phase] ??= {};
    pics[phase][cle] = Math.max(pics[phase][cle] ?? 0, Math.round(octets / Mo));
  };
  while (code === null) {
    const pause = new Promise((ok) => setTimeout(ok, 1000));
    if (!groupe) {
      const id = await executer("docker", ["inspect", "-f", "{{.Id}}", nom]).then((r) => r.stdout.trim()).catch(() => null);
      if (id) groupe = `/sys/fs/cgroup/system.slice/docker-${id}.scope`;
    }
    const phase = [...sortie.matchAll(/^PHASE (\w+)/gm)].at(-1)?.[1];
    if (groupe && phase && phase !== "fin") {
      const s = lire(`${groupe}/memory.stat`);
      const e = lire(`${groupe}/memory.events`);
      let courant = NaN;
      try {
        courant = Number(readFileSync(`${groupe}/memory.current`, "utf8"));
      } catch {}
      if (e) for (const k of Object.keys(evenements)) evenements[k] = Math.max(evenements[k], e[k] ?? 0);
      if (s && Number.isFinite(courant)) {
        releves++;
        for (const p of [phase, "tout"]) {
          for (const k of ["anon", "file", "shmem", "kernel"]) monter(p, k, s[k]);
          monter(p, "dur", s.anon + s.shmem + s.kernel);
          monter(p, "total", courant - s.inactive_file);
        }
      }
    }
    await Promise.race([pause, fin]);
  }
  clearTimeout(delai);
  const ligne = sortie.split("\n").find((l) => l.startsWith("RESULTAT "));
  const r = ligne ? JSON.parse(ligne.slice(9)) : { reussi: false, erreur: `arrêt sans résultat, code ${code} ${erreurs}` };
  return { passage: numero, ...r, oom: Math.max(r.oom ?? 0, evenements.oom), oomKill: Math.max(r.oomKill ?? 0, evenements.oom_kill), max: Math.max(r.max ?? 0, evenements.max), releves, pics };
}

if (process.argv.includes("--paquet-seul")) {
  console.log(await construirePaquet());
  process.exit(0);
} else if (process.argv.includes("--interne")) {
  await dansLeConteneur();
} else {
  const reglage = ["--cache", option("--cache", "400"), "--pages", option("--pages", "1"), "--duree", option("--duree", "10"), "--paquet", option("--paquet", "meme"), "--couleur", option("--couleur", "defaut")];
  for (let i = 1; i <= Number(option("--passages", "5")); i++) {
    const m = await passage(option("--image"), reglage, i);
    if (!m.releves) console.error(`passage ${i} : aucun relevé (${m.erreur ?? ""})`);
    appendFileSync(option("--sortie"), JSON.stringify(m) + "\n");
    console.log(JSON.stringify(m));
  }
}
