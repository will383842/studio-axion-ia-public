/** St-2 · client du site pour les épingles : signature, délai propre de 30 s, lecture des réponses. Aucun appel réel. */
import { describe, expect, it, vi } from "vitest";
import { construireCorpsEpingle, construireCorpsRetrait } from "@/domaine/epingles/corps-site";
import { creerClientEpingles, DELAI_EPINGLES_MS, epinglesSiteDepuisEnv } from "@/fournisseurs/site/epingles";
import { DELAI_SITE_MS } from "@/fournisseurs/site/http";
import { signatureValide } from "@/fournisseurs/site/signature";
import { entree, fauxSite } from "./fabrique-epingle";

const SECRET = "secret-epingles-de-test-assez-long-32";
const T0 = 1_780_000_000_000;
const corps = () => {
  const r = construireCorpsEpingle(entree(), "https://studio.axion-ia.com/api/medias-publics/jeton/image.png");
  if (!r.ok) throw new Error(r.motifs.join());
  return r.corps;
};
const client = (f: typeof fetch) => creerClientEpingles({ url: "https://axion-ia.com/", secret: SECRET, fetch: f, maintenant: () => T0 });

describe("client épingles : requête", () => {
  it("POST signé sur /api/interne/epingles avec le secret propre, délai de 30 s", async () => {
    const { fetch, appels } = fauxSite({ statut: 201, corps: { etat: "publie", url: "https://axion-ia.com/x.webp" } });
    await client(fetch).publier(corps());
    const a = appels[0];
    expect(a.url).toBe("https://axion-ia.com/api/interne/epingles");
    expect(a.methode).toBe("POST");
    expect(a.delai).toBe(true);
    expect(signatureValide(SECRET, { methode: "POST", chemin: "/api/interne/epingles", corps: a.corps, horodatage: a.entetes["x-axion-horodatage"], nonce: a.entetes["x-axion-nonce"], signature: a.entetes["x-axion-signature"] })).toBe(true);
    expect(signatureValide("autre-secret", { methode: "POST", chemin: "/api/interne/epingles", corps: a.corps, horodatage: a.entetes["x-axion-horodatage"], nonce: a.entetes["x-axion-nonce"], signature: a.entetes["x-axion-signature"] })).toBe(false);
  });
  it("délai de 30 s propre aux épingles ; le défaut de 10 s des autres appels ne bouge pas", () => {
    expect(DELAI_EPINGLES_MS).toBe(30_000);
    expect(DELAI_SITE_MS).toBe(10_000);
  });
  it("le délai de 30 s est bien posé sur l'appel (AbortSignal.timeout)", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    const { fetch } = fauxSite({ statut: 201, corps: { etat: "publie" } });
    await client(fetch).publier(corps());
    expect(spy).toHaveBeenCalledWith(30_000);
    spy.mockRestore();
  });
  it("chaque appel a son nonce (nouveau jeton = nouvel appel)", async () => {
    const { fetch, appels } = fauxSite({ statut: 201, corps: { etat: "publie" } });
    const c = client(fetch);
    await c.publier(corps());
    await c.publier(corps());
    expect(appels[0].entetes["x-axion-nonce"]).not.toBe(appels[1].entetes["x-axion-nonce"]);
  });
  it("DELETE signé avec le corps de retrait", async () => {
    const { fetch, appels } = fauxSite({ statut: 200, corps: { etat: "retire" } });
    const r = construireCorpsRetrait("vis_ep-abc123", 0);
    if (!r.ok) throw new Error("retrait");
    await client(fetch).retirer(r.corps);
    expect(appels[0].methode).toBe("DELETE");
    expect(JSON.parse(appels[0].corps)).toEqual({ version: 1, visuelId: "vis_ep-abc123", index: 0 });
  });
  it("sans adresse ou sans secret : rien n'est inscrit, aucun appel", () => {
    expect(epinglesSiteDepuisEnv({})).toBeNull();
    expect(epinglesSiteDepuisEnv({ SITE_EPINGLES_URL: "https://axion-ia.com" })).toBeNull();
    expect(epinglesSiteDepuisEnv({ EPINGLES_STUDIO_HMAC_SECRET: "x" })).toBeNull();
    expect(epinglesSiteDepuisEnv({ SITE_EPINGLES_URL: "ftp://x", EPINGLES_STUDIO_HMAC_SECRET: "x" })).toBeNull();
    expect(epinglesSiteDepuisEnv({ SITE_EPINGLES_URL: "https://axion-ia.com", EPINGLES_STUDIO_HMAC_SECRET: "x" })).toBeNull();
    expect(epinglesSiteDepuisEnv({ SITE_EPINGLES_URL: "https://axion-ia.com", EPINGLES_STUDIO_HMAC_SECRET: SECRET })).not.toBeNull();
  });
  it("le secret des vidéos n'est jamais utilisé à la place", () => {
    expect(epinglesSiteDepuisEnv({ SITE_EPINGLES_URL: "https://axion-ia.com", SITE_VIDEOS_SECRET: "v" })).toBeNull();
  });
});

