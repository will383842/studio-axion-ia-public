/**
 * Fiche X-25a : chercher une image libre, la faire contrôler par l'aligneur, garder la preuve de sa licence. X-25b :
 * la liste des images acceptées et la vue pour l'écran ; rien n'entre encore dans une vidéo. Réglage `facecam.imagesInternet` éteint par défaut (seul l'effacement des
 * images non retenues tourne quand même). Le journal ne reçoit que la banque, un nombre et une raison.
 */
import "server-only";
import { imageUtilisable, motsDeRecherche, type EtatImage, type ImageInternet, type RaisonEcart } from "@/domaine/images-internet";
import type { Id, Video } from "@/domaine/types";
import { fournisseurFacecam, type DemandeFacecam, type EtatTravailFacecam } from "@/fournisseurs/facecam";
import { ADRESSE_LICENCE, BANQUES_IMAGES, banqueOuverte, chercherImagesBanque, CONDITIONS_LUES_LE, HOTES_IMAGES, LARGEUR_MIN, type CandidatImage } from "@/fournisseurs/illustration/images-libres";
import { ErreurImage, lireImageSure } from "@/fournisseurs/telechargement-sur";
import { depots, ErreurStudio, fournisseur, journaliser, maintenant } from "./_commun";
import { exigerSession } from "./auth";
import { sousVerrouVideo } from "./fabrication";
import { lireReglageFacecam } from "./reglages-facecam";

export { imageUtilisable };

const CHAMP = "facecamImagesInternet";
const ENTREES_MAX = 12;
const PAR_RECHERCHE = 3;
const PLAFOND_OCTETS = 15 * 1024 * 1024;
const DELAI_IMAGE_MS = 30_000;
const DUREE_SIGNATURE_SEC = 3600;
const GARDE_MS = 24 * 3600 * 1000;
const PASSAGE_MS = 3600 * 1000;
/** Dernier passage réussi, en mémoire : après un redémarrage, un passage de plus ne coûte qu'une lecture. */
const clePassage = Symbol.for("studio-axion-ia.images-internet-passage");
type AvecPassage = typeof globalThis & { [clePassage]?: number };

const dossier = (videoId: Id) => `facecam/${videoId}/internet/`;
const cleBrute = (videoId: Id, id: string) => `${dossier(videoId)}${id}-brut`;
const cleFinale = (videoId: Id, id: string) => `${dossier(videoId)}${id}.jpg`;

function lireListe(video: Video | undefined | null): ImageInternet[] {
  const brut = (video?.entrees as Record<string, unknown> | undefined)?.[CHAMP];
  return Array.isArray(brut) ? (brut as ImageInternet[]).filter((i) => typeof i?.id === "string" && !!i.preuve) : [];
}

/** Lit la liste et l'écrit sous le verrou de la vidéo. */
async function modifier<T>(videoId: Id, f: (liste: ImageInternet[]) => Promise<{ liste: ImageInternet[]; rendu: T }>): Promise<T> {
  return sousVerrouVideo(videoId, async () => {
    const video = await depots().videos.obtenir(videoId);
    if (!video) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
    const { liste, rendu } = await f(lireListe(video));
    await depots().videos.modifier(videoId, { entrees: { ...(video.entrees ?? {}), [CHAMP]: liste } });
    return rendu;
  });
}

const remplacer = (videoId: Id, image: ImageInternet) =>
  modifier(videoId, async (liste) => ({ liste: liste.map((i) => (i.id === image.id ? image : i)), rendu: image }));

async function videoPermise(videoId: Id): Promise<Video> {
  await exigerSession();
  if (!(await lireReglageFacecam<boolean>("facecam.imagesInternet"))) throw new ErreurStudio("FONCTION_ETEINTE", "Les images d'internet ne sont pas activées.");
  const video = await depots().videos.obtenir(videoId);
  if (!video || video.corbeilleLe) throw new ErreurStudio("INTROUVABLE", "Vidéo introuvable.");
  if (video.formatId !== "facecam") throw new ErreurStudio("FORMAT", "Réservé aux vidéos face caméra.");
  return video;
}

