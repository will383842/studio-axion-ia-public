/**
 * PAGES DES COLLABORATEURS (fiche G2) : lecture signée de la liste des pages en ligne (route G1 du site) et envoi signé de
 * l'état des créneaux `collab-*` (route G6). Même secret (`SITE_GUIDES_RESEAU_SECRET`), même adresse (`SITE_VIDEOS_URL`) et
 * même signature que les autres appels du Studio vers le site : aucune nouvelle variable. Le `fetch` est injectable.
 * Rien du secret, d'une signature ou d'un corps de réponse n'est journalisé. Ne lève jamais.
 */
import "server-only";
import { z } from "zod";
import { creerTransportHttp } from "@/fournisseurs/site/http";
import { signerAppel } from "@/fournisseurs/site/signature";
import type { ReponseSite } from "@/fournisseurs/site/types";
import { SECRET_SITE_LONGUEUR_MIN, VARIABLE_SECRET_SITE_GUIDES } from "../parcours-mot";

export const CHEMIN_COLLABORATEURS_PAGES = "/api/content-gen/collaborateurs-pages";
export const CHEMIN_COLLABORATEURS_POSTS = "/api/content-gen/collaborateurs-posts";
export const DELAI_LECTURE_COLLABORATEURS_MS = 10_000;
/** Le site ne renvoie pas plus de 500 pages (G1) ; au-delà, la réponse est refusée en bloc. */
export const COLLABORATEURS_MAX = 500;
/** G6 accepte au plus 100 posts par envoi. */
export const POSTS_PAR_ENVOI = 100;

/** Une page en ligne, telle que G1 la décrit : prénom, lieu affiché, photo publique ; rien d'autre sur la personne. */
export interface CollaborateurDuSite {
  cle: string;
  prenom: string;
  genre: "f" | "m" | "n";
  lieu: string;
  urlPage: string;
  urlPhoto: string;
  secteurs: string[];
  publieLe: string;
  /** Début (200 signes) de la présentation publiée, quand le site le donne (G1, version de schéma 2) ; sinon absent. */
  extrait?: string;
}

// Pas de .strict() : un champ ajouté plus tard par le site est ignoré, sans casser le Studio.
const schemaReponse = z.object({
  schemaVersion: z.literal(1),
  luLe: z.string().datetime(),
  enLigne: z
    .array(
      z.object({
        cle: z.string().regex(/^[0-9a-f]{16}$/),
        prenom: z.string().min(1),
        genre: z.enum(["f", "m", "n"]),
        lieu: z.string(),
        urlPage: z.string().regex(/^https:\/\//i),
        urlPhoto: z.string().regex(/^https:\/\//i),
        secteurs: z.array(z.string()),
        publieLe: z.string().datetime(),
        extrait: z.string().max(400).optional(),
      }),
    )
    .max(COLLABORATEURS_MAX),
});

export type ResultatLectureCollaborateurs = { ok: true; enLigne: CollaborateurDuSite[] } | { ok: false; raison: "non_relie" | "refuse" | "indisponible" | "reponse_invalide" };

interface OptionsAppel {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  maintenantMs?: number;
}

function liaison(env: Record<string, string | undefined>): { secret: string; url: string } | null {
  const secret = env[VARIABLE_SECRET_SITE_GUIDES]?.trim();
  const url = env.SITE_VIDEOS_URL?.trim();
  if (!secret || secret.length < SECRET_SITE_LONGUEUR_MIN || !url || !/^https?:\/\//i.test(url)) return null;
  return { secret, url };
}

/** GET signé, corps vide, jamais de chaîne de requête. 503 du site : « indisponible », jamais une liste vide. */
export async function lireCollaborateursDuSite(o: OptionsAppel): Promise<ResultatLectureCollaborateurs> {
  const lien = liaison(o.env ?? process.env);
  if (!lien) return { ok: false, raison: "non_relie" };
  const entetes = signerAppel({ secret: lien.secret, methode: "GET", chemin: CHEMIN_COLLABORATEURS_PAGES, corps: "", horodatageSec: Math.floor((o.maintenantMs ?? Date.now()) / 1000) });
  const transport = creerTransportHttp({ url: lien.url, fetch: o.fetch ?? ((...a) => fetch(...a)), delaiMs: DELAI_LECTURE_COLLABORATEURS_MS });
  let r: ReponseSite;
  try {
    r = await transport({ methode: "GET", chemin: CHEMIN_COLLABORATEURS_PAGES, corps: "", entetes });
  } catch {
    return { ok: false, raison: "indisponible" };
  }
  if (r.statut === 401 || r.statut === 403) return { ok: false, raison: "refuse" };
  if (r.statut !== 200) return { ok: false, raison: "indisponible" };
  const lu = schemaReponse.safeParse(r.corps);
  if (!lu.success) return { ok: false, raison: "reponse_invalide" };
  return { ok: true, enLigne: lu.data.enLigne };
}

export type EtatPostSite = "a_valider" | "programme" | "publie" | "retire_studio" | "archive" | "echec";
export interface PostEtat {
  cle: string;
  reseau: "linkedin" | "instagram" | "facebook";
  cleStudio: string;
  etat: EtatPostSite;
  prevuLe?: string;
  publieLe?: string;
  lienPublic?: string;
}

/** POST signé de l'état des créneaux (G6), par lots de 100. Jamais de texte de post. Ne lève jamais. */
export async function envoyerEtatsPosts(posts: readonly PostEtat[], o: OptionsAppel): Promise<{ ok: true } | { ok: false; raison: "non_relie" | "refuse" | "indisponible" }> {
  const lien = liaison(o.env ?? process.env);
  if (!lien) return { ok: false, raison: "non_relie" };
  const transport = creerTransportHttp({ url: lien.url, fetch: o.fetch ?? ((...a) => fetch(...a)), delaiMs: DELAI_LECTURE_COLLABORATEURS_MS });
  for (let i = 0; i < posts.length; i += POSTS_PAR_ENVOI) {
    const corps = JSON.stringify({ schemaVersion: 1, posts: posts.slice(i, i + POSTS_PAR_ENVOI) });
    const entetes = signerAppel({ secret: lien.secret, methode: "POST", chemin: CHEMIN_COLLABORATEURS_POSTS, corps, horodatageSec: Math.floor((o.maintenantMs ?? Date.now()) / 1000) });
    let r: ReponseSite;
    try {
      r = await transport({ methode: "POST", chemin: CHEMIN_COLLABORATEURS_POSTS, corps, entetes });
    } catch {
      return { ok: false, raison: "indisponible" };
    }
    if (r.statut === 401 || r.statut === 403) return { ok: false, raison: "refuse" };
    if (r.statut !== 200) return { ok: false, raison: "indisponible" };
  }
  return { ok: true };
}
