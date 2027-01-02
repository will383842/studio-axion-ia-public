/**
 * D-13 : captures d'écran jointes à une vidéo face caméra. Serveur seulement.
 *
 * RIEN n'est envoyé à Claude ici. `capturesPourVideo` donne aux fiches suivantes un nom, une taille et une phrase ; une
 * image ne partira que par `imagesPermises`, avec `masquee: true` et le réglage `masquees`.
 *
 * Le masquage est fait dans le navigateur : le studio ne reçoit que la copie masquée. Avant la réception de la prise, il
 * n'y a pas encore de vidéo : la liste est rangée sous la version, puis déplacée dans `video.entrees.facecamCaptures` par
 * `rattacherCaptures`. Une capture retirée reste rangée (`retireLe`) pour que son fichier parte avec la vidéo.
 * Journal : nombre, poids, refus et raison ; ni nom ni phrase.
 */
import "server-only";
import { CAPTURES_MAX, estValidee, lireCaptures, NOM_CAPTURE_MAX, PHRASE_CAPTURE_MAX, type CaptureFacecam, type CaptureRangee, lireZone, type Cadre01 } from "@/domaine/captures-facecam";
import type { Fichier, Id, VarianteReseau, Video } from "@/domaine/types";
import { nouvelId } from "@/lib/ids";
import { depots, ecrireParametre, ErreurStudio, fournisseur, journaliser, lireParametre, maintenant, sousVerrou } from "./_commun";
import { exigerSession } from "./auth";
import { sousVerrouVideo } from "./fabrication";
import { ID_FORMAT_FACECAM } from "./monteur-facecam";
import { lireReglageFacecam } from "./reglages-facecam";

const TAILLE_MAX = 10 * 1024 * 1024;
/** Liste d'attente : une donnée, pas un réglage (d'où un nom hors du registre des réglages `facecam.`). */
const cleAttente = (varianteId: Id) => `capturesFacecam.${varianteId}`;

const allume = async () => (await lireReglageFacecam<boolean>("facecam.captures")) === true;

