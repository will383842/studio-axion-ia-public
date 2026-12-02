/**
 * LECTURE DE LA PAGE CIBLE (périphérie du contrôle avant départ). C'est ICI, et nulle part dans le domaine, que passe le réseau.
 * Bornée en temps, cache court, tolérante : tout doute (délai, erreur réseau, réponse trop grosse) rend `incertaine`,
 * jamais une exception ni un blocage. La redirection n'est jamais suivie : elle est constatée.
 */
import type { PageLue, SitemapsLus } from "@/domaine/epingles/controle-avant-depart";

export type LecteurHttp = (url: string, options: { signal: AbortSignal }) => Promise<Pick<Response, "status" | "headers" | "text">>;

export interface OptionsLecture {
  http?: LecteurHttp;
  delaiMs?: number;
  /** Durée du cache en ms (défaut : 60 s). 0 = pas de cache. */
  cacheMs?: number;
  maintenant?: () => number;
}

export const DELAI_LECTURE_PAGE_MS = 5000;
const CACHE_MS = 60_000;
const TAILLE_MAX = 3_000_000;
const DOUTEUX = new Set([401, 403, 408, 425]);

const cache = new Map<string, { jusque: number; valeur: unknown }>();
export const viderCacheLecturePage = (): void => cache.clear();

const httpParDefaut: LecteurHttp = (url, options) => fetch(url, { redirect: "manual", signal: options.signal, headers: { "user-agent": "StudioControleAvantDepart/1", accept: "text/html,application/xml;q=0.9" } });

async function lireBorne<T>(cle: string, o: OptionsLecture, produire: (http: LecteurHttp, signal: AbortSignal) => Promise<T>, repli: T): Promise<T> {
  const maintenant = (o.maintenant ?? Date.now)();
  const duree = o.cacheMs ?? CACHE_MS;
  const vu = cache.get(cle);
  if (duree > 0 && vu && vu.jusque > maintenant) return vu.valeur as T;
  const ctl = new AbortController();
  const minuteur = setTimeout(() => ctl.abort(), o.delaiMs ?? DELAI_LECTURE_PAGE_MS);
  try {
    const valeur = await produire(o.http ?? httpParDefaut, ctl.signal);
    if (duree > 0) cache.set(cle, { jusque: maintenant + duree, valeur });
    return valeur;
  } catch {
    return repli;
  } finally {
    clearTimeout(minuteur);
  }
}

/** Lit la page : 200 et redirection constatées, HTML rendu. Jamais d'exception. */
export function lirePageCible(url: string, o: OptionsLecture = {}): Promise<PageLue> {
  return lireBorne<PageLue>(
    `page:${url}`,
    o,
    async (http, signal) => {
      const r = await http(url, { signal });
      const redirigee = r.status >= 300 && r.status < 400;
      const html = redirigee ? "" : await r.text();
      if (html.length > TAILLE_MAX) return { etat: "incertaine", raison: "page trop volumineuse pour être lue" };
      // Une panne du serveur (5xx) est un doute réseau, pas un verdict sur la page.
      if (r.status >= 500 || r.status === 429) return { etat: "incertaine", raison: `le site a répondu ${r.status}` };
      // Accès refusé, délai, pare-feu (cf-mitigated) : un doute sur la lecture, jamais un verdict sur la page.
      if (DOUTEUX.has(r.status) || r.headers.get("cf-mitigated")) return { etat: "incertaine", raison: `le site a refusé ou différé la lecture (${r.status})` };
      // Seuls 404, 410 et une redirection condamnent la page ; tout autre statut inattendu est un doute.
      if (!redirigee && r.status !== 200 && r.status !== 404 && r.status !== 410) return { etat: "incertaine", raison: `le site a répondu ${r.status}` };
      return { etat: "lue", statut: r.status, redirigee, html, xRobotsTag: r.headers.get("x-robots-tag") ?? undefined };
    },
    { etat: "incertaine", raison: "lecture impossible ou trop lente" },
  );
}

const locs = (xml: string, bloc: string): string[] => [...xml.matchAll(new RegExp(`<${bloc}\\b[^>]*>([\\s\\S]*?)</${bloc}>`, "g"))].map((m) => /<loc>\s*([^<\s]+)\s*<\/loc>/.exec(m[1])?.[1] ?? "").filter(Boolean);

/** Lit /sitemap.xml (et au plus 5 sitemaps fils). Illisible = undefined (la règle 11 le dit, sans bloquer). */
export function lireSitemaps(hote: string, o: OptionsLecture = {}): Promise<SitemapsLus | undefined> {
  return lireBorne<SitemapsLus | undefined>(
    `sitemaps:${hote}`,
    o,
    async (http, signal) => {
      const lire = async (u: string): Promise<string> => {
        const r = await http(u, { signal });
        if (r.status !== 200) throw new Error("sitemap illisible");
        return r.text();
      };
      const racine = await lire(`https://${hote}/sitemap.xml`);
      const fils = locs(racine, "sitemap").slice(0, 5);
      const xmls = fils.length > 0 ? await Promise.all(fils.map(lire)) : [racine];
      const pages: string[] = [];
      const pagesAvecImage: string[] = [];
      for (const xml of xmls) {
        for (const m of xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/g)) {
          const loc = /<loc>\s*([^<\s]+)\s*<\/loc>/.exec(m[1])?.[1];
          if (!loc) continue;
          pages.push(loc);
          if (/<image:image\b/.test(m[1])) pagesAvecImage.push(loc);
        }
      }
      return { pages, pagesAvecImage };
    },
    undefined,
  );
}
