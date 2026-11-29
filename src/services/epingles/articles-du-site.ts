/**
 * ARTICLES DU BLOG (fiche A1a) : lecture signée de la liste des articles publiés sur le site, pour en faire des épingles.
 * Même secret (`SITE_GUIDES_RESEAU_SECRET`), même adresse de base (`SITE_VIDEOS_URL`) et même signature HMAC que les autres
 * appels du Studio vers le site : aucune nouvelle variable d'environnement. Le `fetch` est injectable (faux fetch des essais).
 * Rien du secret, d'une signature ou d'un en-tête n'est journalisé. Sans secret ou sans adresse : « non relié », aucun appel.
 */
import "server-only";
import { z } from "zod";
import { creerTransportHttp } from "@/fournisseurs/site/http";
import { signerAppel } from "@/fournisseurs/site/signature";
import type { ReponseSite } from "@/fournisseurs/site/types";
import { contientMotCle } from "@/domaine/epingles/qualite-texte";
import { SECRET_SITE_LONGUEUR_MIN, VARIABLE_SECRET_SITE_GUIDES } from "../parcours-mot";
import type { ArticlePourEpingle } from "./texte-epingle-article";

/** Route LECTURE seule du site : la liste des articles publiés, transformable en épingles. */
export const CHEMIN_ARTICLES_EPINGLES = "/api/content-gen/articles-epingles";
/** Une lecture de liste est courte : 10 s au plus. */
export const DELAI_LECTURE_ARTICLES_MS = 10_000;
/** Le site ne peut pas renvoyer plus d'articles que cela : au-delà, la réponse est refusée en bloc. */
export const ARTICLES_MAX = 500;

/** Article publié sur le site, tel que la route le décrit (champs seuls utiles à une épingle). */
export interface ArticleDuSite {
  slug: string;
  titre: string;
  extrait: string;
  theme: { slug: string; nom: string } | null;
  url: string;
  publieLe: string | null;
}

// Pas de .strict() : un champ inconnu ajouté plus tard par le site est ignoré, sans casser le Studio.
const schemaTheme = z.object({ slug: z.string().min(1), nom: z.string().min(1) });
const schemaArticle = z.object({
  slug: z.string().min(1),
  titre: z.string().min(1),
  // Sans min : le site envoie "" quand l'article n'a pas d'extrait ; versArticlePourEpingle l'écarte ensuite.
  extrait: z.string(),
  theme: schemaTheme.nullable(),
  url: z.string().min(1).regex(/^https:\/\//i),
  publieLe: z.string().datetime().nullable(),
});
const schemaReponse = z.object({
  schemaVersion: z.literal(1),
  luLe: z.string().datetime(),
  articles: z.array(schemaArticle).max(ARTICLES_MAX),
});

export type ResultatLectureArticles = { ok: true; articles: ArticleDuSite[] } | { ok: false; raison: "non_relie" | "refuse" | "indisponible" | "reponse_invalide" };

/**
 * Lit la liste des articles du site, signée (GET, corps vide). Ne lève jamais :
 * non relié (secret absent/trop court, adresse absente ou non http(s)), refus (401/403), indisponible (autre statut ou panne),
 * réponse invalide (schéma inattendu).
 */
export async function lireArticlesDuSite(o: {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  maintenantMs?: number;
}): Promise<ResultatLectureArticles> {
  const env = o.env ?? process.env;
  const secret = env[VARIABLE_SECRET_SITE_GUIDES]?.trim();
  const url = env.SITE_VIDEOS_URL?.trim();
  if (!secret || secret.length < SECRET_SITE_LONGUEUR_MIN || !url || !/^https?:\/\//i.test(url)) return { ok: false, raison: "non_relie" };
  const entetes = signerAppel({ secret, methode: "GET", chemin: CHEMIN_ARTICLES_EPINGLES, corps: "", horodatageSec: Math.floor((o.maintenantMs ?? Date.now()) / 1000) });
  const transport = creerTransportHttp({ url, fetch: o.fetch ?? ((...a) => fetch(...a)), delaiMs: DELAI_LECTURE_ARTICLES_MS });
  let r: ReponseSite;
  try {
    r = await transport({ methode: "GET", chemin: CHEMIN_ARTICLES_EPINGLES, corps: "", entetes });
  } catch {
    // Coupure, délai, redirection refusée : rien n'a pu être lu.
    return { ok: false, raison: "indisponible" };
  }
  if (r.statut === 401 || r.statut === 403) return { ok: false, raison: "refuse" };
  if (r.statut !== 200) return { ok: false, raison: "indisponible" };
  const lu = schemaReponse.safeParse(r.corps);
  if (!lu.success) return { ok: false, raison: "reponse_invalide" };
  return { ok: true, articles: lu.data.articles };
}

/**
 * Transforme un article du site en entrée d'épingle. `null` si l'article est inutilisable : sans thème (pas de mot-clé)
 * ou sans extrait (pas de réponse). L'extrait sert de réponse, mot pour mot.
 * Le titre Pinterest porte le mot-clé (le thème) : s'il n'y est pas, le thème le précède (« Thème : titre »).
 * La question est le titre s'il en est une et qu'il diffère du titre Pinterest ; sinon une question tirée du titre,
 * qui porte le thème et ne recopie pas le titre Pinterest. L'image garde le titre de l'article.
 */
export function versArticlePourEpingle(a: ArticleDuSite): ArticlePourEpingle | null {
  if (a.theme === null || a.extrait.trim() === "") return null;
  const titre = a.titre.replace(/\s+/g, " ").trim();
  const motCle = a.theme.nom;
  const titrePinterest = contientMotCle(titre, motCle) ? titre : `${motCle} : ${titre}`;
  const question =
    titre.endsWith("?") && titrePinterest !== titre ? titre : `${motCle} : que retenir de « ${titre.replace(/\s*[?!.]+$/, "")} » ?`;
  return { titre, motCle, question, reponse: a.extrait, url: a.url, titrePinterest, titreImage: titre };
}
