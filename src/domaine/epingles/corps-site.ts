/**
 * St-2 · CORPS ENVOYÉ AU SITE (module PUR : aucun réseau, aucune écriture). Fabrique le corps du `POST /api/interne/epingles`
 * et du `DELETE` du contrat de réception du site (`src/server/epingles/contrat.ts`, dépôt axion-ia, plan § 2.2) et refuse AVANT
 * l'envoi ce que le site refuserait en 422 : bornes des textes, mots de la liste partagée § 2.7 ET prix sur l'alt, la légende,
 * le titre et le texte de l'infographie, ratio et largeur de l'image, hôte du relais.
 *
 * Le crédit (« Axion IA SAS », ou « Williams Jullin / Axion IA SAS ») n'est PAS dans le corps : le site le pose lui-même.
 * La source `photo-williams` part donc en `{ genre: "maison" }` avec `personne: "williams"` (jamais d'image ni d'URL de portrait ici).
 */
import { motsInterditsSite } from "@/domaine/mots-interdits-envoi";
import { cheminDansLaListe, type Personne, type SourceImage } from "./eligible-site";
import { contientPrix } from "./prix";
import { cibleSecteurPrestationVide } from "./redirections-site";
import { motifsPhotoSource, motifsPhotoTexte } from "./photo";

export const VERSION_CONTRAT_SITE = 1 as const;
export const HOTE_RELAIS_STUDIO = "studio.axion-ia.com";
export const PREFIXE_RELAIS_STUDIO = "/api/medias-publics/";
export const HOTES_LIEN_SITE: readonly string[] = ["axion-ia.com", "www.axion-ia.com"];
export const TAILLE_MAX_IMAGE_OCTETS = 20 * 1024 * 1024;
export const LARGEUR_MIN_EPINGLE = 1000;
export const MIMES_IMAGE = ["image/png", "image/jpeg"] as const;
export type MimeImage = (typeof MIMES_IMAGE)[number];

export interface ImageEnvoi {
  /** Fichier du Studio dont le relais fabrique l'adresse (jamais envoyé au site). */
  fichierId: string;
  sha256: string;
  largeur: number;
  hauteur: number;
  mime: MimeImage;
  taille: number;
}

/** Ce que le Studio sait d'une épingle à envoyer. */
export interface EntreeEnvoiEpingle {
  visuelId: string;
  index: number;
  /** Le lien tel qu'il est chez Zernio (plan § 2.6). */
  lienZernio: string;
  image: ImageEnvoi;
  source: SourceImage;
  personne: Personne;
  texteAlternatif: string;
  legende: string;
  texteInfographie?: string | null;
  titre: string;
  nomFichier: string;
  /** ISO 8601 (UTC). */
  creeLe: string;
}

export type SourceCorps = { genre: "maison" } | { genre: "tiers"; photographe: string; urlPhoto: string; licence: "unsplash" };

export interface CorpsEpingleEnvoi {
  version: typeof VERSION_CONTRAT_SITE;
  type: "epingle";
  visuelId: string;
  index: number;
  chemin: string;
  lienZernio: string;
  image: { url: string; sha256: string; largeur: number; hauteur: number; mime: MimeImage; taille: number };
  source: SourceCorps;
  personne: Personne;
  texteAlternatif: string;
  legende: string;
  texteInfographie?: string | null;
  titre: string;
  nomFichier: string;
  creeLe: string;
}

export interface CorpsRetraitEnvoi {
  version: typeof VERSION_CONTRAT_SITE;
  visuelId: string;
  index?: number;
}

export type Construit<T> = { ok: true; corps: T } | { ok: false; motifs: string[] };

const RE_VISUEL_ID = /^vis_[A-Za-z0-9_-]{1,59}$/;
const RE_NOM_FICHIER = /^[a-z0-9-]{3,80}$/;
const RE_DATE_DANS_NOM = /(?:^|-)(?:20\d{2}-?\d{2}(?:-?\d{2})?|\d{8})(?:-|$)/;
const RE_SANS_CONTROLE = /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]*$/;
const RE_SHA256 = /^[0-9a-f]{64}$/;