describe("client épingles : réponses", () => {
  const publier = async (...r: Parameters<typeof fauxSite>) => client(fauxSite(...r).fetch).publier(corps());
  it("201 = reçu (publie), 200 deja-recu = reçu", async () => {
    expect(await publier({ statut: 201, corps: { etat: "publie", url: "https://axion-ia.com/a.webp", chemin: "/fr/roi" } })).toMatchObject({ issue: "recu", etat: "publie", url: "https://axion-ia.com/a.webp" });
    expect(await publier({ statut: 200, corps: { etat: "deja-recu" } })).toMatchObject({ issue: "recu", etat: "deja-recu" });
  });
  it("503 (éteint) et 502 (image non récupérée) = réessai espacé", async () => {
    expect(await publier({ statut: 503 })).toMatchObject({ issue: "reessai" });
    expect(await publier({ statut: 502, corps: { erreur: "image_non_recuperee" } })).toMatchObject({ issue: "reessai" });
    expect(await publier({ statut: 500 })).toMatchObject({ issue: "reessai" });
  });
  it("503 import_en_cours avec Retry-After : réessai, attente demandée lue", async () => {
    const r = await publier({ statut: 503, corps: { erreur: "import_en_cours" }, entetes: { "retry-after": "120" } });
    expect(r).toMatchObject({ issue: "reessai", apresMs: 120_000 });
  });
  it("Retry-After absurde (négatif, texte) ignoré ; plafonné à 6 h", async () => {
    expect(await publier({ statut: 503, entetes: { "retry-after": "-4" } })).toMatchObject({ issue: "reessai", apresMs: undefined });
    expect(await publier({ statut: 503, entetes: { "retry-after": "bientot" } })).toMatchObject({ issue: "reessai", apresMs: undefined });
    expect(await publier({ statut: 503, entetes: { "retry-after": "999999" } })).toMatchObject({ issue: "reessai", apresMs: 6 * 3600_000 });
  });
  it("site injoignable ou délai dépassé = réessai", async () => {
    expect(await publier(new Error("ECONNRESET"))).toMatchObject({ issue: "reessai" });
    expect(await publier(Object.assign(new Error("timeout"), { name: "TimeoutError" }))).toMatchObject({ issue: "reessai" });
  });
  it("409 retiree_pendant_import = refus sans réessai (code dédié)", async () => {
    expect(await publier({ statut: 409, corps: { erreur: "retiree_pendant_import" } })).toMatchObject({ issue: "refuse", code: "retiree-pendant-import" });
  });
  it("422 = refus sans réessai, motif du site en clair ; « page sans emplacement » est signalé", async () => {
    const a = await publier({ statut: 422, corps: { erreur: "schema_invalide", champs: [{ champ: "chemin", message: "page sans emplacement" }] } });
    expect(a).toMatchObject({ issue: "refuse", code: "invalide", sansEmplacement: true });
    expect(a.issue === "refuse" && a.motif).toContain("chemin : page sans emplacement");
    const b = await publier({ statut: 422, corps: { erreur: "schema_invalide", champs: [{ champ: "legende", message: "mot interdit" }] } });
    expect(b).toMatchObject({ issue: "refuse", code: "invalide" });
    expect(b.issue === "refuse" && b.sansEmplacement).toBeFalsy();
  });
  it("401 = refus (secret), jamais de réessai", async () => {
    expect(await publier({ statut: 401 })).toMatchObject({ issue: "refuse", code: "signature" });
  });
  it("401 horodatage_hors_fenetre = horloge : réessai ; 401 autre = secret refusé", async () => {
    const h = await publier({ statut: 401, corps: { erreur: "horodatage_hors_fenetre" } });
    expect(h).toMatchObject({ issue: "reessai" });
    expect(h.issue === "reessai" && h.motif).toMatch(/horloge|horodatage/i);
    expect(await publier({ statut: 401, corps: { erreur: "signature_invalide" } })).toMatchObject({ issue: "refuse", code: "signature" });
  });
  it("429 = nouvel essai plus tard (Retry-After respecté)", async () => {
    expect(await publier({ statut: 429 })).toMatchObject({ issue: "reessai" });
    expect(await publier({ statut: 429, entetes: { "retry-after": "60" } })).toMatchObject({ issue: "reessai", apresMs: 60_000 });
  });
  it("retrait : 200 = reçu ; 404 n'est PAS un succès ; 503 = réessai", async () => {
    const r = construireCorpsRetrait("vis_ep-abc123", 0);
    if (!r.ok) throw new Error("retrait");
    expect(await client(fauxSite({ statut: 200, corps: { etat: "absente" } }).fetch).retirer(r.corps)).toMatchObject({ issue: "recu", etat: "retire" });
    expect(await client(fauxSite({ statut: 404 }).fetch).retirer(r.corps)).toMatchObject({ issue: "refuse", code: "autre" });
    expect(await client(fauxSite({ statut: 503 }).fetch).retirer(r.corps)).toMatchObject({ issue: "reessai" });
  });
  it("le texte brut du site n'est jamais recopié tel quel dans le motif d'un réessai", async () => {
    const r = await publier({ statut: 500, corps: { erreur: "stack trace secrète /srv/app" } });
    expect(JSON.stringify(r)).not.toContain("secrète");
  });
});

