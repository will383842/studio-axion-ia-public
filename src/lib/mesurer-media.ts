/**
 * Lot 2 · Mesures dans le navigateur (import manuel du calendrier).
 * Mesure un fichier déposé via les balises <img> et <video>, sans rien envoyer.
 * Règle : jamais d'exception ; une mesure absente est « inconnue » (champ omis).
 */

export interface MesureMedia {
  mime: string;
  taille: number;
  largeur?: number;
  hauteur?: number;
  dureeSec?: number;
  pages?: number;
}

/** Délai maximal d'une mesure, en millisecondes. */
export const DELAI_MESURE_MS = 10_000;

/** Qualité JPEG de la conversion PNG → JPEG. */
export const QUALITE_JPEG = 0.92;

type Dimensions = { largeur?: number; hauteur?: number; dureeSec?: number };

function nombreValide(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/** Mesure par balise ; résout `{}` en cas d'erreur ou de délai dépassé. */
function mesurerParBalise(
  url: string,
  type: "image" | "video",
  delaiMs: number,
): Promise<Dimensions> {
  return new Promise<Dimensions>((resolve) => {
    let termine = false;
    let element: (HTMLImageElement | HTMLVideoElement) | null = null;
    // Le minuteur ne se déclenche qu'après le retour de cette fonction : `finir` existe alors.
    const minuteur = setTimeout(() => finir({}), delaiMs);

    const finir = (mesure: Dimensions) => {
      if (termine) return;
      termine = true;
      clearTimeout(minuteur);
      try {
        if (element) {
          element.onload = null;
          element.onerror = null;
          if (type === "video") {
            const v = element as HTMLVideoElement;
            v.onloadedmetadata = null;
            v.removeAttribute?.("src");
            v.load?.();
          }
        }
      } catch {
        /* nettoyage au mieux */
      }
      resolve(mesure);
    };

    try {
      if (type === "image") {
        const img = new Image();
        element = img;
        img.onload = () => {
          const largeur = img.naturalWidth || img.width;
          const hauteur = img.naturalHeight || img.height;
          finir({
            ...(nombreValide(largeur) ? { largeur } : {}),
            ...(nombreValide(hauteur) ? { hauteur } : {}),
          });
        };
        img.onerror = () => finir({});
        img.src = url;
      } else {
        const video = document.createElement("video");
        element = video;
        video.preload = "metadata";
        video.muted = true;
        video.onloadedmetadata = () => {
          const { videoWidth: largeur, videoHeight: hauteur, duration } = video;
          finir({
            ...(nombreValide(largeur) ? { largeur } : {}),
            ...(nombreValide(hauteur) ? { hauteur } : {}),
            ...(nombreValide(duration) ? { dureeSec: duration } : {}),
          });
        };
        video.onerror = () => finir({});
        video.src = url;
      }
    } catch {
      finir({});
    }
  });
}

/** Au-delà, un PDF n'est pas lu en entier pour compter ses pages (mémoire du navigateur) : pages inconnues. */
export const PDF_LECTURE_MAX_OCTETS = 20 * 1024 * 1024;

/** Compte les pages d'un PDF (au mieux, par lecture des objets /Type /Page). Indicatif : jamais une raison de bloquer. */
async function compterPagesPdf(file: File): Promise<number | undefined> {
  if (typeof file.size === "number" && file.size > PDF_LECTURE_MAX_OCTETS) return undefined;
  try {
    const texte = await file.text();
    const n = (texte.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
    return n > 0 ? n : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Mesure un fichier. Ne lève jamais : toute mesure impossible est omise.
 * `delaiMs` ne sert qu'aux tests ; 10 s par défaut.
 */
export async function mesurer(
  file: File,
  delaiMs: number = DELAI_MESURE_MS,
): Promise<MesureMedia> {
  const mime = typeof file?.type === "string" ? file.type : "";
  const taille = typeof file?.size === "number" ? file.size : 0;
  const base: MesureMedia = { mime, taille };

  let url: string | null = null;
  try {
    if (mime === "application/pdf") {
      const pages = await compterPagesPdf(file);
      return pages !== undefined ? { ...base, pages } : base;
    }
    const type = mime.startsWith("image/")
      ? "image"
      : mime.startsWith("video/")
        ? "video"
        : null;
    if (!type) return base;
    url = URL.createObjectURL(file);
    const m = await mesurerParBalise(url, type, delaiMs);
    return { ...base, ...m };
  } catch {
    return base;
  } finally {
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* libération au mieux */
      }
    }
  }
}

/**
 * Convertit un PNG en JPEG par canvas (qualité 0,92, fond blanc pour la transparence).
 * Renvoie `null` si la conversion est impossible (jamais d'exception).
 */
export async function pngVersJpeg(
  file: File,
  delaiMs: number = DELAI_MESURE_MS,
): Promise<File | null> {
  let url: string | null = null;
  try {
    url = URL.createObjectURL(file);
    const img = await chargerImage(url, delaiMs);
    if (!img) return null;
    const largeur = img.naturalWidth || img.width;
    const hauteur = img.naturalHeight || img.height;
    if (!nombreValide(largeur) || !nombreValide(hauteur)) return null;
    const canvas = document.createElement("canvas");
    canvas.width = largeur;
    canvas.height = hauteur;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, largeur, hauteur);
    ctx.drawImage(img, 0, 0);
    // toBlob peut ne jamais rappeler (navigateur, mémoire) : délai de sécurité.
    const blob = await new Promise<Blob | null>((resolve) => {
      const minuteur = setTimeout(() => resolve(null), delaiMs);
      try {
        canvas.toBlob(
          (b) => {
            clearTimeout(minuteur);
            resolve(b);
          },
          "image/jpeg",
          QUALITE_JPEG,
        );
      } catch {
        clearTimeout(minuteur);
        resolve(null);
      }
    });
    if (!blob) return null;
    const nom = (file.name || "image").replace(/\.png$/i, "") + ".jpg";
    return new File([blob], nom, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return null;
  } finally {
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* libération au mieux */
      }
    }
  }
}

function chargerImage(url: string, delaiMs: number): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let termine = false;
    const img = new Image();
    const finir = (r: HTMLImageElement | null) => {
      if (termine) return;
      termine = true;
      clearTimeout(minuteur);
      img.onload = null;
      img.onerror = null;
      resolve(r);
    };
    const minuteur = setTimeout(() => finir(null), delaiMs);
    img.onload = () => finir(img);
    img.onerror = () => finir(null);
    img.src = url;
  });
}
