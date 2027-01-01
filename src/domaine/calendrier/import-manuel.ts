/**
 * Import manuel dans le calendrier, lot 1 : règles pures par type de contenu et par réseau.
 * Aucune lecture de fichier, aucune horloge. Le tableau FAISABLE est l'unique source (audit CAL-IMPORT-MANUEL, tableau 2.2).
 */
import type { IdReseau } from "@/domaine/types";
import { IMAGES_MAX, REEL_FACEBOOK_DUREE_SEC, premierCommentaireTransmissibleZernio } from "@/fournisseurs/publication/zernio-corps";
import { ratioDe, typeDuMime, verifierFormatImport } from "@/domaine/calendrier/formats-media";
import { nomDuReseau } from "@/reseaux/hors-video";

export type TypeImport = "image" | "carrousel" | "carrousel-pdf" | "video";
export type FormatImport = "fil" | "reel" | "short" | "story";

export interface MesureFichier {
  mime: string;
  taille: number;
  largeur?: number;
  hauteur?: number;
  dureeSec?: number;
}

export type Faisabilite = { ok: true } | { ok: false; raison: string };

const RESEAUX: readonly IdReseau[] = ["linkedin", "instagram", "facebook", "tiktok", "pinterest", "youtube"];
const cle = (t: TypeImport, f: FormatImport) => `${t}/${f}`;

/** Réseaux possibles par (type, format). Tout ce qui n'est pas listé est refusé. */
const FAISABLE: Readonly<Record<string, readonly IdReseau[]>> = {
  [cle("image", "fil")]: ["linkedin", "instagram", "facebook", "pinterest"],
  [cle("image", "story")]: ["instagram", "facebook"],
  [cle("carrousel", "fil")]: ["linkedin", "instagram", "facebook"],
  [cle("carrousel-pdf", "fil")]: ["linkedin"],
  [cle("video", "fil")]: ["linkedin", "instagram", "facebook", "tiktok", "pinterest"],
  [cle("video", "reel")]: ["instagram", "facebook"],
  [cle("video", "short")]: ["youtube"],
  [cle("video", "story")]: ["instagram", "facebook"],
};

/** Raisons précises pour les cases refusées connues ; sinon raison générique. */
function raisonRefus(type: TypeImport, format: FormatImport, reseau: IdReseau): string {
  const nom = nomDuReseau(reseau);
  if (!FAISABLE[cle(type, format)]) return "Ce format ne va pas avec ce type de contenu.";
  if (type === "carrousel-pdf" && (reseau === "instagram" || reseau === "facebook")) return `${nom} veut des images : déposez les pages en JPG.`;
  if ((type === "image" || type === "carrousel") && format === "fil" && reseau === "tiktok") return "TikTok : vidéo seulement (ni photo ni carrousel).";
  if (type === "video" && format === "fil" && (reseau === "youtube" || reseau === "youtube-shorts")) return "YouTube : seulement les Shorts (vertical, 3 minutes au plus) pour l'instant.";
  if (reseau === "youtube" || reseau === "youtube-shorts") return type === "video" ? "YouTube : seulement les Shorts pour l'instant." : "YouTube n'accepte que des vidéos.";
  if (type === "carrousel" && reseau === "pinterest") return "Pinterest : une image par épingle.";
  if (format === "story") return `Les stories ne sont possibles que sur Instagram et Facebook (pas sur ${nom}).`;
  if (format === "reel") return `Les Reels ne sont possibles que sur Instagram et Facebook (pas sur ${nom}).`;
  if (format === "short") return "Les Shorts ne sont possibles que sur YouTube.";
  return `${nom} n'accepte pas ce type de contenu pour l'instant.`;
}

export function faisabilite(type: TypeImport, format: FormatImport, reseau: IdReseau): Faisabilite {
  const r: IdReseau = reseau === "youtube-shorts" ? "youtube" : reseau;
  if (FAISABLE[cle(type, format)]?.includes(r)) return { ok: true };
  return { ok: false, raison: raisonRefus(type, format, reseau) };
}

/** Type de contenu d'après les fichiers déposés ; null si le mélange n'a pas de sens. */
export function deviner(fichiers: readonly { mime: string }[]): TypeImport | null {
  if (fichiers.length === 0) return null;
  const types = fichiers.map((f) => typeDuMime(f.mime));
  if (types.some((t) => t === null)) return null;
  if (fichiers.length === 1) return types[0] === "video" ? "video" : types[0] === "pdf" ? "carrousel-pdf" : "image";
  return types.every((t) => t === "image") ? "carrousel" : null;
}

const SEC_STORY = { min: 1, max: 120 } as const;
const SEC_SHORT_MAX = 180;

