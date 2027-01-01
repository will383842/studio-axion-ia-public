/**
 * Essai : une piste montée comme celle de la face caméra classique (recadrée, 10 bits, son propre) peut-elle nourrir la
 * composition animée v4 ? Mesure chaque voie dans un conteneur limité à 2 cœurs et 3 Go, à 1 puis 2 pages.
 *
 *   docker build -f deploiement/studio-rendu/Dockerfile -t studio-rendu:essai .
 *   node outils/banc-facecam/essai-piste.mjs --image studio-rendu:essai
 *
 * Jamais sur une machine de production : un conteneur NEUF est lancé par mesure, sans réseau, un seul à la fois.
 * La piste est fabriquée dans le conteneur depuis la mire du banc (`fabriquer.mjs`) plus six pastilles de couleur.
 * Le rendu appelle la composition directement (l'opération `facecam-v4` refuse toute autre prise que la sienne).
 * Non reproduits : la normalisation du son de l'opération et, dans la voie transparente, la descente de la prise sous
 * une plaquette. La mémoire relevée est celle du conteneur entier, paquet des compositions compris, à partir du moment
 * où la piste est prête ; un relevé `docker stats` dure une à deux secondes, un pic plus bref peut lui échapper.
 */
import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { cpus, tmpdir, totalmem, type, arch } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { commandeFabriquer } from "./fabriquer.mjs";
import { PRISES } from "./prises.mjs";

/** @typedef {"directe" | "copie-h264" | "animation-transparente"} Voie */
/** @typedef {{ voie: Voie, pages: 1 | 2, tempsSec?: number, memoireMaxMo?: number, tailleMo?: number, ecartCouleurMax?: number | null, reussi?: boolean, erreur?: string, memoireInsuffisante?: boolean, etiquettes?: { avant?: string, apres?: string } }} Mesure */

/** Ordre de préférence : la première voie qui réussit gagne. */
export const VOIES = /** @type {const} */ (["directe", "copie-h264", "animation-transparente"]);
const MEMOIRE_LIMITE_MO = 2560;
const ECART_LIMITE = 3;

const MARQUE_DEBUT = "DEBUT-MESURE";
const MARQUE_RESULTAT = "RESULTAT ";
const DELAI_MESURE_MS = 30 * 60 * 1000;
const LARGEUR = 1080;
const HAUTEUR = 1920;
/** Instant lu (s) : avant la plaquette du plan d'essai, la prise est à sa place. */
const INSTANT_LU = 1;
const PASTILLES = ["0xc81e1e", "0x1ea03c", "0x1e46c8", "0xebebeb", "0x808080", "0xd9a07e"].map((couleur, i) => ({ couleur, x: 90 + i * 160, y: 1450, cote: 120 }));
const ETIQUETTES_BT709 = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";

const estNombre = (x) => typeof x === "number" && Number.isFinite(x);
const tient = (m) => m.reussi === true && [m.tempsSec, m.memoireMaxMo, m.tailleMo, m.ecartCouleurMax].every(estNombre) && m.memoireMaxMo < MEMOIRE_LIMITE_MO && m.ecartCouleurMax <= ECART_LIMITE;

/**
 * @param {Mesure[]} mesures
 * @returns {{ voie: Voie | "arret" | "non concluant", raison: string }}
 */
export function choisirVoie(mesures) {
  const bornes = `mémoire sous ${MEMOIRE_LIMITE_MO} Mo et écart de couleur de ${ECART_LIMITE} au plus`;
  for (const voie of VOIES) {
    const m = mesures.find((x) => x.voie === voie && tient(x));
    if (m) return { voie, raison: `voie « ${voie} » réussie à ${m.pages} page(s) : ${bornes}.` };
  }
  // Une panne sans fichier final et sans manque de mémoire ne dit rien de la voie : on ne conclut pas à l'arrêt.
  const enPanne = (voie) => {
    const essais = mesures.filter((x) => x.voie === voie);
    return essais.length > 0 && essais.every((m) => m.reussi !== true && !estNombre(m.tailleMo) && !m.memoireInsuffisante);
  };
  if (enPanne("directe") && enPanne("copie-h264")) {
    return { voie: "non concluant", raison: "les voies « directe » et « copie-h264 » ont échoué sans fichier final ni manque de mémoire : voir les erreurs du tableau, puis relancer la mesure." };
  }
  return { voie: "arret", raison: `aucune voie mesurée (${VOIES.join(", ")}) ne tient : ${bornes}. La version classique reste le produit.` };
}