/** Un mot de « vos mots » (X-36) ne sort jamais du serveur. */
async function contientUnMotPrive(mots: string): Promise<boolean> {
  const coller = (t: string) => ` ${t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const brut = await lireReglageFacecam<unknown>("facecam.vosMots.liste");
  const dite = coller(mots);
  return (Array.isArray(brut) ? brut : []).some((x) => {
    const mot = coller(String((x as { mot?: unknown })?.mot ?? ""));
    return mot.trim().length > 0 && dite.includes(mot);
  });
}

/** Efface le brut et la copie (effacer un objet absent ne fait rien). `false` : panne, à réessayer. */
async function effacerFichiers(videoId: Id, id: string, cles: string[] = [cleBrute(videoId, id), cleFinale(videoId, id)]): Promise<boolean> {
  try {
    const s = await fournisseur("stockage");
    for (const cle of cles) await s.supprimer?.(cle);
    return true;
  } catch {
    console.warn("[images-internet] un fichier n'a pas pu être effacé : nouvel essai plus tard.");
    return false;
  }
}

/** Fin sans image gardée : fichiers effacés ; `cle` reste tant que l'effacement n'a pas réussi. */
async function sansFichier(videoId: Id, image: ImageInternet, etat: "ecartee" | "refusee", raison?: RaisonEcart): Promise<ImageInternet> {
  const efface = await effacerFichiers(videoId, image.id);
  const suite: ImageInternet = { ...image, etat, ...(raison ? { raison } : {}) };
  if (efface) delete suite.cle;
  else suite.cle = cleFinale(videoId, image.id);
  return suite;
}

function typeImage(o: Uint8Array): string | null {
  const a = (debut: number, attendu: number[]) => attendu.every((v, i) => o[debut + i] === v);
  if (a(0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (a(0, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (a(0, [0x52, 0x49, 0x46, 0x46]) && a(8, [0x57, 0x45, 0x42, 0x50])) return "image/webp";
  return null;
}

const RAISONS: readonly RaisonEcart[] = ["licence", "credit-obligatoire", "adresse", "trop-lourde", "pas-une-image", "trop-petite", "visage", "panne"];

async function demandeControle(videoId: Id, id: string): Promise<DemandeFacecam> {
  const s = await fournisseur("stockage");
  if (!s.urlDepotDuree) throw new Error("Stockage sans dépôt signé.");
  const brut = cleBrute(videoId, id);
  const cle = cleFinale(videoId, id);
  return {
    idTravail: `img-${videoId}-${id}`.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 200),
    source: s.urlLectureDuree ? await s.urlLectureDuree(brut, DUREE_SIGNATURE_SEC) : await s.urlLecture(brut),
    depots: { image: await s.urlDepotDuree(cle, DUREE_SIGNATURE_SEC, "image/jpeg") },
    parametres: { etape: "controle-image", largeurMin: LARGEUR_MIN, cles: { image: cle } },
  };
}

/**
 * Ce que le contrôle rend : `{ ok, raison?, visages, largeur, hauteur, sha256 }`. Capacité absente, aligneur injoignable
 * ou réponse sans `ok` : l'image reste « controle », jamais « en-attente ».
 */
async function apresControle(videoId: Id, image: ImageInternet, etat: EtatTravailFacecam<"image">): Promise<ImageInternet> {
  if (etat.statut === "echec") {
    const { code, injoignable, travailInconnu, reessayable } = etat.erreur;
    if (code === "non-implemente" || injoignable || travailInconnu || reessayable) return image;
    return sansFichier(videoId, image, "ecartee", "panne");
  }
  if (etat.statut !== "termine") return image;
  const r = etat.resultat as unknown as { ok?: unknown; raison?: unknown; visages?: unknown; largeur?: unknown; hauteur?: unknown; sha256?: unknown };
  if (typeof r?.ok !== "boolean") return image;
  const visages = Number(r.visages);
  const largeur = Number(r.largeur) || image.largeur;
  const hauteur = Number(r.hauteur) || image.hauteur;
  if (r.ok && visages === 0 && largeur >= LARGEUR_MIN && typeof r.sha256 === "string" && /^[0-9a-f]{64}$/i.test(r.sha256)) {
    await effacerFichiers(videoId, image.id, [cleBrute(videoId, image.id)]);
    return { ...image, etat: "en-attente", cle: cleFinale(videoId, image.id), largeur, hauteur, preuve: { ...image.preuve, empreinte: r.sha256 } };
  }
  const raison = visages > 0 ? "visage" : largeur < LARGEUR_MIN ? "trop-petite" : (RAISONS.find((x) => x === r.raison) ?? "panne");
  return sansFichier(videoId, image, "ecartee", raison);
}

/** Télécharge, vérifie, dépose le brut et demande le contrôle. `null` : panne, la même image pourra être reproposée. */
async function preparer(videoId: Id, image: ImageInternet, c: CandidatImage): Promise<ImageInternet | null> {
  try {
    const octets = await lireImageSure(c.urlImage, { hotes: HOTES_IMAGES[c.source], plafondOctets: PLAFOND_OCTETS, delaiMs: DELAI_IMAGE_MS });
    const mime = typeImage(octets);
    if (!mime) return sansFichier(videoId, image, "ecartee", "pas-une-image");
    const s = await fournisseur("stockage");
    if (!s.urlDepotDuree) return null;
    const depot = await fetch(await s.urlDepotDuree(cleBrute(videoId, image.id), DUREE_SIGNATURE_SEC, mime), { method: "PUT", body: new Uint8Array(octets), headers: { "content-type": mime }, signal: AbortSignal.timeout(DELAI_IMAGE_MS) });
    if (!depot.ok) return null;
    const etat = await fournisseurFacecam({ reel: true }).soumettre("image", await demandeControle(videoId, image.id));
    return apresControle(videoId, image, etat);
  } catch (e) {
    if (e instanceof ErreurImage && e.raison !== "panne") return sansFichier(videoId, image, "ecartee", e.raison);
    return null;
  }
}

export async function chercherImages(videoId: Id, mots: string): Promise<{ etat: "controle" | "rien" | "echec"; images: ImageInternet[] }> {
  await videoPermise(videoId);
  const recherche = motsDeRecherche(mots);
  if (!recherche || (await contientUnMotPrive(recherche))) {
    throw new ErreurStudio("MOTS_REFUSES", "Un à cinq mots simples, sans numéro, adresse ni nom de votre liste.");
  }
  let panne = false;
  const candidats: CandidatImage[] = [];
  for (const banque of BANQUES_IMAGES) {
    if (!banqueOuverte(banque)) continue;
    try {
      candidats.push(...(await chercherImagesBanque(banque, recherche)));
    } catch {
      panne = true;
      console.warn(`[images-internet] ${banque} : recherche en panne.`);
    }
  }

  const images: ImageInternet[] = [];
  for (const c of candidats) {
    if (images.length >= PAR_RECHERCHE) break;
    const id = `${c.source}-${c.idExterne}`.replace(/[^A-Za-z0-9_-]/g, "-");
    const neuve: ImageInternet = {
      id,
      etat: "controle",
      largeur: c.largeur,
      hauteur: c.hauteur,
      preuve: { source: c.source, page: c.page, ...(c.auteur ? { auteur: c.auteur } : {}), licence: c.licence.type, adresseLicence: ADRESSE_LICENCE[c.source], conditionsLuesLe: CONDITIONS_LUES_LE[c.source], empreinte: "", recueLe: maintenant() },
    };
    // L'entrée est écrite AVANT tout fichier : une interruption ne laisse rien que l'effacement des 24 h ne voie.
    const inscrite = await modifier(videoId, async (liste) => {
      const oui = liste.length < ENTREES_MAX && !liste.some((i) => i.id === id);
      return { liste: oui ? [...liste, neuve] : liste, rendu: oui };
    });
    if (!inscrite) continue;
    const suite = await preparer(videoId, neuve, c);
    if (!suite) {
      panne = true;
      await effacerFichiers(videoId, id);
      await modifier(videoId, async (liste) => ({ liste: liste.filter((i) => i.id !== id), rendu: null }));
      continue;
    }
    await remplacer(videoId, suite);
    if (suite.etat !== "ecartee") images.push(suite);
    await journaliser("video", `Image d'internet (${c.source}) : ${suite.etat}${suite.raison ? ` (${suite.raison})` : ""}.`, { type: "video", id: videoId });
  }
  return { etat: images.length ? "controle" : panne ? "echec" : "rien", images };
}

