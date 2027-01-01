/**
 * RELEVÉ DE LA FACE CAMÉRA : mesure les vidéos d'un dossier et compare au relevé de référence. Un écart voulu est
 * accepté par écrit (`acceptes`, avec une raison). Le contrôle arrête une fusion, jamais une vidéo.
 *
 * CE QU'IL NE VOIT PAS : le banc est un rendu d'essai. Ni la passe image (retouche, peau, lumière), ni le détourage,
 * ni les sous-titres dessinés n'y sont. La couleur de peau surveille la conversion des couleurs, pas la retouche ;
 * les sous-titres sont vérifiés par leurs positions calculées.
 *
 * Toujours par `tsx` (un module importé charge du TypeScript) :
 *   pnpm exec tsx outils/references-facecam/relever.mjs --dossier <d> [--positions <f>] [--reference <f>]
 *     [--ancien <f>] [--ecrire <f> --raison "…"]
 *   --dossier    contient prises/<id>.mp4, <id>-montee.mp4, <id>-commande.json
 *   --positions  positions.json écrit par tests/references-facecam/positions.test.ts
 *   --reference  relevé de comparaison (défaut : releve.json à côté de ce fichier)
 *   --ancien     relevé de la base : refuse toute valeur de la référence changée sans acceptation
 *   --ecrire     réécrit le relevé ; dans le dépôt, une valeur changée exige --raison
 * Sortie 0 : identique. 1 : écart, mesure impossible ou relevé absent. 2 : ligne de commande fautive.
 *
 * Banc du dépôt (sur GitHub seulement : le relevé versionné dépend de la version de ffmpeg) :
 *   BANC_SORTIE=/tmp/banc pnpm exec vitest run tests/banc-facecam/chaine.test.ts
 *   REFERENCES_SORTIE=/tmp/banc pnpm exec vitest run tests/references-facecam/positions.test.ts
 *   pnpm exec tsx outils/references-facecam/relever.mjs --dossier /tmp/banc --positions /tmp/banc/positions.json
 *
 * VRAIES PRISES (session de mise en ligne, à chaque palier) : le dossier et le relevé restent HORS du dépôt, avec les
 * mêmes noms de fichiers.
 *   1. premier palier : … --dossier <hors dépôt> --reference <hors dépôt>/releve.json --ecrire <hors dépôt>/releve.json
 *   2. paliers suivants : … --dossier <hors dépôt> --reference <hors dépôt>/releve.json
 *   3. écart voulu : ajouter --ecrire <hors dépôt>/releve.json --raison "…"
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { mesurer } from "../banc-facecam/mesurer.mjs";
import { PRISES } from "../banc-facecam/prises.mjs";
import { changementsNonAcceptes, comparer, nouveauReleve } from "./comparer.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = resolve(ICI, "../..");
const DU_BANC = PRISES.map((p) => p.id);

const executer = (programme, args) => promisify(execFile)(programme, args, { encoding: "buffer", maxBuffer: 16 * 1024 * 1024 });

const arrondir = (x, decimales) => {
  if (!Number.isFinite(x)) throw new Error("mesure non finie");
  return Math.round(x * 10 ** decimales) / 10 ** decimales;
};

async function versionFfmpeg() {
  const m = /version n?(\d+(?:\.\d+)*)/.exec((await executer("ffmpeg", ["-version"])).stdout.toString());
  if (!m) throw new Error("version de ffmpeg illisible");
  return m[1];
}

async function creteVraie(video) {
  const texte = (await executer("ffmpeg", ["-hide_banner", "-nostats", "-nostdin", "-i", video, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"])).stderr.toString();
  const m = /True peak:\s+Peak:\s+(-?[\d.]+) dBFS/.exec(texte.slice(texte.lastIndexOf("Summary:")));
  if (!m) throw new Error(`crête illisible : ${video}`);
  return Number(m[1]);
}

/** sRGB (0-255) vers CIELAB D65, mêmes conventions que `outils/mesures-facecam/avant-apres.mjs`. */
function versLab(r, g, b) {
  const [R, G, B] = [r, g, b].map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  const f = (t) => (t > (6 / 29) ** 3 ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29);
  const fx = f((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047);
  const fy = f(0.2126729 * R + 0.7151522 * G + 0.072175 * B);
  const fz = f((0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Carré de 100 px au centre de l'ovale, image à 2 s (comme l'essai HDR du banc). */
async function couleurPeau(video) {
  const brut = (await executer("ffmpeg", ["-v", "error", "-nostdin", "-ss", "2", "-i", video, "-frames:v", "1", "-vf", "crop=100:100:490:526,scale=1:1:flags=area,format=rgb24", "-f", "rawvideo", "-"])).stdout;
  if (brut.length !== 3) throw new Error(`image à 2 s illisible : ${video}`);
  return versLab(brut[0], brut[1], brut[2]);
}

async function releverPrise(dossier, id) {
  const entree = join(dossier, "prises", `${id}.mp4`);
  const montee = join(dossier, `${id}-montee.mp4`);
  const commande = join(dossier, `${id}-commande.json`);
  const m = await mesurer(entree, montee, { commande });
  const { gardes } = JSON.parse(readFileSync(commande, "utf8"));
  const lab = await couleurPeau(montee);
  return {
    cadence: arrondir(m.cadence, 3),
    dureeSec: arrondir(m.dureeSec, 3),
    coupes: gardes.map((g) => [arrondir(g.debutSec, 3), arrondir(g.finSec, 3)]),
    niveauLufs: arrondir(m.niveauLufs, 1),
    creteDbtp: arrondir(await creteVraie(montee), 1),
    peauLab: lab.map((x) => arrondir(x, 2)),
    decalageDebutMs: m.decalageDebutMs,
    decalageFinMs: m.decalageFinMs,
  };
}

/**
 * Le relevé d'un dossier de vidéos, sans les sous-titres. Lève si une prise manque ou est illisible.
 * @param {string} dossier
 * @param {string[]} ids
 * @returns {Promise<import("./comparer.mjs").Releve>}
 */
export async function releverDossier(dossier, ids) {
  const manquants = ids.flatMap((id) => [join("prises", `${id}.mp4`), `${id}-montee.mp4`, `${id}-commande.json`]).filter((f) => !existsSync(join(dossier, f)));
  if (manquants.length) throw new Error(`fichier manquant : ${manquants.join(", ")}`);
  const prises = {};
  for (const id of ids) {
    try {
      prises[id] = await releverPrise(dossier, id);
    } catch (e) {
      throw new Error(`prise « ${id} » : ${e.message}`);
    }
  }
  return { version: 1, ffmpeg: await versionFfmpeg(), prises, sousTitres: {}, acceptes: [] };
}

/**
 * Les prises qu'il faut mesurer : celles du dossier et celles de la référence ; dès qu'aucune n'est étrangère au banc,
 * toutes celles du banc, pour qu'une prise disparue ne passe pas.
 */
export function prisesAttendues(trouvees, reference) {
  const ids = new Set([...Object.keys(reference?.prises ?? {}), ...trouvees]);
  if ([...ids].every((id) => DU_BANC.includes(id))) for (const id of DU_BANC) ids.add(id);
  return [...ids].sort();
}

/**
 * Écrit un relevé. Dans le dépôt : des prises du banc seulement, et aucune valeur changée sans raison.
 * @param {string} chemin
 * @param {import("./comparer.mjs").Releve} mesure
 * @param {import("./comparer.mjs").Releve | undefined} ancien
 * @param {string} raison
 */
export function ecrireReleve(chemin, mesure, ancien, raison) {
  const releve = nouveauReleve(ancien, mesure, raison);
  const depuisRacine = relative(RACINE, resolve(chemin));
  if (!depuisRacine.startsWith("..") && !isAbsolute(depuisRacine)) {
    const ids = [...Object.keys(releve.prises), ...Object.keys(releve.sousTitres), ...releve.acceptes.map((a) => a.prise).filter(Boolean)];
    const etrangers = [...new Set(ids.filter((id) => !DU_BANC.includes(id)))];
    if (etrangers.length) throw new Error(`écriture refusée dans le dépôt : prise hors du banc (${etrangers.join(", ")})`);
    if (ancien && !String(raison ?? "").trim() && changementsNonAcceptes(ancien, releve).length) throw new Error("écriture refusée dans le dépôt : des valeurs changent, --raison est obligatoire");
  }
  mkdirSync(dirname(resolve(chemin)), { recursive: true });
  writeFileSync(chemin, `${JSON.stringify(releve, null, 2)}\n`);
}

const lireJson = (chemin) => {
  try {
    return JSON.parse(readFileSync(chemin, "utf8"));
  } catch {
    throw new Error(`fichier illisible : ${chemin}`);
  }
};

const cellule = (x) => {
  const t = x === undefined ? "absent" : JSON.stringify(x);
  return t.length > 60 ? `${t.slice(0, 57)}…` : t;
};

const tableau = (titre, lignes) => [
  `### ${titre}`,
  "",
  "| prise | mesure | avant | après | écart | tolérance |",
  "|---|---|---|---|---|---|",
  ...lignes.map((l) => `| ${l.prise || "(relevé)"} | ${l.mesure} | ${cellule(l.avant)} | ${cellule(l.apres)} | ${l.ecart ?? "—"} | ${l.tolerance ?? "—"} |`),
].join("\n");

export async function lancer(argv, dire = console.log) {
  const option = (nom) => (argv.includes(nom) ? argv[argv.indexOf(nom) + 1] : undefined);
  const dossier = option("--dossier");
  if (!dossier) {
    dire("usage : pnpm exec tsx outils/references-facecam/relever.mjs --dossier <d> [--positions <f>] [--reference <f>] [--ancien <f>] [--ecrire <f> --raison \"…\"]");
    return 2;
  }
  try {
    const cheminReference = option("--reference") ?? join(ICI, "releve.json");
    const reference = existsSync(cheminReference) ? lireJson(cheminReference) : undefined;
    const trouvees = readdirSync(dossier).flatMap((f) => (f.endsWith("-montee.mp4") ? [f.slice(0, -"-montee.mp4".length)] : []));
    const ids = prisesAttendues(trouvees, reference);
    if (!ids.length) throw new Error("aucune vidéo montée dans le dossier");
    const mesure = await releverDossier(dossier, ids);
    const positions = option("--positions");
    if (positions) mesure.sousTitres = lireJson(positions);
    if (option("--ecrire")) ecrireReleve(option("--ecrire"), mesure, reference, option("--raison") ?? "");

    if (!reference) {
      dire(`Relevé absent : rien à comparer (${ids.length} prises mesurées, ffmpeg ${mesure.ffmpeg}).`);
      return 1;
    }
    let code = 0;
    const ecarts = comparer(reference, mesure);
    if (ecarts[0]?.mesure === "ffmpeg") {
      dire(`Relevé à refaire : il a été pris avec ffmpeg ${reference.ffmpeg}, cette machine a ffmpeg ${mesure.ffmpeg}.`);
      code = 1;
    } else if (ecarts.length) {
      dire(tableau(`${ecarts.length} écart(s) avec le relevé`, ecarts));
      code = 1;
    } else dire(`Aucun écart avec le relevé (${ids.length} prises, ffmpeg ${mesure.ffmpeg}).`);

    if (option("--ancien")) {
      const refuses = changementsNonAcceptes(lireJson(option("--ancien")), reference);
      if (refuses.length) {
        dire(`\n${tableau(`${refuses.length} valeur(s) du relevé changée(s) sans acceptation écrite dans « acceptes »`, refuses)}`);
        code = 1;
      }
    }
    return code;
  } catch (e) {
    dire(`Mesure impossible : ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = await lancer(process.argv.slice(2));
}
