/**
 * Banc d'essai face caméra : fabrique les prises avec ffmpeg, dans un dossier donné. Aucune vraie prise, aucun média
 * dans le dépôt.
 *
 *   node outils/banc-facecam/fabriquer.mjs --dossier <d> [--prise <id>]
 *
 * Image : ovale couleur peau qui bouge sur un fond uni. Son : ton de synthèse, avec silences, calé sur les mots de
 * `prises.mjs`. La prise longue porte en plus un claquement (son aigu et image blanche) au début et à la fin.
 * La prise « hlg » et la prise « hdr » sont en HEVC 10 bits BT.2020, étiquetées HLG et PQ.
 * Dolby Vision : non couvert par ce banc.
 * Non couverts non plus : la passe image et le détourage (ils demandent cv2 et mediapipe).
 * Il faut ffmpeg 6 ou plus récent, avec libx264 et libx265.
 */
import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { CLAQUEMENTS_SEC, PRISES } from "./prises.mjs";

const DUREE_CLAQUEMENT = 0.1;
const FOND = "0x2f4a66";
const FOND_SOMBRE = "0x05070a";
const PEAU = "0xd9a07e";
const PEAU_SOMBRE = "0x3a2a22";
/** Transfert, primaires et matrice écrits dans le fichier. */
const COULEURS = {
  sdr: { transfert: "bt709", primaires: "bt709", matrice: "bt709" },
  hlg: { transfert: "arib-std-b67", primaires: "bt2020", matrice: "bt2020nc" },
  hdr: { transfert: "smpte2084", primaires: "bt2020", matrice: "bt2020nc" },
};

/** Taille de l'image telle qu'elle se regarde (après rotation). */
const taille = (id) => (id === "horizontale" ? [1920, 1080] : id === "longue-cadence-variable" ? [720, 1280] : [1080, 1920]);

/**
 * Couleur SDR écrite dans le signal voulu : HLG ou PQ (primaires BT.2020, blanc SDR à 203 cd/m², écran HLG de
 * 1000 cd/m²). Sans cela, des valeurs SDR seulement étiquetées HDR sortiraient sursaturées après conversion.
 */
export function couleurDansLeSignal(hexa, couleurs) {
  if (couleurs === "sdr") return hexa;
  const [r, v, b] = [2, 4, 6].map((i) => (parseInt(hexa.slice(i, i + 2), 16) / 255) ** 2.4);
  const nits = [
    0.627404 * r + 0.329283 * v + 0.043313 * b,
    0.069097 * r + 0.91954 * v + 0.011362 * b,
    0.016391 * r + 0.088013 * v + 0.895595 * b,
  ].map((x) => x * 203);
  const pq = (n) => {
    const p = (n / 10000) ** 0.1593017578125;
    return ((0.8359375 + 18.8515625 * p) / (1 + 18.6875 * p)) ** 78.84375;
  };
  const luminance = 0.2627 * nits[0] + 0.678 * nits[1] + 0.0593 * nits[2];
  const hlg = (n) => {
    const e = (n / 1000) * (luminance / 1000) ** (-0.2 / 1.2);
    return e <= 1 / 12 ? Math.sqrt(3 * e) : 0.17883277 * Math.log(12 * e - 0.28466892) + 0.55991073;
  };
  return `0x${nits.map((n) => Math.round(255 * Math.min(1, (couleurs === "hdr" ? pq : hlg)(n))).toString(16).padStart(2, "0")).join("")}`;
}

const entre = (debut, fin) => `between(t,${debut},${fin})`;

// Somme en arbre équilibré : FFmpeg 8 refuse une expression trop profonde.
const somme = (t) => (t.length < 2 ? (t[0] ?? "0") : `(${somme(t.slice(0, t.length >> 1))}+${somme(t.slice(t.length >> 1))})`);

function son(prise) {
  const parole = somme(prise.mots.map((m) => entre(m.debut, m.fin)));
  const claques = prise.id === "longue-cadence-variable" ? `+0.8*sin(2*PI*3000*t)*(${somme(CLAQUEMENTS_SEC.map((t) => entre(t, t + DUREE_CLAQUEMENT)))})` : "";
  return `aevalsrc='0.2*sin(2*PI*220*t)*gt(${parole},0)${claques}':s=48000:d=${prise.dureeSec}`;
}

