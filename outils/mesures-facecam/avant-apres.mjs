/**
 * MESURE « PRISE PARFAITE » : compare une prise filmée AVANT et APRÈS la retouche existante des routes `/image`
 * et `/son` du conteneur `studio-aligneur`, puis écrit un rapport JSON par prise.
 *
 * Usage (toujours par `tsx`, parce que le client simulé est un module TypeScript du dépôt) :
 *
 *   pnpm exec tsx outils/mesures-facecam/avant-apres.mjs \
 *     ~/Videos/prise-01.mp4 ~/Videos/prise-02.mov --sortie /tmp/mesure-facecam
 *
 *   pnpm exec tsx outils/mesures-facecam/avant-apres.mjs prise.mov --sortie /tmp/mesure \
 *     --reel --adresses adresses.json
 *
 * Sans `--reel` (défaut) : AUCUN réseau, AUCUN serveur. Le client simulé
 * `src/fournisseurs/facecam/simulation.ts` rend un rapport factice mais complet (mêmes champs qu'en réel).
 *
 * Avec `--reel` : appelle le vrai conteneur (`STUDIO_ALIGNEUR_URL`, clé `STUDIO_RENDU_CLE`). Les routes du
 * studio-aligneur n'acceptent que des adresses signées http(s) : `--adresses` fournit le manifeste des sources et
 * des dépôts (voir docs/facecam/MESURE-PRISE-PARFAITE.md). Non testé en CI.
 *
 * Ce fichier ne modifie aucun code de production et n'écrit ses résultats que dans `--sortie`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { creerFacecamSimule } from "../../src/fournisseurs/facecam/simulation";
import { creerFacecamHttp } from "../../src/fournisseurs/facecam/client";

const FPS_REFERENCE = 25;
const CIBLE_LUFS = -14;
const TOLERANCE_LUFS = 1;
const PLAFOND_DBTP = -1;
const SEUIL_ALERTE_DELTA_E = 10;
const NB_INSTANTS = 6;

// --------------------------------------------------------------------------------------------------------------------
// Petits outils numériques (arrondis stables, sans dépendance)
// --------------------------------------------------------------------------------------------------------------------

const arrondi = (valeur, decimales = 2) => Math.round(valeur * 10 ** decimales) / 10 ** decimales;

/** Un nombre fini, ou `null` : jamais `NaN` dans le rapport, et `null` ne devient pas 0. */
function nombreOuNull(valeur) {
  if (valeur === null || valeur === undefined || valeur === "" || typeof valeur === "boolean") return null;
  const n = typeof valeur === "number" ? valeur : Number(valeur);
  return Number.isFinite(n) ? n : null;
}

function tripletOuNull(valeur) {
  if (!Array.isArray(valeur) || valeur.length !== 3) return null;
  const triplet = valeur.map(nombreOuNull);
  return triplet.every((v) => v !== null) ? triplet : null;
}

/** Identifiant stable, accepté par le studio-aligneur (`[A-Za-z0-9_-]`, 200 caractères au plus). */
function graineDepuis(texte) {
  let h = 2166136261;
  for (const caractere of String(texte)) {
    h ^= caractere.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function identifiantTravail(prise) {
  const base = basename(prise).replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 90) || "prise";
  return `mesure-${base}-${graineDepuis(resolve(prise)).toString(16)}`.slice(0, 200);
}

function slug(prise) {
  return basename(prise).replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "-") || "prise";
}

function tailleFichier(prise) {
  try {
    return statSync(prise).size;
  } catch {
    return 0;
  }
}

// --------------------------------------------------------------------------------------------------------------------
// Fonctions PURES, exportées et testées avec des valeurs connues
// --------------------------------------------------------------------------------------------------------------------

/**
 * CIEDE2000 entre deux couleurs CIELAB. Même formule que `studio-aligneur/aligneur/image.py` (`delta_e00`).
 * Valeurs de référence : Sharma, Wu & Dalal (2005). Exemple : (50, 2.6772, -79.7751) / (50, 0, -82.7485) → 2.0425.
 */
