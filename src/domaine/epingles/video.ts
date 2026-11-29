/**
 * ÉPINGLE VIDÉO (V1b), PUR. Règles de l'amendement V1 de l'ADR-0015 : MP4, 9:16 à ± 1 %, largeur ≥ 1 080 px, 4 à 300 s,
 * 1 Go au plus. Aucun branchement ici : l'envoi refuse toujours la vidéo tant que les fiches suivantes ne sont pas fusionnées.
 */
export const EPINGLE_VIDEO_MIMES = ["video/mp4"] as const;

export const EPINGLE_VIDEO_LARGEUR_MIN = 1080;
export const EPINGLE_VIDEO_DUREE_MIN_SEC = 4;
export const EPINGLE_VIDEO_DUREE_MAX_SEC = 300;
export const EPINGLE_VIDEO_TAILLE_MAX = 1024 * 1024 * 1024;
export const EPINGLE_VIDEO_TOLERANCE_RATIO = 0.01;

export interface VideoEpingle {
  mime: string;
  largeur: number;
  hauteur: number;
  dureeSec: number;
  taille: number;
}

/** Raisons pour lesquelles la vidéo ne convient pas à une épingle ; liste vide = conforme. Ne lève jamais. */
export function raisonsVideoEpingle(v: VideoEpingle | null | undefined): string[] {
  if (!v) return ["vidéo : illisible ou absente"];
  const r: string[] = [];

  const mime = typeof v.mime === "string" ? v.mime.toLowerCase() : "";
  if (!(EPINGLE_VIDEO_MIMES as readonly string[]).includes(mime)) r.push("vidéo : format MP4 attendu");

  const dimensionsLisibles =
    Number.isFinite(v.largeur) && v.largeur > 0 && Number.isFinite(v.hauteur) && v.hauteur > 0;
  if (!dimensionsLisibles) {
    r.push("vidéo : dimensions illisibles");
  } else {
    const ecart = Math.abs(v.largeur / v.hauteur / (9 / 16) - 1);
    if (ecart > EPINGLE_VIDEO_TOLERANCE_RATIO) r.push(`vidéo : format 9:16 attendu (${v.largeur} × ${v.hauteur} reçu)`);
    if (v.largeur < EPINGLE_VIDEO_LARGEUR_MIN) r.push("vidéo : 1 080 px de large au moins");
  }

  if (!Number.isFinite(v.dureeSec) || v.dureeSec <= 0) {
    r.push("vidéo : durée illisible");
  } else if (v.dureeSec < EPINGLE_VIDEO_DUREE_MIN_SEC) {
    r.push("vidéo : 4 secondes au moins");
  } else if (v.dureeSec > EPINGLE_VIDEO_DUREE_MAX_SEC) {
    r.push("vidéo : 5 minutes au plus");
  }

  if (!Number.isFinite(v.taille) || v.taille <= 0) {
    r.push("vidéo : fichier vide");
  } else if (v.taille > EPINGLE_VIDEO_TAILLE_MAX) {
    r.push("vidéo : 1 Go au plus");
  }

  return r;
}

/** Vrai seulement si aucune raison ne s'oppose à la vidéo. */
export function videoEpingleValide(v: VideoEpingle | null | undefined): boolean {
  return raisonsVideoEpingle(v).length === 0;
}

/** Vérifie qu'une épingle porte exactement une image ou une vidéo, jamais de document ni plusieurs médias. */
export function exactementUnMedia(m: { images: number; videos: number; documents: number }): string | null {
  const uneImage = m.images === 1 && m.videos === 0 && m.documents === 0;
  const uneVideo = m.images === 0 && m.videos === 1 && m.documents === 0;
  return uneImage || uneVideo ? null : "une épingle porte exactement une image ou une vidéo (ni document, ni plusieurs médias)";
}
