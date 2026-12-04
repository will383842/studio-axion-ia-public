/**
 * CAL-25 : contrôle du format d'un média déposé à la main, réseau par réseau. Fonctions pures, aucune lecture de fichier.
 * Les plafonds sont prudents (à reconfirmer avec les aides officielles de chaque réseau) ; ils vivent ici, à un seul endroit.
 * Un format refusé n'empêche jamais l'ajout : l'appelant garde la publication en brouillon et affiche la raison.
 */
import type { IdReseau, Ratio } from "@/domaine/types";
import { nomDuReseau } from "@/reseaux/hors-video";

export type TypeMedia = "video" | "image" | "pdf";
const Mo = 1024 * 1024;
const Go = 1024 * Mo;

export interface RegleType {
  mimes: readonly string[];
  /** Octets, limite incluse. */
  tailleMax: number;
  /** Secondes, limite incluse (vidéo seulement). */
  dureeMaxSec?: number;
}
export type LimitesReseau = Partial<Record<TypeMedia, RegleType>>;

const VIDEO_MP4 = ["video/mp4"] as const;
const IMAGE_JPG_PNG = ["image/jpeg", "image/png"] as const;

export const LIMITES_FORMAT: Record<IdReseau, LimitesReseau> = {
  linkedin: { video: { mimes: VIDEO_MP4, tailleMax: 5 * Go }, image: { mimes: IMAGE_JPG_PNG, tailleMax: 10 * Mo }, pdf: { mimes: ["application/pdf"], tailleMax: 100 * Mo } },
  instagram: { video: { mimes: VIDEO_MP4, tailleMax: 1 * Go }, image: { mimes: ["image/jpeg"], tailleMax: 8 * Mo } },
  facebook: { video: { mimes: VIDEO_MP4, tailleMax: 4 * Go }, image: { mimes: IMAGE_JPG_PNG, tailleMax: 10 * Mo } },
  tiktok: { video: { mimes: VIDEO_MP4, tailleMax: 4 * Go } },
  youtube: { video: { mimes: VIDEO_MP4, tailleMax: 4 * Go } },
  "youtube-shorts": { video: { mimes: VIDEO_MP4, tailleMax: 4 * Go, dureeMaxSec: 180 } },
  // Pinterest : une épingle = une image (ADR-0015 D10), jamais de vidéo.
  pinterest: { image: { mimes: ["image/jpeg", "image/png", "image/webp"], tailleMax: 20 * Mo } },
};

const NOM_TYPE: Record<TypeMedia, string> = { video: "la vidéo", image: "l'image", pdf: "le PDF" };

export interface MediaDecrit {
  mime: string;
  taille: number;
  dureeSec?: number;
}
export type ResultatFormat = { ok: true; type: TypeMedia } | { ok: false; raison: string };

/** Type de média d'un type MIME ; null si ce n'est ni une vidéo, ni une image, ni un PDF. */
export function typeDuMime(mime: string): TypeMedia | null {
  const m = (mime ?? "").toLowerCase();
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("image/")) return "image";
  if (m === "application/pdf") return "pdf";
  return null;
}

function libelleTaille(octets: number): string {
  return octets >= Go ? `${Math.round((octets / Go) * 10) / 10} Go`.replace(".", ",") : `${Math.round(octets / Mo)} Mo`;
}

export function verifierFormat(reseau: IdReseau, media: MediaDecrit): ResultatFormat {
  const nom = nomDuReseau(reseau);
  const type = typeDuMime(media.mime);
  if (!type) return { ok: false, raison: "Ce fichier n'est ni une vidéo, ni une image, ni un PDF : le format n'est pas reconnu." };
  if (!Number.isFinite(media.taille) || media.taille <= 0) return { ok: false, raison: "Ce fichier semble vide : il n'a pas été reçu en entier." };
  const regle = LIMITES_FORMAT[reseau]?.[type];
  if (!regle) return { ok: false, raison: `${nom} n'accepte pas ${NOM_TYPE[type]} : choisissez un autre type de fichier ou un autre réseau.` };
  if (!regle.mimes.includes(media.mime.toLowerCase())) {
    const attendus = regle.mimes.map((x) => x.split("/")[1].toUpperCase().replace("JPEG", "JPG")).join(" ou ");
    return { ok: false, raison: `${nom} n'accepte pas ce format de fichier (${media.mime}) : convertissez-le en ${attendus}.` };
  }
  if (media.taille > regle.tailleMax) return { ok: false, raison: `Ce fichier est trop lourd pour ${nom} : ${libelleTaille(regle.tailleMax)} au plus.` };
  if (regle.dureeMaxSec !== undefined && media.dureeSec !== undefined && media.dureeSec > regle.dureeMaxSec) {
    return { ok: false, raison: `Cette vidéo est trop longue pour ${nom} : ${regle.dureeMaxSec} secondes au plus.` };
  }
  return { ok: true, type };
}