export function deltaE00(lab1, lab2) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const rad = (degres) => (degres * Math.PI) / 180;
  const deg = (radians) => (radians * 180) / Math.PI;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h1p = (deg(Math.atan2(b1, a1p)) + 360) % 360;
  const h2p = (deg(Math.atan2(b2, a2p)) + 360) % 360;
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dh = h2p - h1p;
  if (C1p * C2p === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dh / 2));
  const Lm = (L1 + L2) / 2;
  const Cmp = (C1p + C2p) / 2;
  let hm;
  if (C1p * C2p === 0) hm = h1p + h2p;
  else if (Math.abs(h1p - h2p) <= 180) hm = (h1p + h2p) / 2;
  else hm = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  const T =
    1 -
    0.17 * Math.cos(rad(hm - 30)) +
    0.24 * Math.cos(rad(2 * hm)) +
    0.32 * Math.cos(rad(3 * hm + 6)) -
    0.2 * Math.cos(rad(4 * hm - 63));
  const dT = 30 * Math.exp(-(((hm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2);
  const Sc = 1 + 0.045 * Cmp;
  const Sh = 1 + 0.015 * Cmp * T;
  const Rt = -Math.sin(rad(2 * dT)) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

/**
 * Écart de couleur moyen entre une peau avant et une peau après.
 * Accepte un seul triplet Lab de chaque côté, ou deux listes de triplets (moyenne des ΔE00 par instant).
 * Rend `null` si l'une des mesures manque : le rapport le dit au lieu d'inventer un zéro.
 */
export function ecartCouleurMoyen(avant, apres) {
  const a = tripletOuNull(avant);
  const b = tripletOuNull(apres);
  if (a && b) return deltaE00(a, b);
  if (!Array.isArray(avant) || !Array.isArray(apres)) return null;
  const ecarts = [];
  for (let i = 0; i < Math.min(avant.length, apres.length); i++) {
    const x = tripletOuNull(avant[i]);
    const y = tripletOuNull(apres[i]);
    if (x && y) ecarts.push(deltaE00(x, y));
  }
  return ecarts.length ? ecarts.reduce((somme, v) => somme + v, 0) / ecarts.length : null;
}

/**
 * Compare les niveaux sonores avant / après aux cibles du studio-aligneur : sonie intégrée −14 LUFS (±1) et
 * crête vraie sous −1 dBTP. Rend les écarts signés (après − avant) et un verdict lisible en français.
 */
export function comparerNiveaux(avant = {}, apres = {}, options = {}) {
  const cibleLufs = nombreOuNull(options.cibleLufs) ?? CIBLE_LUFS;
  const toleranceLufs = nombreOuNull(options.toleranceLufs) ?? TOLERANCE_LUFS;
  const plafondDbtp = nombreOuNull(options.plafondDbtp) ?? PLAFOND_DBTP;
  const lufsAvant = nombreOuNull(avant.lufs);
  const lufsApres = nombreOuNull(apres.lufs);
  const creteAvant = nombreOuNull(avant.creteDbtp);
  const creteApres = nombreOuNull(apres.creteDbtp);
  const ecartLufs = lufsAvant !== null && lufsApres !== null ? arrondi(lufsApres - lufsAvant) : null;
  const ecartCreteDbtp = creteAvant !== null && creteApres !== null ? arrondi(creteApres - creteAvant) : null;
  let verdictLufs = "non mesuré";
  if (lufsApres !== null) {
    if (lufsApres > cibleLufs + toleranceLufs) verdictLufs = "trop fort";
    else if (lufsApres < cibleLufs - toleranceLufs) verdictLufs = "trop faible";
    else verdictLufs = "conforme";
  }
  let verdictCrete = "non mesuré";
  if (creteApres !== null) verdictCrete = creteApres > plafondDbtp ? "trop haute" : "conforme";
  return {
    ecartLufs,
    ecartCreteDbtp,
    verdictLufs,
    verdictCrete,
    conforme: verdictLufs === "conforme" && verdictCrete === "conforme",
  };
}

/** Compare le bruit du visage : la retouche ne doit jamais rendre le visage plus granuleux que l'original. */
export function comparerBruit(avant, apres) {
  const a = nombreOuNull(avant);
  const b = nombreOuNull(apres);
  if (a === null || b === null) return { ratio: null, ecart: null, verdict: "non mesuré", conforme: null };
  const ratio = a > 0 ? arrondi(b / a, 3) : null;
  const verdict = b <= a ? "conforme" : "plus bruité";
  return { ratio, ecart: arrondi(b - a), verdict, conforme: b <= a };
}

/**
 * Les 6 instants (images) à comparer, répartis au centre de six tranches égales de la prise.
 * Durée 12 s → 1, 3, 5, 7, 9 et 11 s. Durée inconnue (≤ 0) → liste vide, jamais des instants faux.
 */
export function instantsComparaison(dureeSec) {
  const duree = nombreOuNull(dureeSec);
  if (duree === null || duree <= 0) return [];
  return Array.from({ length: NB_INSTANTS }, (_, i) => ({
    nom: `instant-${i + 1}`,
    instantSec: arrondi((duree * (2 * i + 1)) / (2 * NB_INSTANTS)),
  }));
}

/** Texte lisible d'un rapport (aussi écrit dans `rapport.txt`). Aucune donnée inventée : « non mesuré » si absente. */
export function formaterRapport(rapport) {
  const n = (valeur, decimales = 2) => {
    const n = nombreOuNull(valeur);
    return n === null ? "non mesuré" : n.toFixed(decimales);
  };
  const images = (valeur) => (nombreOuNull(valeur) === null ? "non mesuré" : String(valeur));
  const bruit = rapport.comparaison?.bruit;
  const niveaux = rapport.comparaison?.niveaux;
  const instants = Array.isArray(rapport.instants) ? rapport.instants : [];
  const lignes = [
    `Prise : ${rapport.nom ?? rapport.prise} (${rapport.mode === "reel" ? "réel" : "simulation"})`,
    `Image — peau : ΔE00 moyen ${n(rapport.deltaE00PeauMoyen)} · bruit du visage ${n(rapport.bruitVisageAvant)} → ${n(rapport.bruitVisageApres)} (${bruit?.verdict ?? "non mesuré"})`,
    `Son — sonie : ${n(rapport.sonieLufsAvant, 1)} → ${n(rapport.sonieLufsApres, 1)} LUFS (${niveaux?.verdictLufs ?? "non mesuré"}) · crête : ${n(rapport.creteDbtpAvant, 1)} → ${n(rapport.creteDbtpApres, 1)} dBTP (${niveaux?.verdictCrete ?? "non mesuré"})`,
    `Durée : ${n(rapport.dureeSecAvant)} s → ${n(rapport.dureeSecApres)} s · images : ${images(rapport.imagesAvant)} → ${images(rapport.imagesApres)}`,
    `Instants à comparer : ${instants.map((i) => `${i.nom} à ${n(i.instantSec)} s`).join(" ; ") || "non mesurés"}`,
    Array.isArray(rapport.alertes) && rapport.alertes.length ? `Alertes : ${rapport.alertes.join(" · ")}` : "Aucune alerte.",
  ];
  return lignes.join("\n");
}

// --------------------------------------------------------------------------------------------------------------------
// Arguments et manifeste d'adresses
// --------------------------------------------------------------------------------------------------------------------

/** Lit la ligne de commande. Rend `{ videos, sortie, reel, adressesFichier }` ; lève une erreur claire sinon. */
export function lireOptions(argv) {
  const videos = [];
  let sortie;
  let reel = false;
  let adressesFichier;
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i];
    if (argument === "--reel") {
      reel = true;
      continue;
    }
    if (argument === "--sortie" || argument === "--adresses") {
      const valeur = argv[++i];
      if (!valeur || valeur.startsWith("--")) throw new Error(`Il manque la valeur de ${argument}.`);
      if (argument === "--sortie") sortie = valeur;
      else adressesFichier = valeur;
      continue;
    }
    if (argument.startsWith("--")) throw new Error(`Argument inconnu : ${argument}.`);
    videos.push(argument);
  }
  if (!videos.length) throw new Error("Il manque au moins un fichier vidéo.");
  if (!sortie) throw new Error("Il manque --sortie <dossier>.");
  return { videos, sortie, reel, adressesFichier };
}

function chargerAdresses(chemin) {
  let brut;
  try {
    brut = JSON.parse(readFileSync(chemin, "utf8"));
  } catch {
    throw new Error(`Manifeste d'adresses illisible : ${chemin}`);
  }
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) throw new Error("Le manifeste d'adresses doit être un objet JSON.");
  return brut;
}