describe("clé de repli : SITE_GUIDES_RESEAU_SECRET et SITE_VIDEOS_URL", () => {
  const CLE_SITE = "k".repeat(40);
  const signeAvec = async (env: Record<string, string>) => {
    const c = epinglesSiteDepuisEnv(env);
    expect(c).not.toBeNull();
    const appels: Array<{ url: string; entetes: Headers; corps: string }> = [];
    const fauxFetch = (async (u: string, init: RequestInit) => {
      appels.push({ url: String(u), entetes: new Headers(init.headers), corps: String(init.body) });
      return new Response(JSON.stringify({ etat: "publie" }), { status: 201, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    vi.stubGlobal("fetch", fauxFetch);
    try {
      await c!.publier(corps());
    } finally {
      vi.unstubAllGlobals();
    }
    return appels[0];
  };
  /** Le site, avec cette clé, accepte-t-il la signature de l'appel ? (le nonce est aléatoire : on vérifie, on ne compare pas.) */
  const accepteeAvec = (cle: string, x: { entetes: Headers; corps: string }) =>
    signatureValide(cle, { methode: "POST", chemin: "/api/interne/epingles", corps: x.corps, horodatage: x.entetes.get("x-axion-horodatage")!, nonce: x.entetes.get("x-axion-nonce")!, signature: x.entetes.get("x-axion-signature")! });
  it("sans secret propre : la clé du site (32 caractères et plus) et l'adresse des vidéos suffisent", async () => {
    const a = await signeAvec({ SITE_VIDEOS_URL: "https://axion-ia.com", SITE_GUIDES_RESEAU_SECRET: CLE_SITE });
    expect(a.url).toBe("https://axion-ia.com/api/interne/epingles");
    expect(accepteeAvec(CLE_SITE, a)).toBe(true);
  });
  it("le secret propre, s'il est valide, passe avant la clé du site ; l'adresse propre avant celle des vidéos", async () => {
    const a = await signeAvec({ SITE_EPINGLES_URL: "https://epingles.exemple", SITE_VIDEOS_URL: "https://axion-ia.com", EPINGLES_STUDIO_HMAC_SECRET: SECRET, SITE_GUIDES_RESEAU_SECRET: CLE_SITE });
    expect(a.url.startsWith("https://epingles.exemple/")).toBe(true);
    expect(accepteeAvec(SECRET, a)).toBe(true);
    expect(accepteeAvec(CLE_SITE, a)).toBe(false);
  });
  it("secret propre vide ou blanc : repli sur la clé du site", () => {
    expect(epinglesSiteDepuisEnv({ SITE_VIDEOS_URL: "https://axion-ia.com", EPINGLES_STUDIO_HMAC_SECRET: "   ", SITE_GUIDES_RESEAU_SECRET: CLE_SITE })).not.toBeNull();
  });
  it("secret propre de moins de 32 caractères : écarté comme le fait le site, repli sur la clé du site", async () => {
    const a = await signeAvec({ SITE_VIDEOS_URL: "https://axion-ia.com", EPINGLES_STUDIO_HMAC_SECRET: "c".repeat(31), SITE_GUIDES_RESEAU_SECRET: CLE_SITE });
    expect(accepteeAvec(CLE_SITE, a)).toBe(true);
    const pile = "p".repeat(32);
    const b = await signeAvec({ SITE_VIDEOS_URL: "https://axion-ia.com", EPINGLES_STUDIO_HMAC_SECRET: ` ${pile} `, SITE_GUIDES_RESEAU_SECRET: CLE_SITE });
    expect(accepteeAvec(pile, b)).toBe(true);
    expect(accepteeAvec(CLE_SITE, b)).toBe(false);
  });
  it("secret propre de moins de 32 caractères et pas de clé du site valide : rien", () => {
    expect(epinglesSiteDepuisEnv({ SITE_VIDEOS_URL: "https://axion-ia.com", EPINGLES_STUDIO_HMAC_SECRET: "c".repeat(31) })).toBeNull();
    expect(epinglesSiteDepuisEnv({ SITE_VIDEOS_URL: "https://axion-ia.com", EPINGLES_STUDIO_HMAC_SECRET: "c".repeat(31), SITE_GUIDES_RESEAU_SECRET: "court" })).toBeNull();
  });
  it("clé du site trop courte, absente, ou adresse invalide : rien", () => {
    expect(epinglesSiteDepuisEnv({ SITE_VIDEOS_URL: "https://axion-ia.com", SITE_GUIDES_RESEAU_SECRET: "court" })).toBeNull();
    expect(epinglesSiteDepuisEnv({ SITE_GUIDES_RESEAU_SECRET: CLE_SITE })).toBeNull();
    expect(epinglesSiteDepuisEnv({ SITE_VIDEOS_URL: "ftp://x", SITE_GUIDES_RESEAU_SECRET: CLE_SITE })).toBeNull();
  });
});