function image(prise) {
  const [largeur, hauteur] = taille(prise.id);
  const sombre = prise.id === "sombre";
  const l = Math.round(Math.min(largeur, hauteur) * 0.42);
  const h = Math.round(l * 1.35);
  const variable = prise.cadence === "variable";
  // Cadence variable : une seconde à 30 images, une seconde à 24, en alternance (54 images toutes les 2 s).
  const cadence = variable ? 30 : prise.cadence;
  const duree = variable ? (prise.dureeSec * 27) / 30 : prise.dureeSec;
  const c = COULEURS[prise.couleurs];
  const couleur = (hexa) => couleurDansLeSignal(hexa, prise.couleurs);
  // Composition en RVB, puis une seule conversion vers YUV avec la matrice annoncée dans le fichier.
  const filtres = [
    `color=c=${couleur(sombre ? FOND_SOMBRE : FOND)}:s=${largeur}x${hauteur}:r=${cadence}:d=${duree},format=gbrp[fond]`,
    `color=c=${couleur(sombre ? PEAU_SOMBRE : PEAU)}:s=${l}x${h}:r=${cadence},trim=end_frame=1,format=gbrap,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*lte(pow((X-W/2)/(W/2),2)+pow((Y-H/2)/(H/2),2),1)',loop=loop=-1:size=1[ovale]`,
  ];
  const suite = [`overlay=x='(W-w)/2+W*0.05*sin(2*PI*t/3)':y='H*0.3-h/2+H*0.015*sin(2*PI*t/2)':shortest=1:format=gbrp`];
  if (variable) suite.push("settb=1/600,setpts='round((floor(N/54)*2+if(lt(mod(N,54),30),mod(N,54)/30,1+(mod(N,54)-30)/24))/TB)'");
  suite.push(`scale=out_color_matrix=${c.matrice === "bt709" ? "bt709" : "bt2020"}:out_range=tv`, `format=${prise.couleurs === "sdr" ? "yuv420p" : "yuv420p10le"}`);
  if (prise.id === "longue-cadence-variable") {
    suite.push(`drawbox=color=white:t=fill:enable='${somme(CLAQUEMENTS_SEC.map((t) => entre(t, t + DUREE_CLAQUEMENT)))}'`);
  }
  // Prise tournée : rangée couchée dans le fichier, redressée à la lecture par la métadonnée de rotation.
  if (prise.rotation === 90) suite.push("transpose=clock");
  suite.push(`setparams=range=tv:color_trc=${c.transfert}:color_primaries=${c.primaires}:colorspace=${c.matrice}`);
  return [...filtres, `[fond][ovale]${suite.join(",")}[out0]`].join(";");
}

/**
 * Arguments de la commande ffmpeg (sans le mot « ffmpeg ») qui fabrique une prise. Fonction pure.
 * @param {import("./prises.mjs").Prise} prise
 * @param {string} dossier
 * @returns {string[]}
 */
export function commandeFabriquer(prise, dossier) {
  const c = COULEURS[prise.couleurs];
  const codec = prise.couleurs === "sdr"
    ? ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "30"]
    : ["-c:v", "libx265", "-preset", "ultrafast", "-crf", "30", "-tag:v", "hvc1", "-x265-params", `log-level=error:colorprim=${c.primaires}:transfer=${c.transfert}:colormatrix=${c.matrice}`];
  // L'image est la PREMIÈRE entrée : la sortie hérite de sa métadonnée de rotation, écrite sans réencoder à plat.
  const rotation = prise.rotation === 90 ? ["-noautorotate", "-display_rotation:v:0", "90"] : [];
  return [
    "-v", "error", "-nostdin", "-y",
    ...rotation, "-f", "lavfi", "-i", image(prise),
    "-f", "lavfi", "-i", son(prise),
    "-map", "0:v", "-map", "1:a",
    ...(prise.cadence === "variable" ? ["-fps_mode", "passthrough", "-enc_time_base:v", "1:600", "-video_track_timescale", "600"] : []),
    ...codec,
    "-color_trc", c.transfert, "-color_primaries", c.primaires, "-colorspace", c.matrice,
    "-c:a", "aac", "-b:a", "64k", "-t", String(prise.dureeSec),
    join(dossier, `${prise.id}.mp4`),
  ];
}

/**
 * Fabrique les prises demandées (toutes si `ids` est vide) et rend leurs chemins.
 * @param {import("./prises.mjs").IdPrise[]} ids
 * @param {string} dossier
 */
export async function fabriquer(ids, dossier) {
  const inconnus = ids.filter((id) => !PRISES.some((p) => p.id === id));
  if (inconnus.length) throw new Error(`prise inconnue : ${inconnus.join(", ")}`);
  await mkdir(dossier, { recursive: true });
  const chemins = [];
  for (const prise of PRISES.filter((p) => !ids.length || ids.includes(p.id))) {
    const args = commandeFabriquer(prise, dossier);
    await promisify(execFile)("ffmpeg", args, { maxBuffer: 16 * 1024 * 1024 });
    chemins.push(args.at(-1));
  }
  return chemins;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const option = (nom) => (process.argv.includes(nom) ? process.argv[process.argv.indexOf(nom) + 1] : undefined);
  const dossier = option("--dossier");
  if (!dossier) {
    console.error("usage : node outils/banc-facecam/fabriquer.mjs --dossier <d> [--prise <id>]");
    process.exitCode = 2;
  } else {
    const id = option("--prise");
    for (const chemin of await fabriquer(id ? [id] : [], dossier)) console.log(chemin);
  }
}
