/**
 * A1a : lecture signée de la liste des articles du blog du site, et transformation en entrées d'épingle.
 * Sans base ni réseau : faux fetch, valeurs fictives. Le test rougit si le chemin signé change.
 */
import { describe, expect, it, vi } from "vitest";
import { signatureValide } from "@/fournisseurs/site/signature";
import {
  ARTICLES_MAX,
  CHEMIN_ARTICLES_EPINGLES,
  lireArticlesDuSite,
  versArticlePourEpingle,
  type ArticleDuSite,
} from "@/services/epingles/articles-du-site";
import { SECRET_SITE_LONGUEUR_MIN } from "@/services/parcours-mot";
import { texteEpingleArticle, type ArticlePourEpingle } from "@/services/epingles/texte-epingle-article";

vi.mock("server-only", () => ({}));

const SECRET = "s".repeat(40);
const ENV = { SITE_GUIDES_RESEAU_SECRET: SECRET, SITE_VIDEOS_URL: "https://site.exemple" };
const CHEMIN_ATTENDU = "/api/content-gen/articles-epingles";
const LU_LE = "2026-11-29T00:00:00.000Z";

const article: ArticleDuSite = {
  slug: "relancer-un-devis",
  titre: "Comment relancer un devis sans agacer son client ?",
  extrait: "Rappelez le contexte, proposez une date et laissez le choix.",
  theme: { slug: "devis", nom: "Devis rapide" },
  url: "https://site.exemple/blog/relancer-un-devis",
  publieLe: "2026-11-01T09:00:00Z",
};

function reponse(corps: unknown, statut = 200): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { "content-type": "application/json" } });
}