export async function imagesDeLaVideo(videoId: Id): Promise<ImageInternet[]> {
  const video = await videoPermise(videoId);
  for (const image of lireListe(video).filter((i) => i.etat === "controle")) {
    try {
      const facecam = fournisseurFacecam({ reel: true });
      const demande = await demandeControle(videoId, image.id);
      let etat = await facecam.suivre("image", demande.idTravail);
      // Conteneur recréé sans ses travaux : resoumis sous le même identifiant.
      if (etat.statut === "echec" && etat.erreur.travailInconnu) etat = await facecam.soumettre("image", demande);
      const suite = await apresControle(videoId, image, etat);
      if (suite === image) continue;
      // Relu sous le verrou : l'effacement ou une réponse ont pu passer entre-temps.
      await modifier(videoId, async (liste) => ({ liste: liste.map((i) => (i.id === image.id && i.etat === "controle" ? suite : i)), rendu: null }));
    } catch {
      console.warn("[images-internet] contrôle non relu : nouvel essai au prochain passage.");
    }
  }
  return lireListe(await depots().videos.obtenir(videoId));
}

/** « oui » : l'image devient utilisable si sa preuve est complète. « non » : son fichier part tout de suite. */
export async function repondreImage(videoId: Id, imageId: string, reponse: "oui" | "non"): Promise<ImageInternet> {
  await videoPermise(videoId);
  return modifier(videoId, async (liste) => {
    const image = liste.find((i) => i.id === imageId);
    const permise = image && (image.etat === "en-attente" || (image.etat === "acceptee" && reponse === "non"));
    if (!image || !permise) throw new ErreurStudio("IMAGE_INDISPONIBLE", "Cette image n'attend pas de réponse.");
    const repondue: ImageInternet = { ...image, reponse: { oui: reponse === "oui", le: maintenant() } };
    const suite = reponse === "oui" ? { ...repondue, etat: "acceptee" as const } : await sansFichier(videoId, repondue, "refusee");
    return { liste: liste.map((i) => (i.id === imageId ? suite : i)), rendu: suite };
  });
}