const rangees = (v: unknown): CaptureRangee[] => (Array.isArray(v) ? (v as CaptureRangee[]) : []);
const attente = async (varianteId: Id) => rangees(await lireParametre<unknown>(cleAttente(varianteId), []));
const deLaVideo = (video: Video | null) => rangees((video?.entrees as Record<string, unknown> | undefined)?.facecamCaptures);
/** Union par identifiant : la vidéo d'abord, puis ce qui attend encore. */
const unir = (a: CaptureRangee[], b: CaptureRangee[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];

/** Session d'abord (rien n'est lu sans elle), puis réglage, puis version face caméra non archivée. */
async function ouvrir(varianteId: Id): Promise<{ variante: VarianteReseau; video: Video | null }> {
  await exigerSession();
  if (!(await allume())) throw new ErreurStudio("ETEINT", "Les captures d'écran ne sont pas encore proposées.");
  const variante = await depots().variantes.obtenir(varianteId);
  if (!variante || variante.archiveLe) throw new ErreurStudio("INTROUVABLE", "Cette version n'existe plus.");
  if (variante.formatId !== ID_FORMAT_FACECAM) throw new ErreurStudio("FORMAT", "Les captures sont réservées aux vidéos face caméra.");
  return { variante, video: variante.videoId ? await depots().videos.obtenir(variante.videoId) : null };
}

const toutes = async (varianteId: Id, video: Video | null) => unir(deLaVideo(video), await attente(varianteId));

/**
 * Écriture des captures : sous le verrou de la vidéo (celui des retouches), puis le verrou général, toujours dans cet
 * ordre. La vidéo est relue dedans.
 */
const sousVerrous = <T>(videoId: Id | undefined, f: () => Promise<T>): Promise<T> => (videoId ? sousVerrouVideo(videoId, () => sousVerrou(f)) : sousVerrou(f));

/** La vidéo de la version peut arriver entre-temps : relue sous verrou, et on recommence avec SON verrou. */
async function sousVerrousDeLaVersion<T>(varianteId: Id, videoId: Id | undefined, f: () => Promise<T>): Promise<T> {
  const r = await sousVerrous(videoId, async (): Promise<{ ok: true; fait: T } | { ok: false; actuelle: Id | undefined }> => {
    const actuelle = (await depots().variantes.obtenir(varianteId))?.videoId;
    return actuelle === videoId ? { ok: true, fait: await f() } : { ok: false, actuelle };
  });
  return r.ok ? r.fait : sousVerrousDeLaVersion(varianteId, r.actuelle, f);
}

export async function listerCaptures(varianteId: Id): Promise<CaptureFacecam[]> {
  const { video } = await ouvrir(varianteId);
  return lireCaptures(await toutes(varianteId, video));
}

/** Les premiers octets de l'objet stocké disent son type : ni l'extension ni le type annoncé ne prouvent rien. */
async function estUneImage(cle: string): Promise<boolean> {
  const stockage = await fournisseur("stockage");
  // Stockage simulé : aucun octet n'existe ; un stockage réel DOIT savoir relire.
  if (!stockage.lireDebut) return stockage.mode !== "reel";
  let debut: Uint8Array;
  try {
    debut = await stockage.lireDebut(cle, 8);
  } catch {
    throw new ErreurStudio("RELECTURE", "L'image envoyée n'a pas pu être relue. Réessayez dans un instant.");
  }
  const commence = (...octets: number[]) => octets.every((o, i) => debut[i] === o);
  return commence(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) || commence(0xff, 0xd8, 0xff);
}

/** Objet refusé : effacé du stockage, et son document n'est plus « prêt » (il ne sera jamais accepté). */
async function ecarter(fichier: Fichier): Promise<void> {
  const stockage = await fournisseur("stockage");
  await stockage.supprimer?.(fichier.cleStockage);
  await depots().fichiers.modifier(fichier.id, { statut: "en_attente" });
}

export async function ajouterCapture(
  varianteId: Id,
  x: { fichierId: Id; nom: string; phrase: string; rienACacher: boolean; zonesCachees: number; largeur?: number; hauteur?: number; zone?: Cadre01 },
): Promise<CaptureFacecam[]> {
  const avant = await ouvrir(varianteId);
  const fichier = await depots().fichiers.obtenir(x.fichierId);
  // Rangé sous l'entité de CETTE version : sinon on refuse SANS rien effacer (le fichier appartient à autre chose).
  const sousCetteVersion = !!fichier && new RegExp(`^studio/(dev|prod)/element/${varianteId.replace(/[^A-Za-z0-9_-]/g, "")}/[^/]+$`).test(fichier.cleStockage);
  if (!fichier || !sousCetteVersion || fichier.statut !== "pret") throw new ErreurStudio("FICHIER", "Cette image n'a pas été reçue. Envoyez-la à nouveau.");

  const phrase = x.phrase.replace(/\s+/g, " ").trim();
  const zonesCachees = Number.isInteger(x.zonesCachees) && x.zonesCachees > 0 ? x.zonesCachees : 0;
  const validee = estValidee({ rienACacher: x.rienACacher, zonesCachees, valideLe: maintenant() });

  // Le fichier d'abord, hors verrou (lecture au stockage) : une demande rejouée n'est pas recontrôlée.
  let taille = fichier.taille;
  let image = true;
  if (!(await toutes(varianteId, avant.video)).some((c) => c.fichierId === fichier.id)) {
    const stockage = await fournisseur("stockage");
    taille = Math.max(fichier.taille, (await stockage.tailleObjet?.(fichier.cleStockage)) ?? 0);
    if (validee && phrase.length <= PHRASE_CAPTURE_MAX && taille <= TAILLE_MAX) image = await estUneImage(fichier.cleStockage);
  }

  const resultat = await sousVerrousDeLaVersion(varianteId, avant.variante.videoId, async () => {
    const { video } = await ouvrir(varianteId);
    const liste = await toutes(varianteId, video);
    // Demande rejouée : rien de neuf, rien d'effacé.
    if (liste.some((c) => c.fichierId === fichier.id)) return { captures: lireCaptures(liste) };
    const valideLe = maintenant();
    const actives = lireCaptures(liste).length;
    const raison = !validee
      ? "Cachez une zone, ou touchez « Rien à cacher sur cette image »."
      : phrase.length > PHRASE_CAPTURE_MAX
        ? `La phrase dépasse ${PHRASE_CAPTURE_MAX} caractères.`
        : actives >= CAPTURES_MAX
          ? `${CAPTURES_MAX} captures au plus.`
          : taille > TAILLE_MAX
            ? "Cette image dépasse 10 Mo."
            : !image
              ? "Ce fichier n'est pas une image PNG ou JPEG."
              : null;
    if (raison) {
      await ecarter(fichier);
      return { raison };
    }
    const dimension = (v: number | undefined) => (v && Number.isFinite(v) && v > 0 ? Math.round(v) : 1);
    const zone = lireZone(x.zone);
    const capture: CaptureFacecam = {
      id: nouvelId("cap"),
      fichierId: fichier.id,
      nom: x.nom.replace(/\s+/g, " ").trim().slice(0, NOM_CAPTURE_MAX) || `Capture ${actives + 1}`,
      phrase,
      largeur: dimension(x.largeur ?? fichier.largeur),
      hauteur: dimension(x.hauteur ?? fichier.hauteur),
      rienACacher: x.rienACacher === true && zonesCachees === 0,
      zonesCachees,
      valideLe,
      ...(zone ? { zone } : {}),
    };
    if (video) await depots().videos.modifier(video.id, { entrees: { ...video.entrees, facecamCaptures: [...liste, capture] } });
    else await ecrireParametre(cleAttente(varianteId), [...liste, capture]);
    return { captures: lireCaptures([...liste, capture]), taille };
  });

  const entite = { type: "variante", id: varianteId };
  if ("raison" in resultat) {
    await journaliser("tournage", `Capture refusée : ${resultat.raison}`, entite);
    throw new ErreurStudio("CAPTURE_REFUSEE", resultat.raison as string);
  }
  if (resultat.taille !== undefined) await journaliser("tournage", `Capture ajoutée (${resultat.captures.length} au total, ${Math.ceil(resultat.taille / 1024)} ko)`, entite);
  return resultat.captures;
}

export async function retirerCapture(varianteId: Id, captureId: string): Promise<CaptureFacecam[]> {
  const { variante } = await ouvrir(varianteId);
  return sousVerrousDeLaVersion(varianteId, variante.videoId, async () => {
    const { video } = await ouvrir(varianteId);
    const liste = (await toutes(varianteId, video)).map((c) => (c.id === captureId ? { ...c, retireLe: maintenant() } : c));
    if (video) {
      await depots().videos.modifier(video.id, { entrees: { ...video.entrees, facecamCaptures: liste } });
      await ecrireParametre(cleAttente(varianteId), []);
    } else await ecrireParametre(cleAttente(varianteId), liste);
    return lireCaptures(liste);
  });
}

/** Déplace la liste d'attente dans la vidéo reçue. Rejouée : aucun doublon. Renvoie le nombre de captures déplacées. */
export async function rattacherCaptures(videoId: Id, varianteId: Id): Promise<number> {
  await exigerSession();
  if (!(await allume())) return 0;
  return sousVerrous(videoId, async () => {
    const enAttente = await attente(varianteId);
    const video = enAttente.length ? await depots().videos.obtenir(videoId) : null;
    if (!video) return 0;
    const avant = deLaVideo(video);
    const apres = unir(avant, enAttente);
    await depots().videos.modifier(videoId, { entrees: { ...video.entrees, facecamCaptures: apres } });
    await ecrireParametre(cleAttente(varianteId), []);
    return apres.length - avant.length;
  });
}

/** Les captures validées d'une vidéo, avec la clé de leur copie masquée. Sans session : lue aussi par la fabrication. */
export async function capturesPourVideo(videoId: Id): Promise<(CaptureFacecam & { cle: string })[]> {
  if (!(await allume())) return [];
  const captures = lireCaptures(deLaVideo(await depots().videos.obtenir(videoId)));
  const avecCle = await Promise.all(captures.map(async (c) => ({ ...c, cle: (await depots().fichiers.obtenir(c.fichierId))?.cleStockage ?? "" })));
  return avecCle.filter((c) => c.cle);
}