/** @param {Mesure[]} mesures */
export function tableauMarkdown(mesures) {
  const v = (x) => (estNombre(x) ? String(x) : "—");
  const texte = (x) => (x ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 200);
  return [
    "| Voie | Pages | Temps (s) | Mémoire max (Mo) | Taille (Mo) | Écart couleur (/255) | Réussi | Erreur |",
    "|---|---|---|---|---|---|---|---|",
    ...mesures.map((m) => `| ${m.voie} | ${m.pages} | ${v(m.tempsSec)} | ${v(m.memoireMaxMo)} | ${v(m.tailleMo)} | ${v(m.ecartCouleurMax)} | ${m.reussi ? "oui" : "non"} | ${texte(m.erreur)} |`),
  ].join("\n");
}

/**
 * Pic de mémoire (Mo de 1 024²) des relevés `docker stats` (« 1.5GiB / 3GiB ») ; aucun relevé lisible : `undefined`.
 * @param {string[]} releves
 */
export function memoireMaxEnMo(releves) {
  const unites = { B: 1 / 1024 ** 2, KiB: 1 / 1024, MiB: 1, GiB: 1024 };
  let max = 0;
  for (const r of releves) {
    const m = /^\s*([\d.]+)\s*(B|KiB|MiB|GiB)\s*\//.exec(r);
    if (m) max = Math.max(max, Number(m[1]) * unites[m[2]]);
  }
  return max > 0 ? Math.round(max) : undefined;
}

/**
 * Écart absolu le plus grand (sur 255) entre les mêmes pastilles avant et après, sur les trois canaux.
 * @param {number[][]} avant
 * @param {number[][]} apres
 */
export function ecartCouleurMax(avant, apres) {
  if (!avant.length || avant.length !== apres.length) return undefined;
  return Math.max(...avant.flatMap((p, i) => p.map((c, k) => Math.abs(c - apres[i][k]))));
}

/** Plan d'essai : une plaquette, aucun son, aucun sous-titre. */
export function planEssai(src) {
  return {
    version: "plan-facecam-animee/1",
    charte: "essai",
    duree: 10,
    fps: 30,
    largeur: LARGEUR,
    hauteur: HAUTEUR,
    prise: { src, finSec: 10 },
    groupes: [],
    zooms: [],
    cartes: [],
    fenetres: [],
    calques: [],
    elementsV4: [{ id: "EtiquetteTete", debut: 4, fin: 6, mots: ["ESSAI", "PISTE"] }],
    fin: { debut: 10, marque: "essai", adresse: "essai", motCle: "essai", tuiles: [] },
    sons: [],
  };
}

/**
 * La piste, avec les caractéristiques de `montage.mov` (étape « cadrage » de l'aligneur) : H.264 10 bits CRF 8, 25 i/s,
 * BT.709 plage réduite, son PCM 24 bits.
 */
export function commandePiste(mire, sortie) {
  const pastilles = PASTILLES.map((p) => `drawbox=x=${p.x}:y=${p.y}:w=${p.cote}:h=${p.cote}:color=${p.couleur}:t=fill`).join(",");
  return [
    "-v", "error", "-nostdin", "-y", "-i", mire,
    "-vf", `${pastilles},scale=${LARGEUR}:${HAUTEUR}:flags=lanczos,setsar=1,format=yuv420p10le,${ETIQUETTES_BT709}`,
    "-c:v", "libx264", "-preset", "fast", "-crf", "8", "-profile:v", "high10", "-g", "25", "-r", "25",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
    "-c:a", "pcm_s24le", sortie,
  ];
}

/** Arguments de `docker run` d'une mesure. PUR. */
export function argumentsConteneur({ image, nom, dossierOutils, voie, pages }) {
  return [
    "run", "--rm", "--name", nom, "--cpus", "2", "--memory", "3g", "--memory-swap", "3g", "--shm-size", "1g", "--network", "none",
    "-v", `${dossierOutils}:/app/outils/banc-facecam:ro`,
    image, "node_modules/.bin/tsx", "/app/outils/banc-facecam/essai-piste.mjs", "--interne", "--voie", voie, "--pages", String(pages),
  ];
}