describe("lireArticlesDuSite", () => {
  it("le chemin signé est celui du contrat", () => {
    expect(CHEMIN_ARTICLES_EPINGLES).toBe(CHEMIN_ATTENDU);
  });

  it("non relié sans secret, secret trop court ou adresse absente : aucun appel réseau", async () => {
    for (const env of [
      {},
      { SITE_VIDEOS_URL: ENV.SITE_VIDEOS_URL },
      { SITE_GUIDES_RESEAU_SECRET: "court", SITE_VIDEOS_URL: ENV.SITE_VIDEOS_URL },
      { SITE_GUIDES_RESEAU_SECRET: SECRET },
      { SITE_GUIDES_RESEAU_SECRET: SECRET, SITE_VIDEOS_URL: "ftp://site.exemple" },
    ]) {
      const f = vi.fn();
      expect(await lireArticlesDuSite({ env, fetch: f as unknown as typeof fetch })).toEqual({ ok: false, raison: "non_relie" });
      expect(f).not.toHaveBeenCalled();
    }
  });

  it("appelle la bonne adresse en GET, signée, sans chaîne de requête", async () => {
    const f = vi.fn(async (_u: string | URL | Request, _i?: RequestInit) => {
      void _u;
      void _i;
      return reponse({ schemaVersion: 1, luLe: "2026-11-29T10:00:00Z", articles: [article] });
    });
    const r = await lireArticlesDuSite({ env: ENV, fetch: f as unknown as typeof fetch, maintenantMs: 1_800_000_000_000 });
    expect(r).toEqual({ ok: true, articles: [article] });

    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe(`https://site.exemple${CHEMIN_ATTENDU}`);
    expect(String(url)).not.toContain("?");
    expect(init?.method).toBe("GET");
    const h = init?.headers as Record<string, string>;
    expect(h["x-axion-horodatage"]).toBe(String(Math.floor(1_800_000_000_000 / 1000)));
    expect(h["x-axion-horodatage"]).toMatch(/^[0-9]{10}$/);
    expect(h["x-axion-nonce"]).toMatch(/^[0-9a-f]{32}$/);
    expect(h["x-axion-signature"]).toMatch(/^v1=[0-9a-f]{64}$/);
    expect(
      signatureValide(SECRET, {
        methode: "GET",
        chemin: CHEMIN_ATTENDU,
        corps: "",
        horodatage: h["x-axion-horodatage"],
        nonce: h["x-axion-nonce"],
        signature: h["x-axion-signature"],
      }),
    ).toBe(true);
  });

  it("l'adresse de base est reprise sans slash final", async () => {
    const f = vi.fn(async (_u: string | URL | Request) => (void _u, reponse({ schemaVersion: 1, luLe: LU_LE, articles: [] })));
    await lireArticlesDuSite({ env: { ...ENV, SITE_VIDEOS_URL: "https://site.exemple/" }, fetch: f as unknown as typeof fetch });
    expect(String(f.mock.calls[0][0])).toBe(`https://site.exemple${CHEMIN_ATTENDU}`);
  });

  it("401 ou 403 → refuse", async () => {
    for (const statut of [401, 403]) {
      const f = vi.fn(async () => new Response("", { status: statut }));
      expect(await lireArticlesDuSite({ env: ENV, fetch: f as unknown as typeof fetch })).toEqual({ ok: false, raison: "refuse" });
    }
  });

  it("500 ou exception réseau → indisponible", async () => {
    const serveur = vi.fn(async () => new Response("", { status: 500 }));
    expect(await lireArticlesDuSite({ env: ENV, fetch: serveur as unknown as typeof fetch })).toEqual({ ok: false, raison: "indisponible" });
    const coupe = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await lireArticlesDuSite({ env: ENV, fetch: coupe as unknown as typeof fetch })).toEqual({ ok: false, raison: "indisponible" });
    const absent = vi.fn(async () => new Response("", { status: 404 }));
    expect(await lireArticlesDuSite({ env: ENV, fetch: absent as unknown as typeof fetch })).toEqual({ ok: false, raison: "indisponible" });
  });

  it("schemaVersion 2, JSON illisible ou plus de 500 articles → reponse_invalide", async () => {
    const v2 = vi.fn(async () => reponse({ schemaVersion: 2, luLe: LU_LE, articles: [article] }));
    expect(await lireArticlesDuSite({ env: ENV, fetch: v2 as unknown as typeof fetch })).toEqual({ ok: false, raison: "reponse_invalide" });

    const illisible = vi.fn(async () => new Response("pas du json", { status: 200 }));
    expect(await lireArticlesDuSite({ env: ENV, fetch: illisible as unknown as typeof fetch })).toEqual({ ok: false, raison: "reponse_invalide" });

    const trop = vi.fn(async () => reponse({ schemaVersion: 1, luLe: LU_LE, articles: Array.from({ length: ARTICLES_MAX + 1 }, () => article) }));
    expect(await lireArticlesDuSite({ env: ENV, fetch: trop as unknown as typeof fetch })).toEqual({ ok: false, raison: "reponse_invalide" });

    const max = vi.fn(async () => reponse({ schemaVersion: 1, luLe: LU_LE, articles: Array.from({ length: ARTICLES_MAX }, () => article) }));
    expect(await lireArticlesDuSite({ env: ENV, fetch: max as unknown as typeof fetch })).toEqual({
      ok: true,
      articles: Array.from({ length: ARTICLES_MAX }, () => article),
    });
  });

  it("url en http ou theme incomplet → reponse_invalide", async () => {
    for (const mauvais of [
      { ...article, url: "http://site.exemple/billet" },
      { ...article, theme: { slug: "devis" } },
      { ...article, extrait: 42 },
    ]) {
      const f = vi.fn(async () => reponse({ schemaVersion: 1, luLe: LU_LE, articles: [mauvais] }));
      expect(await lireArticlesDuSite({ env: ENV, fetch: f as unknown as typeof fetch })).toEqual({ ok: false, raison: "reponse_invalide" });
    }
  });

  it("titre vide → reponse_invalide", async () => {
    const f = vi.fn(async () => reponse({ schemaVersion: 1, luLe: LU_LE, articles: [{ ...article, titre: "" }] }));
    expect(await lireArticlesDuSite({ env: ENV, fetch: f as unknown as typeof fetch })).toEqual({ ok: false, raison: "reponse_invalide" });
  });

  it("luLe qui n'est pas une date ISO → reponse_invalide", async () => {
    const f = vi.fn(async () => reponse({ schemaVersion: 1, luLe: "t", articles: [article] }));
    expect(await lireArticlesDuSite({ env: ENV, fetch: f as unknown as typeof fetch })).toEqual({ ok: false, raison: "reponse_invalide" });
  });

  it("extrait vide accepté à la lecture, puis écarté par versArticlePourEpingle", async () => {
    const sansExtrait: ArticleDuSite = { ...article, extrait: "" };
    const f = vi.fn(async () => reponse({ schemaVersion: 1, luLe: LU_LE, articles: [sansExtrait] }));
    const r = await lireArticlesDuSite({ env: ENV, fetch: f as unknown as typeof fetch });
    expect(r).toEqual({ ok: true, articles: [sansExtrait] });
    if (r.ok) expect(versArticlePourEpingle(r.articles[0])).toBeNull();
  });

  it("secret d'exactement le minimum accepté, un caractère de moins non relié", async () => {
    const auMinimum = vi.fn(async () => reponse({ schemaVersion: 1, luLe: LU_LE, articles: [] }));
    const r = await lireArticlesDuSite({
      env: { SITE_GUIDES_RESEAU_SECRET: "s".repeat(SECRET_SITE_LONGUEUR_MIN), SITE_VIDEOS_URL: ENV.SITE_VIDEOS_URL },
      fetch: auMinimum as unknown as typeof fetch,
    });
    expect(r).toEqual({ ok: true, articles: [] });
    expect(auMinimum).toHaveBeenCalledTimes(1);

    const tropCourt = vi.fn();
    const refus = await lireArticlesDuSite({
      env: { SITE_GUIDES_RESEAU_SECRET: "s".repeat(SECRET_SITE_LONGUEUR_MIN - 1), SITE_VIDEOS_URL: ENV.SITE_VIDEOS_URL },
      fetch: tropCourt as unknown as typeof fetch,
    });
    expect(refus).toEqual({ ok: false, raison: "non_relie" });
    expect(tropCourt).not.toHaveBeenCalled();
  });

  it("thème null et date null sont acceptés", async () => {
    const sansTheme: ArticleDuSite = { ...article, theme: null, publieLe: null };
    const f = vi.fn(async () => reponse({ schemaVersion: 1, luLe: LU_LE, articles: [sansTheme] }));
    expect(await lireArticlesDuSite({ env: ENV, fetch: f as unknown as typeof fetch })).toEqual({ ok: true, articles: [sansTheme] });
  });
});