/** Chemin de page d'un lien du site : pathname sans `/` final, ou `null` (hors site, http, identifiants, port, ancre, paramètre autre que `utm_*`). */
export function cheminSiteDuLien(lien: string): { chemin: string; cheminDuLien: string } | null {
  let u: URL;
  try {
    u = new URL(lien.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !HOTES_LIEN_SITE.includes(u.hostname) || u.username || u.password || u.port || u.hash) return null;
  for (const cle of u.searchParams.keys()) if (!/^utm_[a-z0-9_]+$/i.test(cle)) return null;
  const cheminDuLien = u.pathname.length > 1 ? u.pathname.replace(/\/$/, "") : u.pathname;
  return { chemin: cibleSecteurPrestationVide(cheminDuLien) ?? cheminDuLien, cheminDuLien };
}

export function urlRelaisValide(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === HOTE_RELAIS_STUDIO && !u.port && !u.username && !u.password && u.pathname.startsWith(PREFIXE_RELAIS_STUDIO) && url.length <= 2000;
  } catch {
    return false;
  }
}

function sourceDuCorps(source: SourceImage): SourceCorps {
  if (typeof source === "object") return { genre: "tiers", photographe: source.photographe.trim(), urlPhoto: source.urlPhoto.trim(), licence: source.licence };
  return { genre: "maison" }; // « maison » et « photo-williams » : la personne est dite à part.
}

/** Texte contrôlé : bornes, caractères de contrôle, mots de la liste partagée, prix. Rend les motifs (préfixés par le nom du champ). */
function controlerTexte(nom: string, valeur: string | null | undefined, min: number, max: number, chemin: string | undefined): string[] {
  const motifs: string[] = [];
  const v = valeur ?? "";
  if (v.length < min || v.length > max) motifs.push(`${nom} : de ${min} à ${max} caractères (${v.length})`);
  if (!RE_SANS_CONTROLE.test(v)) motifs.push(`${nom} : caractère de contrôle interdit`);
  if (v) {
    if (contientPrix(v)) motifs.push(`${nom} : prix interdit`);
    const interdits = motsInterditsSite(v, chemin);
    if (interdits.length > 0) motifs.push(`${nom} : texte interdit sur le site (${interdits.join(", ")})`);
  }
  return motifs;
}