/** Cherche l'entrée du manifeste par chemin absolu, chemin donné ou nom de fichier. */
function adressesDe(prise, manifeste) {
  for (const cle of [resolve(prise), prise, basename(prise)]) {
    if (manifeste[cle] !== undefined) {
      const valeur = manifeste[cle];
      return typeof valeur === "string" ? { source: valeur } : valeur && typeof valeur === "object" ? valeur : {};
    }
  }
  return {};
}

function choisirClient(reel, env) {
  if (!reel) return creerFacecamSimule();
  const url = env.STUDIO_ALIGNEUR_URL?.trim();
  if (!url || !/^https?:\/\//.test(url)) throw new Error("--reel demande STUDIO_ALIGNEUR_URL (http(s)://…).");
  return creerFacecamHttp(url, { cle: env.STUDIO_RENDU_CLE?.trim() || undefined });
}

// --------------------------------------------------------------------------------------------------------------------
// Appels au fournisseur face caméra (simulation ou vrai conteneur)
// --------------------------------------------------------------------------------------------------------------------

const attendre = (ms) => new Promise((fait) => setTimeout(fait, ms));

/**
 * Soumet puis suit une route face caméra. Ne lève jamais : rend `{ ok, resultat }` ou `{ ok: false, erreur }`.
 * Le mode simulation répond « terminé » au premier suivi ; en réel, on interroge toutes les secondes.
 */
async function executerRoute(client, route, demande, options = {}) {
  const essaisMax = nombreOuNull(options.essaisMax) ?? 3600;
  const delaiMs = nombreOuNull(options.delaiMs) ?? 1000;
  const soumission = await client.soumettre(route, demande);
  if (soumission.statut === "echec") return { ok: false, erreur: soumission.erreur };
  for (let essai = 0; essai < essaisMax; essai++) {
    const etat = await client.suivre(route, demande.idTravail);
    if (etat.statut === "termine") return { ok: true, resultat: etat.resultat };
    if (etat.statut === "echec") return { ok: false, erreur: etat.erreur };
    if (delaiMs > 0) await attendre(delaiMs);
  }
  return { ok: false, erreur: { code: "indisponible", reessayable: true, message: `Délai dépassé sur /${route}.` } };
}

function resultatImages(resultat) {
  const images = resultat && typeof resultat === "object" && Array.isArray(resultat.images) ? resultat.images : [];
  return images
    .filter((i) => i && typeof i === "object" && typeof i.nom === "string")
    .map((i) => ({ nom: i.nom, instantSec: nombreOuNull(i.instantSec), cle: typeof i.cle === "string" ? i.cle : null }));
}

// --------------------------------------------------------------------------------------------------------------------
// Mesures locales de la PRISE (avant retouche) — utilisées en réel seulement
// --------------------------------------------------------------------------------------------------------------------

function sonderLocal(prise) {
  const r = spawnSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", prise], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0 || !r.stdout) return { dureeSec: null, images: null, hdr: false };
  let info;
  try {
    info = JSON.parse(r.stdout);
  } catch {
    return { dureeSec: null, images: null, hdr: false };
  }
  const video = (info.streams ?? []).find((s) => s.codec_type === "video");
  const duree = nombreOuNull(info.format?.duration) ?? nombreOuNull(video?.duration);
  const cadence = (video?.avg_frame_rate ?? video?.r_frame_rate ?? "").split("/").map(Number);
  const fps = cadence.length === 2 && cadence[1] ? cadence[0] / cadence[1] : nombreOuNull(video?.avg_frame_rate);
  const images = nombreOuNull(video?.nb_frames) ?? (duree !== null && fps !== null ? Math.round(duree * fps) : null);
  const transfert = String(video?.color_transfer ?? "");
  const sideData = Array.isArray(video?.side_data_list) ? video.side_data_list : [];
  const dolbyVision = sideData.some((d) => String(d?.side_data_type ?? "").toLowerCase().includes("dovi")) || String(video?.codec_tag_string ?? "").toLowerCase().includes("dvh");
  return {
    dureeSec: duree !== null ? arrondi(duree) : null,
    images,
    hdr: transfert === "arib-std-b67" || transfert === "smpte2084" || dolbyVision,
  };
}

function mesurerSonLocal(prise) {
  const r = spawnSync("ffmpeg", ["-v", "info", "-nostdin", "-i", prise, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const texte = r.stderr ?? "";
  const lufs = [...texte.matchAll(/I:\s+(-?[\d.]+)\s+LUFS/g)].at(-1)?.[1];
  const crete = [...texte.matchAll(/Peak:\s+(-?[\d.]+)\s+dBFS/g)].at(-1)?.[1];
  return { lufs: nombreOuNull(lufs), creteDbtp: nombreOuNull(crete) };
}

/** sRGB (0-255) → CIELAB D65, mêmes conventions qu'OpenCV (`COLOR_RGB2Lab`) utilisée par le studio-aligneur. */
function rgbVersLab(r, g, b) {
  const lineaire = (c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const R = lineaire(r);
  const G = lineaire(g);
  const B = lineaire(b);
  const X = 0.4124564 * R + 0.3575761 * G + 0.1804375 * B;
  const Y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
  const Z = 0.0193339 * R + 0.119192 * G + 0.9503041 * B;
  const f = (t) => (t > (6 / 29) ** 3 ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29);
  const fx = f(X / 0.95047);
  const fy = f(Y / 1);
  const fz = f(Z / 1.08883);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function estPeau(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return r > 95 && g > 40 && b > 20 && max - min > 15 && Math.abs(r - g) > 15 && r > g && r > b;
}

function extraireRgb(prise, instantSec) {
  const args = [
    "-v", "error", "-nostdin", "-ss", String(instantSec), "-i", prise, "-frames:v", "1",
    "-vf", "scale=180:-2:flags=lanczos", "-pix_fmt", "rgb24", "-f", "rawvideo", "-",
  ];
  let r = spawnSync("ffmpeg", args, { maxBuffer: 1 << 24 });
  if (r.error || r.status !== 0 || !r.stdout?.length) {
    // Repli HDR : tonemap HLG/PQ vers SDR BT.709, comme la préparation de la passe image.
    const argsHdr = [
      "-v", "error", "-nostdin", "-ss", String(instantSec), "-i", prise, "-frames:v", "1",
      "-vf", "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709:t=bt709:m=bt709:r=tv,format=rgb24,scale=180:-2:flags=lanczos",
      "-pix_fmt", "rgb24", "-f", "rawvideo", "-",
    ];
    r = spawnSync("ffmpeg", argsHdr, { maxBuffer: 1 << 24 });
  }
  if (r.error || r.status !== 0 || !r.stdout?.length) return null;
  const largeur = 180;
  const hauteur = Math.floor(r.stdout.length / (largeur * 3));
  if (!hauteur) return null;
  return { pixels: r.stdout, largeur, hauteur };
}

/**
 * Peau de la prise, mesurée localement sur la bande 9:16 centrale (celle que la passe image retouche) :
 * pixels « chair » au sens YCbCr/RGB classique, moyenne Lab sur les six instants. Mesure indicative, sans modèle
 * de visage : le studio-aligneur, lui, utilise les points du visage (`/visages`). Rend `null` si FFmpeg manque.
 */
function mesurerPeauLocale(prise, instants) {
  const mesures = [];
  for (const instant of instants) {
    const image = extraireRgb(prise, instant.instantSec);
    if (!image) continue;
    const { pixels, largeur, hauteur } = image;
    const largeurBande = Math.min(largeur, Math.max(2, Math.round((hauteur * 9 * 1.35) / 16 / 2) * 2));
    const x0 = Math.floor((largeur - largeurBande) / 2);
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let y = 0; y < hauteur; y++) {
      for (let x = x0; x < x0 + largeurBande; x++) {
        const o = (y * largeur + x) * 3;
        const pr = pixels[o];
        const pg = pixels[o + 1];
        const pb = pixels[o + 2];
        if (!estPeau(pr, pg, pb)) continue;
        r += pr;
        g += pg;
        b += pb;
        n++;
      }
    }
    if (n >= 50) mesures.push(rgbVersLab(r / n, g / n, b / n));
  }
  if (!mesures.length) return null;
  return [0, 1, 2].map((k) => arrondi(mesures.reduce((somme, lab) => somme + lab[k], 0) / mesures.length));
}

function mesurerAvantLocal(prise) {
  const sonde = sonderLocal(prise);
  const son = mesurerSonLocal(prise);
  const instants = instantsComparaison(sonde.dureeSec);
  return {
    dureeSec: sonde.dureeSec,
    images: sonde.images,
    hdr: sonde.hdr,
    sonieLufs: son.lufs,
    creteDbtp: son.creteDbtp,
    bruitVisage: null,
    peauLab: mesurerPeauLocale(prise, instants),
    instants,
  };
}

// --------------------------------------------------------------------------------------------------------------------
// Valeurs factices MAIS déterministes du mode simulation
// --------------------------------------------------------------------------------------------------------------------

function valeursSimulees(prise) {
  const h = graineDepuis(`${basename(prise)}:${tailleFichier(prise)}`);
  const dureeSec = arrondi(18 + (h % 900) / 10);
  const images = Math.round(dureeSec * FPS_REFERENCE);
  const sonieLufsAvant = arrondi(-24 + (h % 80) / 10, 1);
  const creteDbtpAvant = arrondi(-7 + ((h >>> 3) % 60) / 10, 1);
  const bruitVisageAvant = arrondi(4 + ((h >>> 5) % 70) / 10);
  const bruitVisageApres = arrondi(bruitVisageAvant * (0.65 + ((h >>> 7) % 20) / 100));
  const peauLabAvant = [
    arrondi(60 + ((h >>> 9) % 80) / 10),
    arrondi(14 + ((h >>> 11) % 40) / 10),
    arrondi(18 + ((h >>> 13) % 40) / 10),
  ];
  const peauLabApres = [
    arrondi(peauLabAvant[0] + 0.4 + ((h >>> 15) % 10) / 10),
    arrondi(peauLabAvant[1] - 0.2 + ((h >>> 17) % 10) / 20),
    arrondi(peauLabAvant[2] + 0.3 + ((h >>> 19) % 10) / 20),
  ];
  const nom = basename(prise).toLowerCase();
  return {
    dureeSec,
    images,
    hdr: /(^|[-_. ])(hdr|hlg|pq|iphone|dolby|dv)([-_. ]|$)/.test(nom),
    sonieLufsAvant,
    creteDbtpAvant,
    bruitVisageAvant,
    bruitVisageApres,
    peauLabAvant,
    peauLabApres,
    instants: instantsComparaison(dureeSec),
  };
}

// --------------------------------------------------------------------------------------------------------------------
// Construction du rapport
// --------------------------------------------------------------------------------------------------------------------

export function construireRapport({ prise, reel, hdr, avant, apres, deltaE, instants, fichiers, alertes = [] }) {
  const comparaisonNiveaux = comparerNiveaux(
    { lufs: avant.sonieLufs, creteDbtp: avant.creteDbtp },
    { lufs: apres.sonieLufs, creteDbtp: apres.creteDbtp },
  );
  const comparaisonBruit = comparerBruit(avant.bruitVisage, apres.bruitVisage);
  const ecartDuree = avant.dureeSec !== null && apres.dureeSec !== null ? arrondi(apres.dureeSec - avant.dureeSec) : null;
  const ecartImages = avant.images !== null && apres.images !== null ? apres.images - avant.images : null;
  const dureeConforme = ecartDuree === null ? null : Math.abs(ecartDuree) <= 0.1;
  const imagesConforme = ecartImages === null ? null : ecartImages === 0;
  const messages = [...alertes];
  if (comparaisonBruit.conforme === false) messages.push("Le visage est plus bruité après la retouche.");
  if (comparaisonNiveaux.verdictLufs !== "conforme" && comparaisonNiveaux.verdictLufs !== "non mesuré") {
    messages.push(`Sonie ${comparaisonNiveaux.verdictLufs} après retouche (${nombreOuNull(apres.sonieLufs)?.toFixed(1) ?? "?"} LUFS, cible ${CIBLE_LUFS} ± ${TOLERANCE_LUFS}).`);
  }
  if (comparaisonNiveaux.verdictCrete !== "conforme" && comparaisonNiveaux.verdictCrete !== "non mesuré") {
    messages.push(`Crête ${comparaisonNiveaux.verdictCrete} après retouche (${nombreOuNull(apres.creteDbtp)?.toFixed(1) ?? "?"} dBTP, plafond ${PLAFOND_DBTP}).`);
  }
  if (dureeConforme === false) messages.push("La durée change après la retouche.");
  if (imagesConforme === false) messages.push("Le nombre d'images change après la retouche.");
  if (deltaE === null) messages.push("ΔE00 non mesuré (peau avant ou après indisponible).");
  else if (deltaE > SEUIL_ALERTE_DELTA_E) messages.push(`Écart de peau très grand (ΔE00 ${deltaE.toFixed(1)}).`);
  return {
    prise: resolve(prise),
    nom: basename(prise),
    mode: reel ? "reel" : "simulation",
    hdr: Boolean(hdr),
    deltaE00PeauMoyen: deltaE,
    peauLabAvant: avant.peauLab ?? null,
    peauLabApres: apres.peauLab ?? null,
    bruitVisageAvant: avant.bruitVisage ?? null,
    bruitVisageApres: apres.bruitVisage ?? null,
    sonieLufsAvant: avant.sonieLufs ?? null,
    sonieLufsApres: apres.sonieLufs ?? null,
    creteDbtpAvant: avant.creteDbtp ?? null,
    creteDbtpApres: apres.creteDbtp ?? null,
    dureeSecAvant: avant.dureeSec ?? null,
    dureeSecApres: apres.dureeSec ?? null,
    imagesAvant: avant.images ?? null,
    imagesApres: apres.images ?? null,
    fichierImageApres: fichiers.image ?? null,
    fichierSonApres: fichiers.son ?? null,
    instants,
    comparaison: {
      couleur: { deltaE00Moyen: deltaE },
      bruit: comparaisonBruit,
      niveaux: comparaisonNiveaux,
      duree: { ecartSec: ecartDuree, conforme: dureeConforme },
      images: { ecart: ecartImages, conforme: imagesConforme },
    },
    alertes: messages,
  };
}

// --------------------------------------------------------------------------------------------------------------------
// Mesure d'une prise
// --------------------------------------------------------------------------------------------------------------------

export async function mesurerPrise(prise, options = {}) {
  const reel = options.reel === true;
  const client = options.client;
  if (!client) throw new Error("Client face caméra manquant.");
  const manifeste = options.adresses ?? {};
  const id = identifiantTravail(prise);

  if (!reel) {
    const avant = valeursSimulees(prise);
    const instants = avant.instants;
    const [images, passe, son] = await Promise.all([
      executerRoute(client, "image", { idTravail: `${id}-images`, source: prise, parametres: { etape: "images", instants: instants.map(({ nom, instantSec }) => ({ nom, instantSec })) } }, { delaiMs: 0 }),
      executerRoute(client, "image", { idTravail: `${id}-passe`, source: prise, parametres: { etape: "passe" } }, { delaiMs: 0 }),
      executerRoute(client, "son", { idTravail: `${id}-son`, source: prise, parametres: {} }, { delaiMs: 0 }),
    ]);
    const clefs = new Map(resultatImages(images.ok ? images.resultat : null).map((i) => [i.nom, i.cle]));
    const sonieLufsApres = nombreOuNull(son.ok ? son.resultat?.niveauLufs : null) ?? CIBLE_LUFS;
    const creteDbtpApres = nombreOuNull(son.ok ? son.resultat?.cretedBTP : null) ?? -1.5;
    const dureeSecApres = nombreOuNull(son.ok ? son.resultat?.dureeSec : null) ?? avant.dureeSec;
    const apres = {
      dureeSec: dureeSecApres,
      images: Math.round(dureeSecApres * FPS_REFERENCE),
      sonieLufs: sonieLufsApres,
      creteDbtp: creteDbtpApres,
      bruitVisage: avant.bruitVisageApres,
      peauLab: avant.peauLabApres,
    };
    const deltaE = ecartCouleurMoyen(avant.peauLabAvant, avant.peauLabApres);
    return construireRapport({
      prise,
      reel: false,
      hdr: avant.hdr || Boolean(passe.ok ? passe.resultat?.hdr : false),
      avant: {
        dureeSec: avant.dureeSec,
        images: avant.images,
        sonieLufs: avant.sonieLufsAvant,
        creteDbtp: avant.creteDbtpAvant,
        bruitVisage: avant.bruitVisageAvant,
        peauLab: avant.peauLabAvant,
      },
      apres,
      deltaE,
      instants: instants.map((i) => ({
        nom: i.nom,
        instantSec: i.instantSec,
        imageAvant: `${resolve(prise)}#t=${i.instantSec}`,
        imageApres: clefs.get(i.nom) ?? null,
      })),
      fichiers: { image: passe.ok ? passe.resultat?.fichierCle : null, son: son.ok ? son.resultat?.fichierCle : null },
    });
  }

  // Mode réel : la source doit être une adresse signée lisible par le conteneur.
  const config = adressesDe(prise, manifeste);
  const source = typeof config.source === "string" ? config.source.trim() : "";
  if (!/^https?:\/\//.test(source)) throw new Error(`Adresse signée absente pour ${prise} (voir --adresses).`);
  // Couture de test : `options.mesurerAvant` remplace la mesure locale FFmpeg (absente en CI).
  const mesurerAvant = typeof options.mesurerAvant === "function" ? options.mesurerAvant : mesurerAvantLocal;
  const avant = mesurerAvant(prise);
  const instants = avant.instants;
  const alertes = [];

  const promessePasse = config.depotImage
    ? executerRoute(client, "image", {
        idTravail: `${id}-passe`,
        source,
        depots: { image: config.depotImage },
        parametres: {
          etape: "passe",
          ...(config.points ? { points: config.points } : {}),
          ...(config.piste ? { piste: config.piste } : {}),
          ...(config.cles?.image ? { cles: { image: config.cles.image } } : {}),
        },
      })
    : Promise.resolve(null);
  if (!config.depotImage) alertes.push("Passe image non appelée : adresse de dépôt « depotImage » absente du manifeste.");

  const promesseSon = config.depotSon
    ? executerRoute(client, "son", {
        idTravail: `${id}-son`,
        source,
        depots: { son: config.depotSon },
        parametres: { ...(config.cles?.son ? { cles: { son: config.cles.son } } : {}) },
      })
    : Promise.resolve(null);
  if (!config.depotSon) alertes.push("Route /son non appelée : adresse de dépôt « depotSon » absente du manifeste.");

  const promesseImages = config.depotsImages
    ? executerRoute(client, "image", {
        idTravail: `${id}-images`,
        source,
        depots: config.depotsImages,
        parametres: { etape: "images", instants: instants.map(({ nom, instantSec }) => ({ nom, instantSec })), largeur: 540, ...(config.clesImages ? { cles: config.clesImages } : {}) },
      })
    : Promise.resolve(null);

  const [passe, son, images] = await Promise.all([promessePasse, promesseSon, promesseImages]);
  if (passe && !passe.ok) alertes.push(`La passe image a échoué : ${passe.erreur?.message ?? "raison inconnue"}`);
  if (son && !son.ok) alertes.push(`La route /son a échoué : ${son.erreur?.message ?? "raison inconnue"}`);
  if (images && !images.ok) alertes.push(`Les images de contrôle ont échoué : ${images.erreur?.message ?? "raison inconnue"}`);

  const mesures = passe?.ok && passe.resultat?.mesures && typeof passe.resultat.mesures === "object" ? passe.resultat.mesures : {};
  const peauLabApres = tripletOuNull(mesures.peauLab);
  const bruitAvant = nombreOuNull(mesures.bruitVisageAvant);
  const bruitApres = nombreOuNull(mesures.bruitVisageApres);
  const sonieApres = nombreOuNull(son?.ok ? son.resultat?.niveauLufs : null);
  const creteApres = nombreOuNull(son?.ok ? son.resultat?.cretedBTP : null);
  // Jamais de repli sur la durée « avant » : si la route /son n'a pas rendu la durée « après », elle reste inconnue.
  const dureeApres = nombreOuNull(son?.ok ? son.resultat?.dureeSec : null);
  if (dureeApres === null) alertes.push("Durée « après » non mesurée : la route /son n'a pas rendu de durée.");
  // Le nombre d'images « après » n'est JAMAIS déduit de la durée (aucun « durée × 25 ») : seule une mesure
  // explicite rendue par la passe image est reprise, sinon la valeur reste inconnue avec une alerte.
  const imagesApres = nombreOuNull(passe?.ok ? passe.resultat?.images : null);
  if (imagesApres === null) alertes.push("Nombre d'images « après » non mesuré : valeur laissée inconnue.");
  const deltaRapport = nombreOuNull(mesures.deltaE00Peau);
  let deltaE = ecartCouleurMoyen(avant.peauLab, peauLabApres);
  if (deltaE === null && deltaRapport !== null) {
    deltaE = deltaRapport;
    alertes.push("ΔE00 lu dans les mesures du studio-aligneur (écart au Look Will), faute de peau avant mesurée localement.");
  }
  const clefs = new Map(resultatImages(images?.ok ? images.resultat : null).map((i) => [i.nom, i.cle]));

  return construireRapport({
    prise,
    reel: true,
    hdr: avant.hdr || Boolean(passe?.ok ? passe.resultat?.hdr : false),
    avant: {
      dureeSec: avant.dureeSec,
      images: avant.images,
      sonieLufs: avant.sonieLufs,
      creteDbtp: avant.creteDbtp,
      bruitVisage: bruitAvant,
      peauLab: avant.peauLab,
    },
    apres: {
      dureeSec: dureeApres,
      images: imagesApres,
      sonieLufs: sonieApres,
      creteDbtp: creteApres,
      bruitVisage: bruitApres,
      peauLab: peauLabApres,
    },
    deltaE,
    instants: instants.map((i) => ({
      nom: i.nom,
      instantSec: i.instantSec,
      imageAvant: `${resolve(prise)}#t=${i.instantSec}`,
      imageApres: clefs.get(i.nom) ?? null,
    })),
    fichiers: { image: passe?.ok ? passe.resultat?.fichierCle : null, son: son?.ok ? son.resultat?.fichierCle : null },
    alertes,
  });
}

// --------------------------------------------------------------------------------------------------------------------
// Lancement
// --------------------------------------------------------------------------------------------------------------------

export async function principal(argv, env = process.env, dependances = {}) {
  let options;
  try {
    options = lireOptions(argv);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return 4;
  }
  try {
    // Coutures de test : `dependances.client` (faux client face caméra) et `dependances.mesurerAvant` (fausses mesures locales).
    const client = dependances.client ?? choisirClient(options.reel, env);
    const manifeste = options.adressesFichier ? chargerAdresses(options.adressesFichier) : {};
    mkdirSync(options.sortie, { recursive: true });
    // « rapport » est réservé à la synthèse finale (rapport.json / rapport.txt) : une prise nommée ainsi est renommée.
    const utilises = new Set(["rapport"]);
    const rapports = [];
    for (const prise of options.videos) {
      if (!existsSync(prise)) throw new Error(`Vidéo introuvable : ${prise}`);
      const rapport = await mesurerPrise(prise, { client, reel: options.reel, adresses: manifeste, mesurerAvant: dependances.mesurerAvant });
      const base = slug(prise);
      let nom = base;
      let suffixe = 2;
      while (utilises.has(nom)) nom = `${base}-${suffixe++}`;
      if (base === "rapport") console.warn(`Prise « ${basename(prise)} » : le nom « rapport » est réservé à la synthèse, renommée en « ${nom} ».`);
      utilises.add(nom);
      writeFileSync(join(options.sortie, `${nom}.json`), `${JSON.stringify(rapport, null, 2)}\n`);
      rapports.push(rapport);
      console.log(formaterRapport(rapport));
      console.log("");
    }
    const synthese = {
      genereLe: new Date().toISOString(),
      mode: options.reel ? "reel" : "simulation",
      sortie: resolve(options.sortie),
      prises: rapports,
    };
    writeFileSync(join(options.sortie, "rapport.json"), `${JSON.stringify(synthese, null, 2)}\n`);
    writeFileSync(join(options.sortie, "rapport.txt"), `${rapports.map(formaterRapport).join("\n\n")}\n`);
    // Code de sortie 3 quand au moins une alerte : la mesure a tourné mais signale un écart.
    if (rapports.some((r) => Array.isArray(r.alertes) && r.alertes.length > 0)) return 3;
    return 0;
  } catch (e) {
    console.error(`Mesure interrompue : ${e instanceof Error ? e.message : String(e)}`);
    return 5;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await principal(process.argv.slice(2));
}