/** Formats que le fichier permet pour un réseau, d'après ses mesures. « fil » est toujours possible.
 * Reel : 3 à 60 s sur Facebook seulement ; la durée d'un Reel Instagram n'est pas contrôlée. */
export function formatsPossibles(type: TypeImport, mesures: MesureFichier | undefined, reseau: IdReseau): FormatImport[] {
  const res: FormatImport[] = ["fil"];
  if (!mesures || (type !== "image" && type !== "video")) return res;
  const vertical = ratioDe(mesures.largeur, mesures.hauteur) === "9:16";
  if (!vertical) return res;
  if (type === "image") return [...res, "story"];
  const d = mesures.dureeSec;
  if (d === undefined) return res;
  const reelOk = reseau === "facebook" ? d >= REEL_FACEBOOK_DUREE_SEC.min && d <= REEL_FACEBOOK_DUREE_SEC.max : reseau === "instagram" && d > 0;
  if (reelOk) res.push("reel");
  if (d > 0 && d <= SEC_SHORT_MAX) res.push("short");
  if (d >= SEC_STORY.min && d <= SEC_STORY.max) res.push("story");
  return res;
}

/** Premier commentaire transmis : seulement LinkedIn, Instagram, Facebook, jamais pour une story. */
export function premierCommentairePermis(reseau: IdReseau, format: FormatImport): boolean {
  return format !== "story" && premierCommentaireTransmissibleZernio(reseau);
}

export type ControleMedias = { ok: true; aConvertir: boolean } | { ok: false; raisons: string[] };

const RATIO_IG = { min: 4 / 5, max: 1.91 } as const;

/** Contrôle des fichiers pour un réseau et un format : une raison courte par écart. */
export function controlerMedias(reseau: IdReseau, format: FormatImport, mesures: readonly MesureFichier[]): ControleMedias {
  const type = deviner(mesures);
  if (!type) return { ok: false, raisons: [mesures.length === 0 ? "Aucun fichier déposé." : "Ces fichiers ne vont pas ensemble."] };
  const f = faisabilite(type, format, reseau);
  if (!f.ok) return { ok: false, raisons: [f.raison] };
  const nom = nomDuReseau(reseau);
  const raisons: string[] = [];
  let aConvertir = false;
  if (type === "carrousel") {
    const max = IMAGES_MAX[reseau] ?? 1;
    if (mesures.length > max) raisons.push(`${nom} accepte ${max} images au plus (vous en avez ${mesures.length}).`);
  }
  const vertical = format !== "fil" || (reseau === "pinterest" && type === "video");
  const bornes = format === "reel" ? (reseau === "facebook" ? REEL_FACEBOOK_DUREE_SEC : undefined) : format === "story" ? (reseau === "instagram" ? { min: 3, max: 60 } : SEC_STORY) : undefined;
  mesures.forEach((m, i) => {
    const pre = mesures.length > 1 ? `Fichier ${i + 1} : ` : "";
    const v = verifierFormatImport(reseau, { mime: m.mime, taille: m.taille }, format);
    if (!v.ok) raisons.push(pre + v.raison);
    else if (v.aConvertir) aConvertir = true;
    if (type === "carrousel-pdf") return;
    const r = ratioDe(m.largeur, m.hauteur);
    if (vertical && type !== "carrousel") {
      if (!r) raisons.push(`${pre}Les dimensions n'ont pas pu être lues.`);
      else if (r !== "9:16") raisons.push(reseau === "pinterest" && type === "video" ? "Pinterest : la vidéo doit être verticale (9:16)" : `${pre}Il faut un format vertical 9:16.`);
    } else if (reseau === "instagram" && type !== "video") {
      if (!m.largeur || !m.hauteur) raisons.push(`${pre}Les dimensions n'ont pas pu être lues.`);
      else if (m.largeur / m.hauteur < RATIO_IG.min || m.largeur / m.hauteur > RATIO_IG.max) raisons.push(`${pre}Instagram veut un format entre 4:5 et 1,91:1.`);
    }
    if (type !== "video") return;
    const d = m.dureeSec;
    const min = bornes?.min;
    const max = format === "short" ? SEC_SHORT_MAX : bornes?.max;
    if (max === undefined) return;
    if (d === undefined) raisons.push(`${pre}La durée n'a pas pu être lue.`);
    else if (d > max) raisons.push(`${pre}Vidéo trop longue : ${max} secondes au plus.`);
    else if (min !== undefined && d < min) raisons.push(`${pre}Vidéo trop courte : ${min} secondes au moins.`);
  });
  return raisons.length ? { ok: false, raisons } : { ok: true, aConvertir };
}

export { RESEAUX as RESEAUX_IMPORT };
