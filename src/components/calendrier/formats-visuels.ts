/**
 * Formats AFFICHÉS du calendrier : ce que le propriétaire lit sur une carte (« Reel », « Carrousel », « Vidéo longue »…).
 * Module PUR, sans React : seul import, un type (effacé à la compilation). Une seule pastille de format par carte ;
 * le contenu qui BOUGE (vidéo, reel, short, infographie animée, story vidéo) se distingue d'une image fixe.
 */
import type { NomIcone } from "@/components/ui/Icone";
import type { FormatEditorial } from "@/domaine/calendrier/format-editorial";

export type FormatAffiche = "image" | "carrousel" | "infographie" | "infographie-animee" | "video" | "reel" | "short" | "video-longue" | "epingle" | "article" | "story";

export const FORMATS_AFFICHES: Readonly<Record<FormatAffiche, { libelle: string; icone: NomIcone; bouge: boolean }>> = {
  image: { libelle: "Image", icone: "image", bouge: false },
  carrousel: { libelle: "Carrousel", icone: "images", bouge: false },
  infographie: { libelle: "Infographie", icone: "resultats", bouge: false },
  "infographie-animee": { libelle: "Infographie animée", icone: "lecture", bouge: true },
  video: { libelle: "Vidéo", icone: "lecture", bouge: true },
  reel: { libelle: "Reel", icone: "lecture", bouge: true },
  short: { libelle: "Short", icone: "lecture", bouge: true },
  "video-longue": { libelle: "Vidéo longue", icone: "lecture", bouge: true },
  epingle: { libelle: "Épingle", icone: "signet", bouge: false },
  article: { libelle: "Article", icone: "document", bouge: false },
  story: { libelle: "Story", icone: "telephone", bouge: false },
};

/** Les formats dans l'ordre de la légende. */
export const ORDRE_FORMATS_AFFICHES = Object.keys(FORMATS_AFFICHES) as FormatAffiche[];

/** Le contenu bouge-t-il ? Une story est une image fixe, sauf story vidéo (`type` « video »). */
export function bouge(format: FormatAffiche, type?: string | null): boolean {
  return FORMATS_AFFICHES[format].bouge || (format === "story" && type === "video");
}

/** Icône d'un format ; une story vidéo prend la lecture. */
export function iconeFormat(format: FormatAffiche, type?: string | null): NomIcone {
  return format === "story" && type === "video" ? "lecture" : FORMATS_AFFICHES[format].icone;
}

/** Format affiché depuis le format éditorial (celui du bilan) : le réseau précise « Short » ou « Vidéo longue ». Inconnu : null (rien d'inventé). */
export function formatAfficheDepuisEditorial(f: FormatEditorial, reseau: string, type?: string | null): FormatAffiche | null {
  void type;
  switch (f) {
    case "post":
      return "image";
    case "epingle":
    case "carrousel":
    case "infographie":
    case "infographie-animee":
    case "story":
    case "reel":
    case "article":
      return f;
    case "video-courte":
      return reseau === "youtube-shorts" ? "short" : "video";
    case "video-longue":
      return reseau === "youtube" ? "video-longue" : "video";
    default:
      return null;
  }
}

/** Ce que le repli lit d'une carte. */
export interface EntreeFormatSimple {
  reseau: string;
  type: string;
  reel?: boolean;
  story?: boolean;
  animee?: boolean;
  article?: boolean;
}

/** Repli quand le format éditorial n'est pas connu : lit les marques et le type de la carte. « Reel » seulement sur Instagram et Facebook. */
export function formatAfficheSimple(e: EntreeFormatSimple): FormatAffiche {
  if (e.story) return "story";
  if (e.article) return "article";
  if (e.animee) return "infographie-animee";
  if (e.type === "video") {
    if (e.reel && (e.reseau === "instagram" || e.reseau === "facebook")) return "reel";
    if (e.reseau === "youtube-shorts") return "short";
    if (e.reseau === "youtube") return "video-longue";
    return "video";
  }
  if (e.type === "carrousel") return "carrousel";
  if (e.type === "infographie") return "infographie";
  if (e.type === "image" && e.reseau === "pinterest") return "epingle";
  return "image";
}

/** Nombre de visuels d'un carrousel : au moins 2, sinon null (rien d'inventé). */
export function nombreVisuels(e: { visuels?: number; media?: { pages?: readonly unknown[] } | null }): number | null {
  const n = typeof e.visuels === "number" ? e.visuels : e.media?.pages?.length;
  return typeof n === "number" && Number.isInteger(n) && n >= 2 ? n : null;
}