/**
 * Toute image sans « oui » depuis 24 h perd son fichier ; l'entrée reste, pour ne plus la proposer. Hors session (boucle
 * de fond), même réglage éteint, une fois par heure au plus ; une panne est réessayée au tour suivant.
 */
export async function effacerImagesNonRetenues(): Promise<number> {
  const g = globalThis as AvecPassage;
  const heure = Date.parse(maintenant());
  const dernier = g[clePassage];
  if (dernier !== undefined && heure - dernier < PASSAGE_MS) return 0;
  const aFaire = (i: ImageInternet) =>
    i.etat === "controle" || i.etat === "en-attente" ? heure - Date.parse(i.preuve.recueLe) >= GARDE_MS : i.etat !== "acceptee" && !!i.cle;
  let effacees = 0;
  let panne = false;
  for (const video of await depots().videos.lister((v) => lireListe(v).some(aFaire))) {
    await modifier(video.id, async (liste) => {
      const suite: ImageInternet[] = [];
      for (const i of liste) {
        if (!aFaire(i)) {
          suite.push(i);
          continue;
        }
        const apres = await sansFichier(video.id, i, i.etat === "en-attente" || i.etat === "refusee" ? "refusee" : "ecartee", i.raison ?? (i.etat === "controle" ? "panne" : undefined));
        if (apres.cle) {
          panne = true;
          suite.push(i);
        } else {
          effacees++;
          suite.push(apres);
        }
      }
      return { liste: suite, rendu: null };
    });
  }
  if (!panne) g[clePassage] = heure;
  if (effacees) await journaliser("video", `Images d'internet non retenues effacées : ${effacees}.`);
  return effacees;
}

const DUREE_APERCU_SEC = 600;
export const PREFIXE_IMAGE = "internet-";

/**
 * Les seules images qu'une vidéo peut montrer : `imageUtilisable` SEULEMENT. Sans session (le montage tourne en fond).
 * Éteint : aucune lecture de la vidéo.
 */
export async function imagesAcceptees(videoId: Id): Promise<{ id: string; cle: string; largeur: number; hauteur: number }[]> {
  if (!(await lireReglageFacecam<boolean>("facecam.imagesInternet"))) return [];
  return lireListe(await depots().videos.obtenir(videoId))
    .filter(imageUtilisable)
    .map((i) => ({ id: `${PREFIXE_IMAGE}${i.id}`, cle: i.cle!, largeur: i.largeur, hauteur: i.hauteur }));
}

/** Ce que l'écran reçoit : jamais la clé de stockage ni l'empreinte. */
export interface VueImageInternet {
  id: string;
  etat: EtatImage;
  raison?: RaisonEcart;
  apercu?: string;
  source: string;
  page: string;
  auteur?: string;
  licence: string;
  adresseLicence: string;
}

export async function vueImages(videoId: Id): Promise<VueImageInternet[]> {
  const images = await imagesDeLaVideo(videoId);
  const s = await fournisseur("stockage");
  return Promise.all(
    images.map(async (i) => {
      const visible = (i.etat === "en-attente" || i.etat === "acceptee") && !!i.cle;
      const apercu = !visible ? undefined : s.urlLectureDuree ? await s.urlLectureDuree(i.cle!, DUREE_APERCU_SEC) : await s.urlLecture(i.cle!);
      const { source, page, auteur, licence, adresseLicence } = i.preuve;
      return { id: i.id, etat: i.etat, ...(i.raison ? { raison: i.raison } : {}), ...(apercu ? { apercu } : {}), source, page, ...(auteur ? { auteur } : {}), licence, adresseLicence };
    }),
  );
}
