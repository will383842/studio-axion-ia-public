/**
 * Banc d'essai face caméra : mesure une vidéo montée et rend du JSON. Des mesures seulement, aucun avis sur l'image.
 *
 *   node outils/banc-facecam/mesurer.mjs --entree <f> --sortie <f> [--travail <dossier>] [--commande <f.json>]
 *
 * `entree` = la prise ; `sortie` = la vidéo montée. Toutes les mesures portent sur la sortie, sauf le coefficient de
 * place (octets du dossier de travail ÷ octets de la prise). La commande de montage est un JSON qui porte
 * `gardes` : les morceaux gardés `{ debutSec, finSec }`, en temps de la prise.
 * Non couverts : la passe image et le détourage (ils demandent cv2 et mediapipe).
 */
import { execFile } from "node:child_process";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

/**
 * @typedef {{ largeur: number, hauteur: number, cadence: number, dureeSec: number, coupes: number | null, niveauLufs: number, decalageDebutMs: number | null, decalageFinMs: number | null, octets: number, coefficientPlace: number | null }} Mesures
 */

/** Un trou plus long entre deux morceaux gardés est un passage retiré (s). */
const TROU_MIN_SEC = 0.04;
const FREQUENCE_CLAQUEMENTS = 8000;

/** Nombre de passages retirés : avant le premier morceau gardé, entre deux, après le dernier. */
export function compterCoupes(gardes, dureeSec) {
  let fin = 0;
  let n = 0;
  for (const g of [...gardes].sort((a, b) => a.debutSec - b.debutSec)) {
    if (g.debutSec - fin > TROU_MIN_SEC + 1e-6) n++;
    fin = Math.max(fin, g.finSec);
  }
  return dureeSec - fin > TROU_MIN_SEC + 1e-6 ? n + 1 : n;
}

/** Instant (s) de la première image de chaque groupe d'images blanches ; `lumas` = luminance moyenne par image. */
export function debutsBlancs(lumas, cadence) {
  const debuts = [];
  for (let i = 0; i < lumas.length; i++) if (lumas[i] > 200 && !(lumas[i - 1] > 200)) debuts.push(i / cadence);
  return debuts;
}

/** Instant (s) de chaque claquement : premier échantillon fort, une rafale par seconde au plus. */
export function debutsClaquements(son, frequence) {
  let pic = 0;
  for (const x of son) pic = Math.max(pic, Math.abs(x));
  const debuts = [];
  if (pic < 0.05) return debuts;
  let dernier = -Infinity;
  for (let i = 0; i < son.length; i++) {
    if (Math.abs(son[i]) <= pic / 2) continue;
    if (i - dernier > frequence) debuts.push(i / frequence);
    dernier = i;
  }
  return debuts;
}

/** Écart son − image (ms, positif : son en retard) au premier et au dernier claquement. */
export function decalagesMs(blancs, claquements) {
  if (blancs.length !== 2 || claquements.length < 2) return { decalageDebutMs: null, decalageFinMs: null };
  return {
    decalageDebutMs: Math.round((claquements[0] - blancs[0]) * 1000),
    decalageFinMs: Math.round((claquements.at(-1) - blancs[1]) * 1000),
  };
}

/** Niveau intégré (LUFS) lu dans le résumé du filtre `ebur128`. */
export function lireNiveauLufs(texte) {
  const i = texte.lastIndexOf("Summary:");
  const m = i < 0 ? null : /I:\s+(-?[\d.]+) LUFS/.exec(texte.slice(i));
  if (!m) throw new Error("niveau sonore illisible");
  return Number(m[1]);
}

export async function octetsDossier(dossier) {
  let total = 0;
  for (const e of await readdir(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, e.name);
    total += e.isDirectory() ? await octetsDossier(chemin) : (await stat(chemin)).size;
  }
  return total;
}

const lancer = (programme, args) => promisify(execFile)(programme, args, { encoding: "buffer", maxBuffer: 256 * 1024 * 1024 });

async function sonder(fichier) {
  const { stdout } = await lancer("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", fichier]);
  const info = JSON.parse(stdout.toString());
  const video = info.streams.find((s) => s.codec_type === "video");
  if (!video) throw new Error(`pas d'image : ${fichier}`);
  const rotation = Number(video.side_data_list?.find((d) => "rotation" in d)?.rotation ?? 0);
  const couchee = Math.abs(rotation) % 180 === 90;
  const [num, den] = video.avg_frame_rate.split("/").map(Number);
  return {
    largeur: couchee ? video.height : video.width,
    hauteur: couchee ? video.width : video.height,
    cadence: Math.round((num / den) * 1000) / 1000,
    dureeSec: Number(video.duration ?? info.format.duration),
  };
}

/**
 * @param {string} entree la prise
 * @param {string} sortie la vidéo montée
 * @param {{ dossierTravail?: string, commande?: string }} [options] chemins
 * @returns {Promise<Mesures>}
 */
export async function mesurer(entree, sortie, options = {}) {
  const s = await sonder(sortie);
  const images = (await lancer("ffmpeg", ["-v", "error", "-nostdin", "-i", sortie, "-an", "-vf", `fps=${s.cadence}:start_time=0,scale=8:8,format=gray`, "-f", "rawvideo", "-"])).stdout;
  const lumas = [];
  for (let i = 0; i + 64 <= images.length; i += 64) lumas.push(images.subarray(i, i + 64).reduce((a, b) => a + b, 0) / 64);
  const brut = (await lancer("ffmpeg", ["-v", "error", "-nostdin", "-i", sortie, "-vn", "-ac", "1", "-af", `aresample=${FREQUENCE_CLAQUEMENTS}:async=1:first_pts=0,highpass=f=2000,highpass=f=2000`, "-f", "f32le", "-"])).stdout;
  const son = new Float32Array(new Uint8Array(brut).buffer);
  const niveau = (await lancer("ffmpeg", ["-hide_banner", "-nostats", "-nostdin", "-i", sortie, "-vn", "-af", "ebur128", "-f", "null", "-"])).stderr.toString();
  const octetsEntree = (await stat(entree)).size;

  let coupes = null;
  if (options.commande) {
    const { gardes } = JSON.parse(await readFile(options.commande, "utf8"));
    coupes = compterCoupes(gardes, (await sonder(entree)).dureeSec);
  }

  return {
    ...s,
    coupes,
    niveauLufs: lireNiveauLufs(niveau),
    ...decalagesMs(debutsBlancs(lumas, s.cadence), debutsClaquements(son, FREQUENCE_CLAQUEMENTS)),
    octets: (await stat(sortie)).size,
    coefficientPlace: options.dossierTravail ? (await octetsDossier(options.dossierTravail)) / octetsEntree : null,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const option = (nom) => (process.argv.includes(nom) ? process.argv[process.argv.indexOf(nom) + 1] : undefined);
  const entree = option("--entree");
  const sortie = option("--sortie");
  if (!entree || !sortie) {
    console.error("usage : node outils/banc-facecam/mesurer.mjs --entree <f> --sortie <f> [--travail <dossier>] [--commande <f.json>]");
    process.exitCode = 2;
  } else {
    console.log(JSON.stringify(await mesurer(entree, sortie, { dossierTravail: option("--travail"), commande: option("--commande") }), null, 2));
  }
}
