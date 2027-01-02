/**
 * Fiche X-25a : recherche d'IMAGES dans les deux banques gratuites (les recherches de `pexels.ts` et `pixabay.ts` ne
 * rendent que des vidéos). Seuls les mots de recherche sortent du serveur.
 *
 * Une banque dont les conditions n'ont pas été lues à la source (`CONDITIONS_LUES_LE` vide) n'est PAS interrogée.
 * La réponse d'une même recherche est gardée 24 h en mémoire.
 */
import type { Licence } from "@/domaine/types";
import { ErreurIllustration } from "./depot";
import { LICENCE_PEXELS } from "./pexels";
import { LICENCE_PIXABAY } from "./pixabay";

export type BanqueImages = "pexels" | "pixabay";
export const BANQUES_IMAGES: readonly BanqueImages[] = ["pexels", "pixabay"];

/** Date de la lecture À LA MAIN des conditions de chaque banque (AAAA-MM-JJ). Vide : banque fermée. */
export const CONDITIONS_LUES_LE: Record<BanqueImages, string> = { pexels: "", pixabay: "" };

export const ADRESSE_LICENCE: Record<BanqueImages, string> = {
  pexels: "https://www.pexels.com/license/",
  pixabay: "https://pixabay.com/service/license-summary/",
};

/** Hôtes des images renvoyées par les banques. */
export const HOTES_IMAGES: Record<BanqueImages, readonly string[]> = {
  pexels: ["images.pexels.com"],
  pixabay: ["pixabay.com", "cdn.pixabay.com"],
};

export const LARGEUR_MIN = 1280;

export interface CandidatImage {
  idExterne: string;
  source: BanqueImages;
  urlImage: string;
  largeur: number;
  hauteur: number;
  licence: Licence;
  page: string;
  auteur?: string;
}

/** Licence connue, usage commercial permis, aucun crédit à afficher. */
export function licenceAcceptee(l: Licence | undefined): boolean {
  return l?.type === "libre" && l.usageCommercial === true && !l.creditObligatoire;
}

const retenue = (c: CandidatImage) => !!c.urlImage && !!c.page && licenceAcceptee(c.licence) && c.largeur >= LARGEUR_MIN && c.largeur >= c.hauteur;
const liste = <T>(v: unknown): Partial<T>[] => (Array.isArray(v) ? (v as Partial<T>[]).filter((x) => !!x) : []);

interface PhotoPexels {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  src: { large2x?: string };
}

export function lireImagesPexels(json: unknown): CandidatImage[] {
  return liste<PhotoPexels>((json as { photos?: unknown } | null)?.photos)
    .map((p) => ({ idExterne: String(p.id), source: "pexels" as const, urlImage: p.src?.large2x ?? "", largeur: Number(p.width), hauteur: Number(p.height), licence: LICENCE_PEXELS, page: p.url ?? "", ...(p.photographer ? { auteur: p.photographer } : {}) }))
    .filter(retenue);
}

interface PhotoPixabay {
  id: number;
  imageWidth: number;
  imageHeight: number;
  pageURL: string;
  user: string;
  largeImageURL: string;
}

export function lireImagesPixabay(json: unknown): CandidatImage[] {
  return liste<PhotoPixabay>((json as { hits?: unknown } | null)?.hits)
    .map((h) => ({ idExterne: String(h.id), source: "pixabay" as const, urlImage: h.largeImageURL ?? "", largeur: Number(h.imageWidth), hauteur: Number(h.imageHeight), licence: LICENCE_PIXABAY, page: h.pageURL ?? "", ...(h.user ? { auteur: h.user } : {}) }))
    .filter(retenue);
}

const cleDe = (banque: BanqueImages, env: Record<string, string | undefined>) =>
  (banque === "pexels" ? env.PEXELS_API_KEY : env.PIXABAY_API_KEY)?.replace(/\s+/g, "") || undefined;

/** La banque est-elle ouverte : conditions lues ET clé présente ? */
export function banqueOuverte(banque: BanqueImages, env: Record<string, string | undefined> = process.env): boolean {
  return !!CONDITIONS_LUES_LE[banque] && !!cleDe(banque, env);
}

const DUREE_CACHE_MS = 24 * 3600 * 1000;
const cache = new Map<string, { le: number; candidats: CandidatImage[] }>();
export const viderCacheRecherches = () => cache.clear();

/** Messages fixes : jamais l'adresse (celle de Pixabay contient la clé), ni la clé, ni les mots. */
export async function chercherImagesBanque(banque: BanqueImages, mots: string, env: Record<string, string | undefined> = process.env): Promise<CandidatImage[]> {
  const cle = cleDe(banque, env);
  if (!CONDITIONS_LUES_LE[banque] || !cle) return [];
  const nom = banque === "pexels" ? "Pexels" : "Pixabay";
  const recherche = `${banque}:${mots.toLowerCase()}`;
  const gardee = cache.get(recherche);
  if (gardee && Date.now() - gardee.le < DUREE_CACHE_MS) return gardee.candidats;
  const panne = (code: "indisponible" | "quota" | "refuse", message: string) => new ErreurIllustration({ code, reessayable: code !== "refuse", message });
  let json: unknown;
  try {
    const signal = AbortSignal.timeout(10_000);
    const r =
      banque === "pexels"
        ? await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(mots)}&per_page=30`, { headers: { Authorization: cle }, signal })
        : await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(cle)}&q=${encodeURIComponent(mots)}&image_type=photo&safesearch=true&per_page=30`, { signal });
    if (r.status === 429) throw panne("quota", `${nom} : trop de recherches pour l'heure.`);
    if (r.status === 400 || r.status === 401 || r.status === 403) throw panne("refuse", `${nom} refuse la demande.`);
    if (!r.ok) throw panne("indisponible", `${nom} ne répond pas correctement pour l'instant.`);
    json = await r.json();
  } catch (e) {
    throw e instanceof ErreurIllustration ? e : panne("indisponible", `${nom} ne répond pas.`);
  }
  const candidats = banque === "pexels" ? lireImagesPexels(json) : lireImagesPixabay(json);
  for (const [k, v] of cache) if (Date.now() - v.le >= DUREE_CACHE_MS) cache.delete(k);
  cache.set(recherche, { le: Date.now(), candidats });
  return candidats;
}