/** Ratio le plus proche parmi les quatre connus ; null si une dimension manque, est nulle ou n'est pas un nombre. */
export function ratioDe(largeur?: number, hauteur?: number): Ratio | null {
  if (!largeur || !hauteur || !Number.isFinite(largeur) || !Number.isFinite(hauteur) || largeur <= 0 || hauteur <= 0) return null;
  const r = largeur / hauteur;
  const candidats: [Ratio, number][] = [["9:16", 9 / 16], ["4:5", 4 / 5], ["1:1", 1], ["16:9", 16 / 9]];
  return candidats.reduce((a, b) => (Math.abs(Math.log(b[1] / r)) < Math.abs(Math.log(a[1] / r)) ? b : a))[0];
}

/* --- Import manuel (lot 1) : cas particuliers, sans toucher à LIMITES_FORMAT ------------------------------------- */

/** Épingle vidéo Pinterest : MP4, 1 Go au plus (ratio 9:16 contrôlé par l'import). Règles propres, indépendantes de TikTok. */
export const LIMITE_EPINGLE_VIDEO: RegleType = { mimes: VIDEO_MP4, tailleMax: 1 * Go };
/** Story vidéo Instagram et Facebook : le MOV est aussi accepté. */
export const MIMES_STORY_VIDEO: readonly string[] = ["video/mp4", "video/quicktime"];

export type ResultatFormatImport = { ok: true; type: TypeMedia; aConvertir?: true } | { ok: false; raison: string };

/**
 * Comme verifierFormat, avec les cas de l'import manuel : PNG sur Instagram = « à convertir » (pas refusé),
 * vidéo d'épingle Pinterest, MOV pour une story. `format` : fil, reel, short ou story.
 */
export function verifierFormatImport(reseau: IdReseau, media: MediaDecrit, format: "fil" | "reel" | "short" | "story"): ResultatFormatImport {
  const mime = (media.mime ?? "").toLowerCase();
  const type = typeDuMime(mime);
  if (type === "image" && reseau === "instagram" && mime === "image/png" && Number.isFinite(media.taille) && media.taille > 0) {
    const v = verifierFormat(reseau, { ...media, mime: "image/jpeg" });
    return v.ok ? { ok: true, type, aConvertir: true } : v;
  }
  if (type === "video" && reseau === "pinterest") {
    const nom = nomDuReseau(reseau);
    if (!Number.isFinite(media.taille) || media.taille <= 0) return { ok: false, raison: "Ce fichier semble vide : il n'a pas été reçu en entier." };
    if (!LIMITE_EPINGLE_VIDEO.mimes.includes(mime)) {
      const attendus = LIMITE_EPINGLE_VIDEO.mimes.map((x) => x.split("/")[1].toUpperCase()).join(" ou ");
      return { ok: false, raison: `${nom} n'accepte pas ce format de fichier (${media.mime}) : convertissez-le en ${attendus}.` };
    }
    if (media.taille > LIMITE_EPINGLE_VIDEO.tailleMax) return { ok: false, raison: `Cette vidéo est trop lourde pour ${nomDuReseau(reseau)} : ${libelleTaille(LIMITE_EPINGLE_VIDEO.tailleMax)} au plus.` };
    return { ok: true, type };
  }
  if (type === "video" && format === "story" && (reseau === "instagram" || reseau === "facebook") && mime === "video/quicktime") {
    const v = verifierFormat(reseau, { ...media, mime: "video/mp4" });
    return v.ok ? { ok: true, type } : v;
  }
  if (type === "video" && format === "short" && (reseau === "youtube" || reseau === "youtube-shorts")) return verifierFormat("youtube-shorts", media);
  return verifierFormat(reseau, media);
}