/* ---------------- Dans le conteneur ---------------- */

const lancer = (programme, args) => promisify(execFile)(programme, args, { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
const ffmpeg = async (args) => (await lancer("ffmpeg", args)).stdout;

/** Une image entière à l'instant lu, en octets bruts. */
const image = (fichier, filtre, format) => ffmpeg(["-v", "error", "-nostdin", "-ss", String(INSTANT_LU), "-i", fichier, "-frames:v", "1", "-vf", filtre, "-f", "rawvideo", "-pix_fmt", format, "-"]);

/** Moyenne du centre de chaque pastille, canal par canal. */
function centres(octets, canaux) {
  return PASTILLES.map((p) => {
    const somme = new Array(canaux).fill(0);
    const bord = p.cote / 4;
    for (let y = p.y + bord; y < p.y + p.cote - bord; y++) {
      for (let x = p.x + bord; x < p.x + p.cote - bord; x++) for (let k = 0; k < canaux; k++) somme[k] += octets[(y * LARGEUR + x) * canaux + k];
    }
    return somme.map((s) => Math.round(s / (p.cote / 2) ** 2));
  });
}

/** Matrice de relecture selon le `color_space` lu dans le fichier : BT.601 s'il le déclare, sinon BT.709. */
export const matriceEntree = (colorSpace) => (colorSpace === "bt470bg" || colorSpace === "smpte170m" ? "bt601" : "bt709");

const CLES_ETIQUETTES = ["pix_fmt", "color_range", "color_space", "color_transfer", "color_primaries"];

/** Les seules étiquettes demandées : ffprobe peut en joindre d'autres (`side_data_list`). PUR. */
export const texteEtiquettes = (flux) => CLES_ETIQUETTES.filter((cle) => flux[cle] !== undefined).map((cle) => `${cle}=${flux[cle]}`).join(" ");

async function lireFlux(fichier) {
  const { stdout } = await lancer("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", `stream=${CLES_ETIQUETTES.join(",")}`, "-of", "json", fichier]);
  return JSON.parse(stdout.toString()).streams[0];
}

export const couleurs = async (fichier) => {
  const matrice = matriceEntree((await lireFlux(fichier)).color_space);
  return centres(await image(fichier, `scale=in_color_matrix=${matrice}:in_range=tv:flags=accurate_rnd+full_chroma_int`, "rgb24"), 3);
};

export const etiquettes = async (fichier) => texteEtiquettes(await lireFlux(fichier));

/** Rend la composition v4 sur `source` (fichier du dossier des médias) avec les réglages propres à la voie. */
async function rendre(travail, source, pages, reglages, sortie) {
  const paquet = resolve(import.meta.dirname, "..", "..", "studio-rendu");
  const exiger = createRequire(join(paquet, "package.json"));
  const importer = (chemin) => import(pathToFileURL(chemin).href);
  const { bundle } = await importer(exiger.resolve("@remotion/bundler"));
  const { selectComposition, renderMedia } = await importer(exiger.resolve("@remotion/renderer"));
  const v4 = await importer(join(paquet, "src", "operations", "facecam-v4.ts"));
  const { servirDossier } = await importer(join(paquet, "src", "composition", "serveur-fichiers.ts"));
  const { REGLAGES_RENDU, CACHE_VIDEO_RENDU_OCTETS } = await importer(join(paquet, "src", "remotion.ts"));

  const medias = join(travail, "medias");
  await v4.preparerMediasV4(medias, paquet);
  const serveUrl = await bundle({ entryPoint: join(paquet, "compositions", "index.ts") });
  const serveur = await servirDossier(medias);
  try {
    const inputProps = { ...planEssai(source), mediasBase: serveur.base };
    const communs = { chromiumOptions: REGLAGES_RENDU.chromiumOptions, serveUrl, inputProps, timeoutInMilliseconds: 300_000, offthreadVideoCacheSizeInBytes: CACHE_VIDEO_RENDU_OCTETS };
    const composition = await selectComposition({ ...communs, id: v4.ID_COMPOSITION_FACECAM_V4 });
    await renderMedia({ ...communs, composition, concurrency: pages, mediaCacheSizeInBytes: CACHE_VIDEO_RENDU_OCTETS, outputLocation: sortie, ...reglages });
  } finally {
    await serveur.fermer();
  }
}

/** Export comme l'opération (CRF 22, débit plafonné), sans la normalisation du son. */
const ARGUMENTS_EXPORT = ["-c:v", "libx264", "-preset", "slow", "-crf", "22", "-maxrate", "3400k", "-bufsize", "7000k", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-shortest", "-movflags", "+faststart"];
const REGLAGES_H264 = { codec: "h264", crf: 18, pixelFormat: "yuv420p", audioCodec: "aac", audioBitrate: "160k" };
const REGLAGES_TRANSPARENTS = { imageFormat: "png", codec: "prores", proResProfile: "4444", pixelFormat: "yuva444p10le" };

/** Mène une voie de la piste au fichier final et le rend. */
async function parcourir(voie, pages, travail, piste) {
  const finale = join(travail, "finale.mp4");
  const copie = join(travail, "medias", "prise-montee.mp4");
  if (voie !== "directe") {
    await ffmpeg(["-v", "error", "-nostdin", "-y", "-i", piste, "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-pix_fmt", "yuv420p", "-g", "25", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", copie]);
  }
  if (voie === "animation-transparente") {
    const animation = join(travail, "animation.mov");
    await rendre(travail, "prise-montee.mp4", pages, REGLAGES_TRANSPARENTS, animation);
    // Là où les pastilles de la piste doivent se voir, l'animation seule doit être vide.
    const alpha = centres(await image(animation, "format=rgba,alphaextract", "gray"), 1);
    if (alpha.some(([a]) => a > 5)) throw new Error("fond opaque : la composition peint son fond et la prise ; transparence impossible sans modifier studio-rendu/");
    await ffmpeg(["-v", "error", "-nostdin", "-y", "-i", piste, "-i", animation, "-filter_complex", `[0:v]fps=30[p];[p][1:v]overlay=format=yuv444p10,format=yuv420p,${ETIQUETTES_BT709}[v]`, "-map", "[v]", "-map", "0:a", ...ARGUMENTS_EXPORT, finale]);
  } else {
    const rendu = join(travail, "rendu.mp4");
    await rendre(travail, voie === "directe" ? "piste.mov" : "prise-montee.mp4", pages, REGLAGES_H264, rendu);
    await ffmpeg(["-v", "error", "-nostdin", "-y", "-i", rendu, ...ARGUMENTS_EXPORT, finale]);
  }
  return finale;
}

async function mesurerDansLeConteneur(voie, pages) {
  const travail = await mkdtemp(join(tmpdir(), "essai-piste-"));
  const resultat = { voie, pages, reussi: false };
  try {
    await mkdir(join(travail, "medias"));
    const mire = join(travail, "verticale.mp4");
    await ffmpeg(commandeFabriquer(PRISES.find((p) => p.id === "verticale"), travail));
    const piste = join(travail, "medias", "piste.mov");
    await ffmpeg(commandePiste(mire, piste));
    const avant = await couleurs(piste);
    resultat.etiquettes = { avant: await etiquettes(piste) };
    console.log(MARQUE_DEBUT);
    const depart = Date.now();
    const finale = await parcourir(voie, pages, travail, piste);
    resultat.tempsSec = Math.round((Date.now() - depart) / 100) / 10;
    resultat.tailleMo = Math.round(((await stat(finale)).size / 1024 ** 2) * 100) / 100;
    resultat.ecartCouleurMax = ecartCouleurMax(avant, await couleurs(finale));
    resultat.etiquettes.apres = await etiquettes(finale);
    resultat.reussi = true;
  } catch (e) {
    const message = String(e?.message ?? e);
    resultat.memoireInsuffisante = e?.signal === "SIGKILL" || e?.code === 137 || /SIGKILL|(code|status) 137\b/.test(message);
    resultat.erreur = message.slice(0, 500);
  } finally {
    await rm(travail, { recursive: true, force: true });
  }
  console.log(MARQUE_RESULTAT + JSON.stringify(resultat));
}

/* ---------------- Sur la machine d'essai ---------------- */

/** @returns {Promise<Mesure>} */
async function mesurerVoie(imageDocker, voie, pages) {
  const nom = `essai-piste-${process.pid}-${voie}-${pages}`;
  const enfant = spawn("docker", argumentsConteneur({ image: imageDocker, nom, dossierOutils: import.meta.dirname, voie, pages }), { stdio: ["ignore", "pipe", "pipe"] });
  let sortie = "";
  let erreurs = "";
  let fini = false;
  enfant.stdout.on("data", (d) => (sortie += d));
  enfant.stderr.on("data", (d) => (erreurs = (erreurs + d).slice(-500)));
  const code = new Promise((ok, echec) => enfant.on("error", echec).on("close", (c) => ((fini = true), ok(c))));
  const delai = setTimeout(() => execFile("docker", ["kill", nom], () => {}), DELAI_MESURE_MS);
  const releves = [];
  while (!fini) {
    const pause = new Promise((ok) => setTimeout(ok, 1000));
    if (sortie.includes(MARQUE_DEBUT)) {
      const releve = await promisify(execFile)("docker", ["stats", "--no-stream", "--format", "{{.MemUsage}}", nom]).catch(() => null);
      if (releve) releves.push(releve.stdout);
    }
    await pause;
  }
  const c = await code;
  clearTimeout(delai);
  // 125 : Docker n'a pas pu lancer le conteneur. Ce n'est pas une mesure de la voie.
  if (c === 125) throw new Error(`docker run a échoué : ${erreurs}`);
  const ligne = sortie.split("\n").find((l) => l.startsWith(MARQUE_RESULTAT));
  const lu = ligne ? JSON.parse(ligne.slice(MARQUE_RESULTAT.length)) : { voie, pages, reussi: false, erreur: `conteneur arrêté sans résultat (code ${c}, 137 = tué, souvent faute de mémoire) ${erreurs}` };
  // Sans le repère, la piste n'a jamais été prête : la voie n'a pas été essayée.
  if (!sortie.includes(MARQUE_DEBUT)) throw new Error(`mesure non faite : ${voie}, ${pages} page(s), arrêt avant le début de la mesure. ${lu.erreur ?? ""}`);
  const resultat = c === 137 ? { ...lu, memoireInsuffisante: true } : lu;
  const memoireMaxMo = memoireMaxEnMo(releves);
  return memoireMaxMo === undefined ? resultat : { ...resultat, memoireMaxMo };
}

async function principal(imageDocker) {
  // Sans Docker ni image, rien n'est mesuré : on s'arrête, sans conclure « arret ».
  await promisify(execFile)("docker", ["image", "inspect", imageDocker]).catch((e) => {
    throw new Error(`mesure non faite : Docker ou l'image « ${imageDocker} » introuvable. ${e.stderr ?? e.message}`);
  });
  const mesures = [];
  for (const voie of VOIES) {
    for (const pages of [1, 2]) {
      console.error(`mesure : ${voie}, ${pages} page(s)…`);
      mesures.push(await mesurerVoie(imageDocker, voie, pages));
    }
  }
  const choix = choisirVoie(mesures);
  console.log(`Machine : ${type()} ${arch()}, ${cpus()[0]?.model ?? "processeur inconnu"}, ${cpus().length} cœurs, ${Math.round(totalmem() / 1024 ** 3)} Go ; conteneur : 2 cœurs, 3 Go. Date : ${new Date().toISOString().slice(0, 10)}.\n`);
  console.log(tableauMarkdown(mesures));
  console.log(`\nÉtiquettes de couleur :\n${mesures.map((m) => `- ${m.voie}, ${m.pages} page(s) : avant ${m.etiquettes?.avant ?? "—"} ; après ${m.etiquettes?.apres ?? "—"}`).join("\n")}`);
  console.log(`\nVoie retenue : ${choix.voie}. ${choix.raison}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const option = (nom) => (process.argv.includes(nom) ? process.argv[process.argv.indexOf(nom) + 1] : undefined);
  if (process.argv.includes("--interne")) {
    await mesurerDansLeConteneur(option("--voie"), Number(option("--pages")));
  } else if (!option("--image")) {
    console.error("usage : node outils/banc-facecam/essai-piste.mjs --image <image de studio-rendu construite pour l'essai>");
    process.exitCode = 2;
  } else {
    await principal(option("--image")).catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
  }
}