describe("versArticlePourEpingle", () => {
  it("thème null → null (pas de mot-clé)", () => {
    expect(versArticlePourEpingle({ ...article, theme: null })).toBeNull();
  });

  it("extrait vide ou fait d'espaces → null (pas de réponse)", () => {
    expect(versArticlePourEpingle({ ...article, extrait: "" })).toBeNull();
    expect(versArticlePourEpingle({ ...article, extrait: "   \n\t " })).toBeNull();
  });

  it("cas normal : le thème précède le titre Pinterest quand il n'y est pas, le titre-question sert de question", () => {
    const attendu: ArticlePourEpingle = {
      titre: article.titre,
      motCle: "Devis rapide",
      question: article.titre,
      reponse: article.extrait,
      url: article.url,
      titrePinterest: `Devis rapide : ${article.titre}`,
      titreImage: article.titre,
    };
    expect(versArticlePourEpingle(article)).toEqual(attendu);
  });

  it("titre qui n'est pas une question : une question tirée du titre, avec le thème, finissant par « ? »", () => {
    const r = versArticlePourEpingle({ ...article, titre: "3 quick wins IA opérationnels en 2026", theme: { slug: "cas", nom: "Cas d'usage" } });
    expect(r?.titrePinterest).toBe("Cas d'usage : 3 quick wins IA opérationnels en 2026");
    expect(r?.question).toBe("Cas d'usage : que retenir de « 3 quick wins IA opérationnels en 2026 » ?");
    expect(r?.titreImage).toBe("3 quick wins IA opérationnels en 2026");
  });

  it("titre qui contient déjà le thème : titre Pinterest inchangé, question tirée du titre (pas de répétition)", () => {
    const r = versArticlePourEpingle({ ...article, titre: "Devis rapide : relancer sans agacer ?", theme: { slug: "devis", nom: "Devis rapide" } });
    expect(r?.titrePinterest).toBe("Devis rapide : relancer sans agacer ?");
    expect(r?.question).toBe("Devis rapide : que retenir de « Devis rapide : relancer sans agacer » ?");
  });

  it("bout en bout : les articles réels refusés le 29/11 donnent un texte conforme", () => {
    const extrait =
      "Avant d'installer un outil, un audit court montre où l'IA fait gagner du temps et où elle n'apporte rien. Vous évitez les achats inutiles et vous commencez par ce qui rapporte vite.";
    const cas: Array<[string, string]> = [
      ["Pourquoi auditer avant d'implémenter l'IA", "Stratégie"],
      ["3 quick wins IA opérationnels en 2026", "Cas d'usage"],
      ["L'intervention essentielle de l'IA en PME", "Cas d'usage"],
    ];
    for (const [titre, nom] of cas) {
      const e = versArticlePourEpingle({ ...article, titre, extrait, theme: { slug: "t", nom }, url: "https://exemple.fr/fr/blog/un-article" });
      expect(e).not.toBeNull();
      if (e === null) continue;
      const r = texteEpingleArticle(e, { domaineSite: "exemple.fr", contenuIA: true });
      expect(r.ok ? [] : r.raisons).toEqual([]);
    }
  });
});