export function construireCorpsEpingle(e: EntreeEnvoiEpingle, urlImage: string): Construit<CorpsEpingleEnvoi> {
  const motifs: string[] = [];
  if (!RE_VISUEL_ID.test(e.visuelId)) motifs.push("visuelId : vis_ suivi de 1 à 59 caractères [A-Za-z0-9_-]");
  if (!Number.isInteger(e.index) || e.index !== 0) motifs.push("index : 0 pour une épingle");

  const lien = cheminSiteDuLien(e.lienZernio);
  let chemin: string | undefined;
  if (!lien) motifs.push("lien hors du site (https://axion-ia.com attendu, sans ancre ni paramètre autre que utm_*)");
  else if (!cheminDansLaListe(lien.chemin)) motifs.push(`page sans emplacement : ${lien.chemin}`);
  else chemin = lien.chemin;
  if (e.lienZernio.length > 1000) motifs.push("lienZernio : 1000 caractères au plus");

  motifs.push(...controlerTexte("texteAlternatif", e.texteAlternatif, 80, 500, chemin));
  motifs.push(...controlerTexte("legende", e.legende, 10, 160, chemin));
  motifs.push(...controlerTexte("titre", e.titre, 1, 160, chemin));
  motifs.push(...controlerTexte("texteInfographie", e.texteInfographie, 0, 2000, chemin));

  if (!RE_NOM_FICHIER.test(e.nomFichier) || e.nomFichier.includes("axion") || RE_DATE_DANS_NOM.test(e.nomFichier)) motifs.push("nomFichier : 3 à 80 caractères [a-z0-9-], sans « axion » ni date");
  if (Number.isNaN(Date.parse(e.creeLe))) motifs.push("creeLe : date ISO 8601 attendue");

  const im = e.image;
  if (!RE_SHA256.test(im.sha256)) motifs.push("image : sha256 de 64 caractères hexadécimaux minuscules");
  if (!(MIMES_IMAGE as readonly string[]).includes(im.mime)) motifs.push("image : mime PNG ou JPEG seulement");
  if (!Number.isInteger(im.taille) || im.taille <= 0 || im.taille > TAILLE_MAX_IMAGE_OCTETS) motifs.push("image : taille de 1 octet à 20 Mo");
  if (!Number.isInteger(im.largeur) || !Number.isInteger(im.hauteur) || im.largeur <= 0 || im.hauteur <= 0 || im.largeur > 10000 || im.hauteur > 10000) motifs.push("image : dimensions invalides");
  else {
    if (im.largeur < LARGEUR_MIN_EPINGLE) motifs.push(`image : largeur minimale ${LARGEUR_MIN_EPINGLE}`);
    if (Math.abs(im.largeur / im.hauteur / (2 / 3) - 1) > 0.01) motifs.push("image : ratio 2:3 attendu (à 1 % près)");
  }
  if (!urlRelaisValide(urlImage)) motifs.push("image : adresse du relais du Studio seulement (https, hôte et préfixe figés)");

  motifs.push(...motifsPhotoSource(e.source, e.personne), ...motifsPhotoTexte({ titres: [e.titre, e.legende], alt: e.texteAlternatif }));
  if (typeof e.source === "object") {
    if (!e.source.photographe?.trim() || !/^https:\/\/\S+$/i.test(e.source.urlPhoto?.trim() ?? "") || e.source.licence !== "unsplash") motifs.push("source : photographe, URL https et licence « unsplash » obligatoires");
    if (e.personne === "williams") motifs.push("source : fond de tiers et personne « williams » incompatibles");
  }
  if (e.source === "photo-williams" && e.personne !== "williams") motifs.push("personne : « williams » attendu pour la photo de Williams");
  if (e.personne === "williams" && e.source !== "photo-williams" && typeof e.source !== "object") motifs.push("personne : « williams » demande la source « photo-williams »");
  if (e.personne !== "williams" && e.personne !== "aucune") motifs.push("personne : « aucune » ou « williams »");

  if (motifs.length > 0 || !chemin) return { ok: false, motifs };
  return {
    ok: true,
    corps: {
      version: VERSION_CONTRAT_SITE,
      type: "epingle",
      visuelId: e.visuelId,
      index: e.index,
      chemin,
      lienZernio: e.lienZernio.trim(),
      image: { url: urlImage, sha256: im.sha256, largeur: im.largeur, hauteur: im.hauteur, mime: im.mime, taille: im.taille },
      source: sourceDuCorps(e.source),
      personne: e.personne,
      texteAlternatif: e.texteAlternatif,
      legende: e.legende,
      ...(e.texteInfographie ? { texteInfographie: e.texteInfographie } : {}),
      titre: e.titre,
      nomFichier: e.nomFichier,
      creeLe: new Date(e.creeLe).toISOString(),
    },
  };
}

export function construireCorpsRetrait(visuelId: string, index?: number): Construit<CorpsRetraitEnvoi> {
  const motifs: string[] = [];
  if (!RE_VISUEL_ID.test(visuelId)) motifs.push("visuelId : vis_ suivi de 1 à 59 caractères [A-Za-z0-9_-]");
  if (index !== undefined && (!Number.isInteger(index) || index < 0 || index > 9)) motifs.push("index : de 0 à 9");
  if (motifs.length > 0) return { ok: false, motifs };
  return { ok: true, corps: { version: VERSION_CONTRAT_SITE, visuelId, ...(index === undefined ? {} : { index }) } };
}
