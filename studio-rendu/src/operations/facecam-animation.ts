/**
 * Opération `facecam-animation` (file LONGUE), fiches A-09a et A-09b : les animations posées sur la vidéo DÉJÀ MONTÉE,
 * sans refaire le montage. Personne ne l'appelle encore.
 *
 * La piste est téléchargée, servie en local, puis Remotion rend les plaquettes par-dessus : un seul encodage de l'image.
 * Sans bruitage, le rendu est muet et le son de la piste est posé ensuite (un seul passage AAC).
 *
 * L'opération exige le paquet des compositions construit par un processus à part (`STUDIO_RENDU_PAQUET_SEPARE=1`, éteint
 * par défaut, voir `paquet-separe.ts`) : sans lui, elle refuse avant tout téléchargement.
 */
import { mkdir, readdir, readFile, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { ErreurRendu, type ContexteOperation, type DemandeRendu, type Operation } from "../contrat.js";
import { servirDossier } from "../composition/serveur-fichiers.js";
import { lireVmaf } from "../composition/ffmpeg.js";
import { deposer, executer, FFMPEG, telecharger } from "../outils.js";
import { paquetSepareActif } from "../paquet-separe.js";
import { CACHE_VIDEO_RENDU_OCTETS, paquetCompositions, REGLAGES_RENDU } from "../remotion.js";
import { mesurerExport } from "./composition.js";
import { argumentsCopieSansPerte, argumentsPoserSon, argumentsVmafPiste, DEBIT_SON, ETIQUETTES_BT709, plagesComparables, QUALITE_IMAGES_JPEG } from "./encodage-unique.js";
import { ID_COMPOSITION_FACECAM_V4, preparerMediasV4 } from "./facecam-v4.js";
import { controlerMediasPlaquettesV4, retirerCapturesAbsentes, telechargerCapturesV4, telechargerVideosIllustrationV4 } from "./medias-plaquettes-v4.js";

/** Nom du fichier servi (avec l'extension de la voie). */
export const PISTE_MONTEE = "piste-montee";
export type VoiePiste = "directe" | "copie-h264";
/**
 * Voie retenue d'après la mesure du 02/01/2027 : la voie directe tient la mémoire avec le paquet construit à part, 5
 * passages sur 5 à 10 s, puis à 60 s avec et sans l'option `colorSpace`.
 */
export const VOIE_RETENUE: VoiePiste = "directe";

export interface ParametresFacecamAnimation {
  /** Lue aussi par le délai du rendu (`files.ts`) : obligatoire. */
  dureeSec: number;
  cadence: 30;
  /** Les tailles des quatre formats, et elles seules (copie de `DIMENSIONS_FACECAM`). */
  largeur: 1080 | 1920;
  hauteur: 1080 | 1350 | 1920;
  plan: { elementsV4: unknown[] } & Record<string, unknown>;
  /** 0 à 30, défaut 14. */
  crf?: number;
  /** Absent ou faux : aucun bruitage, la voix vient droit de la piste. */
  bruitages?: boolean;
  /** Absent ou faux : pas de note VMAF (elle coûte du temps). */
  mesurerQualite?: boolean;
}

const DUREE_MAX_SEC = 600;
const TAILLES = ["1080x1920", "1080x1350", "1080x1080", "1920x1080"];
const CRF_DEFAUT = 14;

const refus = (message: string) => new ErreurRendu({ code: "refuse", reessayable: false, message });

export function lireParametresAnimation(p: Record<string, unknown>): ParametresFacecamAnimation {
  const plan = p.plan as ({ elementsV4?: unknown; sons?: unknown } & Record<string, unknown>) | undefined;
  const elements = plan?.elementsV4;
  if (!plan || !Array.isArray(elements) || !elements.length) throw refus("Rendu refusé : aucune animation à poser.");
  if (Array.isArray(plan.sons) ? plan.sons.length : plan.sons !== undefined) throw refus("Rendu refusé : aucune musique ni bande de sons.");
  // Les plaquettes calculent tout à 30 images par seconde.
  if (p.cadence !== 30) throw refus("Rendu refusé : les animations exigent 30 images par seconde.");
  if (!TAILLES.includes(`${p.largeur}x${p.hauteur}`)) throw refus("Rendu refusé : taille d'image hors des quatre formats.");
  const { dureeSec } = p;
  if (typeof dureeSec !== "number" || !(dureeSec > 0 && dureeSec <= DUREE_MAX_SEC)) throw refus("Rendu refusé : durée absente ou hors limites.");
  const crf = p.crf ?? CRF_DEFAUT;
  if (typeof crf !== "number" || !(crf >= 0 && crf <= 30)) throw refus("Rendu refusé : qualité demandée hors limites.");
  // Avant tout téléchargement : une plaquette à vidéo sans ses médias.
  controlerMediasPlaquettesV4(elements);
  const options = { ...(p.bruitages === true ? { bruitages: true } : {}), ...(p.mesurerQualite === true ? { mesurerQualite: true } : {}) };
  return { dureeSec, cadence: 30, largeur: p.largeur as ParametresFacecamAnimation["largeur"], hauteur: p.hauteur as ParametresFacecamAnimation["hauteur"], plan: { ...plan, elementsV4: elements }, crf, ...options };
}

/** Copie de travail avec perte, quand la place manque pour une copie sans perte. */
const CRF_COPIE = 12;
/** Place libre exigée avant une copie sans perte, en fois la taille de la piste. */
const FACTEUR_PLACE = 4;

/** Réglages de `renderMedia` de CETTE opération. PUR. */
export function optionsRenduAnimation(crf: number, bruitages: boolean) {
  return {
    ...REGLAGES_RENDU,
    // Une seule page : la mémoire n'a été mesurée que pour une.
    concurrency: 1,
    codec: "h264" as const,
    crf,
    pixelFormat: "yuv420p" as const,
    colorSpace: "bt709" as const,
    jpegQuality: QUALITE_IMAGES_JPEG,
    timeoutInMilliseconds: 300_000,
    offthreadVideoCacheSizeInBytes: CACHE_VIDEO_RENDU_OCTETS,
    mediaCacheSizeInBytes: CACHE_VIDEO_RENDU_OCTETS,
    ...(bruitages ? { audioCodec: "aac" as const, audioBitrate: DEBIT_SON as `${number}k` } : { muted: true }),
  };
}

interface DemandeRenduAnimation {
  serveUrl: string;
  inputProps: Record<string, unknown>;
  options: ReturnType<typeof optionsRenduAnimation>;
  sortie: string;
  signal: AbortSignal;
  progression: (part: number) => void;
}

/** Tout ce qui sort du conteneur ou lance un programme (des faux les remplacent dans les essais). */
export interface OutilsAnimation {
  paquetSepare: boolean;
  telecharger: (url: string, fichier: string, signal: AbortSignal) => Promise<void>;
  executer: (commande: string, args: string[], signal: AbortSignal) => Promise<string>;
  preparerMedias: (dossier: string) => Promise<number>;
  paquet: (signal: AbortSignal) => Promise<string>;
  servir: (dossier: string) => Promise<{ base: string; fermer: () => Promise<void> }>;
  rendre: (d: DemandeRenduAnimation) => Promise<void>;
  mesurer: (video: string, signal: AbortSignal) => Promise<Record<string, number>>;
  deposer: (urlDepot: string, fichier: string, mime: string, signal: AbortSignal) => Promise<void>;
  /** Octets libres du dossier de travail. */
  placeLibre: (dossier: string) => Promise<number>;
  lire: (fichier: string) => Promise<string>;
}

async function rendreAvecRemotion(d: DemandeRenduAnimation): Promise<void> {
  const { makeCancelSignal, renderMedia, selectComposition } = await import("@remotion/renderer");
  const { serveUrl, inputProps, options } = d;
  const composition = await selectComposition({ ...REGLAGES_RENDU, serveUrl, id: ID_COMPOSITION_FACECAM_V4, inputProps, offthreadVideoCacheSizeInBytes: options.offthreadVideoCacheSizeInBytes }).catch((e: Error) => {
    throw new ErreurRendu({ code: "refuse", reessayable: false, message: `Composition « ${ID_COMPOSITION_FACECAM_V4} » introuvable : ${e.message}` });
  });
  const { cancelSignal, cancel } = makeCancelSignal();
  const arreter = () => cancel();
  d.signal.addEventListener("abort", arreter, { once: true });
  try {
    d.signal.throwIfAborted();
    await renderMedia({ ...options, composition, serveUrl, inputProps, outputLocation: d.sortie, cancelSignal, onProgress: ({ progress }) => d.progression(progress) });
  } finally {
    d.signal.removeEventListener("abort", arreter);
  }
}

export function outilsParDefaut(): OutilsAnimation {
  return {
    paquetSepare: paquetSepareActif(),
    telecharger: (url, fichier, signal) => telecharger(url, fichier, signal),
    executer: (commande, args, signal) => executer(commande, args, signal),
    preparerMedias: (dossier) => preparerMediasV4(dossier),
    paquet: (signal) => paquetCompositions(signal),
    servir: servirDossier,
    rendre: rendreAvecRemotion,
    mesurer: (video, signal) => mesurerExport(video, [], signal),
    deposer,
    placeLibre: async (dossier) => {
      const s = await statfs(dossier);
      return s.bavail * s.bsize;
    },
    lire: (fichier) => readFile(fichier, "utf8"),
  };
}

/** Note VMAF contre la piste, sur les plages sans plaquette. Aucune plage ou panne : pas de note. */
async function noterQualite(p: ParametresFacecamAnimation, video: string, piste: string, dossier: string, signal: AbortSignal, outils: OutilsAnimation): Promise<Record<string, number>> {
  try {
    const notes: { vmaf: number; vmafMin: number; vmafImages: number }[] = [];
    for (const [k, plage] of plagesComparables(p.plan as Parameters<typeof plagesComparables>[0], p.dureeSec).entries()) {
      const journal = join(dossier, `vmaf-${k}.json`);
      await outils.executer(FFMPEG, argumentsVmafPiste({ video, piste, plage, journal }), signal);
      notes.push(lireVmaf(await outils.lire(journal)));
    }
    const images = notes.reduce((s, n) => s + n.vmafImages, 0);
    if (!images) return {};
    return { vmaf: +(notes.reduce((s, n) => s + n.vmaf * n.vmafImages, 0) / images).toFixed(2), vmafMin: Math.min(...notes.map((n) => n.vmafMin)) };
  } catch {
    signal.throwIfAborted();
    return {};
  }
}

/** L'exécution, pour une voie donnée (les essais la passent ; l'opération passe `VOIE_RETENUE`). */
export async function executerAnimation(demande: DemandeRendu, contexte: ContexteOperation, voie: VoiePiste, outils: OutilsAnimation = outilsParDefaut()) {
  const p = lireParametresAnimation(demande.parametres);
  const url = demande.entrees.piste;
  if (!url) throw refus("Entrée « piste » absente.");
  if (!outils.paquetSepare) throw new ErreurRendu({ code: "indisponible", reessayable: false, message: "Rendu des animations impossible : le paquet des compositions doit être construit par un processus à part." });
  const { dossier, signal } = contexte;
  const depart = Date.now();
  const secondes = (depuis: number) => +((Date.now() - depuis) / 1000).toFixed(1);
  const medias = join(dossier, `medias-${depart.toString(36)}`);
  await mkdir(medias, { recursive: true });

  // 1. La piste : servie telle quelle (`directe`) ou par une copie de travail H.264.
  const servie = join(medias, `${PISTE_MONTEE}.mov`);
  const piste = voie === "directe" ? servie : join(dossier, "piste-source.mov");
  await outils.telecharger(url, piste, signal);
  let copieAvecPerte = 0;
  if (voie === "copie-h264") {
    const sansPerte = (await outils.placeLibre(dossier)) >= FACTEUR_PLACE * (await stat(piste)).size;
    copieAvecPerte = sansPerte ? 0 : 1;
    const copie = sansPerte
      ? argumentsCopieSansPerte(piste, servie)
      : ["-hide_banner", "-v", "error", "-y", "-i", piste, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "libx264", "-crf", String(CRF_COPIE), "-preset", "fast", "-pix_fmt", "yuv420p", ...ETIQUETTES_BT709, "-g", "30", "-c:a", "copy", servie];
    await outils.executer(FFMPEG, copie, signal);
  }
  contexte.progression(5);

  // 2. Médias des plaquettes, paquet, serveur local.
  await telechargerVideosIllustrationV4(demande.entrees, medias, (u, f) => outils.telecharger(u, f, signal));
  const captures = await telechargerCapturesV4(demande.entrees, medias, (u, f) => outils.telecharger(u, f, signal), signal);
  const { elements: elementsV4, retirees: capturesRetirees } = retirerCapturesAbsentes(p.plan.elementsV4, captures);
  await outils.preparerMedias(medias);
  controlerMediasPlaquettesV4(p.plan.elementsV4, new Set(await readdir(medias)));
  const serveUrl = await outils.paquet(signal);
  const serveur = await outils.servir(medias);
  try {
    const inputProps = { ...p.plan, elementsV4, fps: p.cadence, duree: p.dureeSec, largeur: p.largeur, hauteur: p.hauteur, groupes: [], sansBarre: true, prise: { src: `${PISTE_MONTEE}.mov`, finSec: p.dureeSec }, mediasBase: serveur.base };
    const tempsPreparationSec = secondes(depart);
    const debutRendu = Date.now();
    const bruitages = p.bruitages === true;
    const rendu = join(dossier, "rendu-animation.mp4");
    await outils.rendre({ serveUrl, inputProps, options: optionsRenduAnimation(p.crf ?? CRF_DEFAUT, bruitages), sortie: rendu, signal, progression: (part) => contexte.progression(8 + part * 82) });
    const tempsRenduSec = secondes(debutRendu);

    // 3. Sans bruitage : le son de la piste, sans toucher à l'image. Aucun second encodage de l'image.
    let video = rendu;
    if (!bruitages) {
      video = join(dossier, "video.mp4");
      await outils.executer(FFMPEG, argumentsPoserSon({ image: rendu, piste, dureeSec: p.dureeSec, sortie: video }), signal);
    }
    contexte.progression(94);
    const mesures = await outils.mesurer(video, signal);
    const qualite: Record<string, number> = p.mesurerQualite ? await noterQualite(p, video, piste, dossier, signal, outils) : {};
    await outils.deposer(demande.sortie.urlDepot, video, "video/mp4", signal);
    const encodagesImage = 1 + copieAvecPerte;
    const releve: Record<string, number> = { ...mesures, ...qualite, encodages: encodagesImage, encodagesImage, encodagesSon: 1, sonDeLaPiste: bruitages ? 0 : 1, ...(copieAvecPerte ? { copieAvecPerte } : {}), tempsPreparationSec, tempsRenduSec, plaquettes: elementsV4.length };
    return { mesures: capturesRetirees ? { ...releve, "captures-retirees": capturesRetirees } : releve };
  } finally {
    await serveur.fermer();
  }
}

export const facecamAnimation: Operation = (demande, contexte) => executerAnimation(demande, contexte, VOIE_RETENUE);
