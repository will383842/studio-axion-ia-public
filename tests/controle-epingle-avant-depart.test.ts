/**
 * CONTRÔLE AVANT DÉPART d'une épingle : un cas par règle (bloquant 1 à 9, avertissement 10 à 14), l'interrupteur, le doute réseau,
 * la lecture de la page à la périphérie (jamais dans le domaine), le refus à la validation et à l'envoi Zernio.
 * Données fictives : la page est fabriquée ici, aucun réseau.
 */
import { describe, expect, it, vi } from "vitest";
import { controlerEpingleAvantDepart, type EntreeControleDepart, type PageLue, type ResultatControleDepart } from "@/domaine/epingles/controle-avant-depart";
import { controlerEpingleEdge, controlerDemandeAvantEnvoi } from "@/services/epingles/controle-epingle-depart";
import { lirePageCible, lireSitemaps, viderCacheLecturePage } from "@/services/epingles/lecture-page-cible";
import { validerEntree } from "@/services/valider-entree";
import { creerPublicationZernio } from "@/fournisseurs/publication/zernio";
import { creerFauxClientZernio, CLE_FICTIVE } from "./zernio/aides/faux-zernio";

const MAINTENANT = "2026-11-10T08:00:00Z";
const LIEN = "https://axion-ia.com/fr/blog/formation-ia-dirigeants";
const TITRE = "Formation IA 2026 : le guide pour dirigeants de PME";
const ALT = `Visuel vertical bleu et orange montrant un dirigeant devant un tableau de bord, avec le titre ${TITRE} inscrit en grand au centre.`;

interface OptionsPage {
  h1?: string; h1Multiple?: boolean; canonical?: string | null; robots?: string; mots?: number; ld?: string[]; titre?: string; meta?: string; h2?: number;
  date?: string; visible?: boolean; ogLargeur?: string | null; ogType?: string; publie?: boolean; main?: boolean; texteMain?: string; img?: string;
}
const LD = (t: string, extra = "") => `<script type="application/ld+json">{"@context":"https://schema.org","@type":"${t}"${extra}}</script>`;
const BLOCS_BLOG = [LD("Organization"), LD("BreadcrumbList"), LD("BlogPosting", `,"dateModified":"2026-10-01"`)];

function html(o: OptionsPage = {}): string {
  const corps = o.texteMain ?? Array.from({ length: o.mots ?? 600 }, (_, i) => ["formation", "dirigeants", "entreprise", "automatisation", "agent", "chatbot"][i % 6]).join(" ");
  const h2 = Array.from({ length: o.h2 ?? 3 }, (_, i) => `<h2>Partie ${i + 1}</h2>`).join("");
  const titre = o.titre ?? "Formation IA pour dirigeants : le guide complet";
  const meta = o.meta ?? "Découvrez comment une formation IA aide les dirigeants de PME à gagner du temps : méthode, étapes, erreurs à éviter et exemples concrets à appliquer.";
  const canonical = o.canonical === null ? "" : `<link rel="canonical" href="${o.canonical ?? LIEN}">`;
  const date = o.date ?? "2026-10-01";
  const blocs = (o.ld ?? [LD("Organization"), LD("BreadcrumbList"), LD("BlogPosting", `,"dateModified":"${date}"`)]).join("");
  const og = o.ogLargeur === null ? "" : `<meta property="og:image" content="https://axion-ia.com/og.png"><meta property="og:image:width" content="${o.ogLargeur ?? "1200"}">`;
  const tete = `<title>${titre}</title><meta name="description" content="${meta}">${o.robots ? `<meta name="robots" content="${o.robots}">` : ""}${canonical}${og}<meta property="og:type" content="${o.ogType ?? "article"}">${o.publie === false ? "" : `<meta property="article:published_time" content="2026-01-02">`}${blocs}`;
  const h1 = `<h1>${o.h1 ?? "Formation IA 2026 pour dirigeants"}</h1>${o.h1Multiple ? "<h1>Second titre</h1>" : ""}`;
  const dateVisible = o.visible === false ? "" : `<time datetime="${date}">1 octobre 2026</time>`;
  const main = `${h1}${dateVisible}${h2}<p>${corps}</p>${o.img ?? ""}`;
  return `<!doctype html><html><head>${tete}</head><body>${o.main === false ? main : `<main>${main}</main>`}</body></html>`;
}
const lue = (o: OptionsPage = {}, p: Partial<Extract<PageLue, { etat: "lue" }>> = {}): PageLue => ({ etat: "lue", statut: 200, redirigee: false, html: html(o), ...p });
const SITEMAPS = { pages: [LIEN], pagesAvecImage: [LIEN] };

const entree = (p: Partial<EntreeControleDepart> = {}, ep: Partial<EntreeControleDepart["epingle"]> = {}): EntreeControleDepart => ({
  reseau: "pinterest",
  epingle: { id: "vis_a", titre: TITRE, texteAlternatif: ALT, lien: LIEN, dateEnvoi: "2026-11-12T10:00:00Z", ...ep },
  page: lue(),
  sitemaps: SITEMAPS,
  autres: [],
  maintenant: MAINTENANT,
  ...p,
});
const regles = (r: ResultatControleDepart, g: "bloquants" | "avertissements" = "bloquants") => r[g].map((c) => c.regle);
const bloque = (e: EntreeControleDepart, regle: number) => { const r = controlerEpingleAvantDepart(e); expect(regles(r), JSON.stringify(r.bloquants)).toContain(regle); expect(r.ok).toBe(false); };
const avertit = (e: EntreeControleDepart, regle: number) => { const r = controlerEpingleAvantDepart(e); expect(regles(r, "avertissements"), JSON.stringify(r.avertissements)).toContain(regle); expect(regles(r)).not.toContain(regle); };

describe("page conforme", () => {
  it("rien de bloquant, aucun avertissement", () => {
    const r = controlerEpingleAvantDepart(entree());
    expect(r.bloquants).toEqual([]);
    expect(r.avertissements).toEqual([]);
    expect(r.ok).toBe(true);
  });
});

describe("bloquant — règles 1 à 9", () => {
  it("1 · lien : domaine, /fr/, paramètres autres que utm_*", () => {
    bloque(entree({}, { lien: "https://axion-ia.com/fr/blog/x?ref=a" }), 1);
    bloque(entree({}, { lien: "https://axion-ia.com/blog/x" }), 1);
    bloque(entree({}, { lien: "https://autre.fr/fr/blog/x" }), 1);
    const ok = controlerEpingleAvantDepart(entree({}, { lien: `${LIEN}?utm_source=pinterest&utm_medium=social` }));
    expect(regles(ok)).not.toContain(1);
  });
  it("1 · la page doit répondre 200 sans redirection", () => {
    bloque(entree({ page: lue({}, { statut: 404 }) }), 1);
    bloque(entree({ page: lue({}, { statut: 301, redirigee: true }) }), 1);
    bloque(entree({ page: lue({}, { redirigee: true }) }), 1);
  });
  it("2 · noindex (balise ou en-tête), canonical absente, double ou différente", () => {
    bloque(entree({ page: lue({ robots: "noindex, follow" }) }), 2);
    bloque(entree({ page: lue({}, { xRobotsTag: "noindex" }) }), 2);
    bloque(entree({ page: lue({ canonical: null }) }), 2);
    bloque(entree({ page: lue({ canonical: "https://axion-ia.com/fr/blog/autre" }) }), 2);
    const double = html().replace("</head>", `<link rel="canonical" href="${LIEN}"></head>`);
    bloque(entree({ page: { etat: "lue", statut: 200, redirigee: false, html: double } }), 2);
  });
  it("2 · la canonical avec un utm_ ou un « / » final reste égale", () => {
    expect(regles(controlerEpingleAvantDepart(entree({ page: lue({ canonical: `${LIEN}/` }) })))).not.toContain(2);
  });
  it("3 · texte du main de moins de 3000 caractères (ou pas de main)", () => {
    bloque(entree({ page: lue({ mots: 50 }) }), 3);
    bloque(entree({ page: lue({ main: false }) }), 3);
  });
  it("4 · un seul H1, sans mot collé ni mot de plus de 25 lettres", () => {
    bloque(entree({ page: lue({ h1Multiple: true }) }), 4);
    bloque(entree({ page: lue({ h1: "FormationIA pour dirigeants" }) }), 4);
    bloque(entree({ page: lue({ h1: `Formation ${"a".repeat(26)}` }) }), 4);
    expect(regles(controlerEpingleAvantDepart(entree({ page: lue({ h1: "Formation IA pour dirigeants" }) })))).not.toContain(4);
  });
  it("5 · JSON-LD : bloc illisible, type manquant (Service pour une page de service)", () => {
    const avecJson = { reglages: { jsonLdBloquant: true } };
    bloque(entree({ ...avecJson, page: lue({ ld: [...BLOCS_BLOG, `<script type="application/ld+json">{ pas du json </script>`] }) }), 5);
    bloque(entree({ ...avecJson, page: lue({ ld: [LD("Organization"), LD("BlogPosting")] }) }), 5);
    const service = entree({ ...avecJson, page: lue({ ld: BLOCS_BLOG }) }, { lien: "https://axion-ia.com/fr/services/audit-ia" });
    const r = controlerEpingleAvantDepart({ ...service, page: lue({ canonical: "https://axion-ia.com/fr/services/audit-ia", ld: BLOCS_BLOG }) });
    expect(r.bloquants.some((c) => c.regle === 5 && c.message.includes("Service"))).toBe(true);
  });
  it("5 · par défaut la règle 5 n'est qu'un avertissement", () => {
    const r = controlerEpingleAvantDepart(entree({ page: lue({ ld: [LD("Organization")] }) }));
    expect(regles(r)).not.toContain(5);
    expect(regles(r, "avertissements")).toContain(5);
    expect(r.ok).toBe(true);
  });
  it("5 · lecture d'un @graph : les types y sont trouvés", () => {
    const graphe = `<script type="application/ld+json">{"@graph":[{"@type":"Organization"},{"@type":"BreadcrumbList"},{"@type":"BlogPosting","dateModified":"2026-10-01"}]}</script>`;
    const r = controlerEpingleAvantDepart(entree({ reglages: { jsonLdBloquant: true }, page: lue({ ld: [graphe] }) }));
    expect(regles(r)).not.toContain(5);
  });
  it("6 · titre trop court ou trop long, sans mot-clé dans les 40 premiers caractères, année plus ancienne que le H1", () => {
    bloque(entree({}, { titre: "Formation IA 2026" }), 6);
    bloque(entree({}, { titre: `Formation IA 2026 ${"mot ".repeat(25)}` }), 6);
    bloque(entree({}, { titre: "Un guide complet et détaillé pour les dirigeants de PME en IA" }), 6);
    bloque(entree({}, { titre: "Formation IA 2025 : le guide pour dirigeants de PME" }), 6);
  });
  it("6 · mot-clé accepté : chatbot, automatisation", () => {
    for (const t of ["Chatbot 2026 : le guide pour dirigeants de PME à lire", "Automatisation 2026 : le guide pour dirigeants de PME"]) {
      expect(regles(controlerEpingleAvantDepart(entree({}, { titre: t })))).not.toContain(6);
    }
  });
  it("7 · texte alternatif trop court, formule générique, sans le titre inscrit", () => {
    bloque(entree({}, { texteAlternatif: "Un dirigeant devant un tableau de bord." }), 7);
    bloque(entree({}, { texteAlternatif: `Image verticale avec le titre ${TITRE} et l'adresse axion-ia.com` }), 7);
    bloque(entree({}, { texteAlternatif: "Visuel vertical bleu et orange montrant un dirigeant devant un tableau de bord, avec un grand titre inscrit au centre de l'image." }), 7);
    bloque(entree({}, { texteAlternatif: `${ALT} ${"x".repeat(500)}` }), 7);
  });
  it("8 · sujet absent de la page", () => {
    bloque(entree({ page: lue({ h1: "Cuisine de saison", texteMain: "cuisine jardin voyage ".repeat(200) }) }), 8);
  });
  it("9 · titre déjà pris par une autre épingle", () => {
    bloque(entree({ autres: [{ id: "vis_b", titre: TITRE.toUpperCase(), lien: "https://axion-ia.com/fr/blog/autre" }] }), 9);
  });
  it("9 · plus de 3 épingles à venir sur la même page la même semaine ; une autre semaine ne compte pas", () => {
    const meme = (i: number, jour: string) => ({ id: `vis_${i}`, titre: `Autre titre numéro ${i}`, lien: `${LIEN}?utm_source=x`, dateEnvoi: `2026-11-${jour}T10:00:00Z` });
    bloque(entree({ autres: [meme(1, "10"), meme(2, "11"), meme(3, "13")] }), 9);
    expect(regles(controlerEpingleAvantDepart(entree({ autres: [meme(1, "10"), meme(2, "11")] })))).not.toContain(9);
    expect(regles(controlerEpingleAvantDepart(entree({ autres: [meme(1, "17"), meme(2, "18"), meme(3, "19")] })))).not.toContain(9);
  });
});

describe("avertissement — règles 10 à 14 (l'épingle part)", () => {
  it("10 · title, meta description (longueur, « … » final), moins de 3 H2", () => {
    avertit(entree({ page: lue({ titre: "Trop court" }) }), 10);
    avertit(entree({ page: lue({ meta: "Trop courte." }) }), 10);
    avertit(entree({ page: lue({ meta: `${"Une description assez longue pour passer la borne basse. ".repeat(2)}et elle finit coupée…` }) }), 10);
    avertit(entree({ page: lue({ h2: 2 }) }), 10);
  });
  it("11 · page absente des sitemaps, ou du sitemap des images", () => {
    avertit(entree({ sitemaps: { pages: [], pagesAvecImage: [] } }), 11);
    avertit(entree({ sitemaps: { pages: [LIEN], pagesAvecImage: [] } }), 11);
    avertit(entree({ sitemaps: undefined }), 11);
  });
  it("12 · infographie : image avec alt français et ImageObject complet", () => {
    avertit(entree({}, { infographie: true }), 12);
    const complet = LD("ImageObject", `,"contentUrl":"https://axion-ia.com/i.png","width":1000,"height":1500,"caption":"Légende","license":"https://axion-ia.com/licence"`);
    const page = lue({ ld: [...BLOCS_BLOG, complet], img: `<img src="/i.png" alt="Schéma des étapes de la formation pour les dirigeants">` });
    expect(controlerEpingleAvantDepart(entree({ page }, { infographie: true })).avertissements.filter((c) => c.regle === 12)).toEqual([]);
  });
  it("12 bis · l'image de CETTE épingle est sur la page (figure, img, ImageObject complet) : sinon avertissement", () => {
    const id = "vis_ep-abc123";
    const sur = { imageSurSite: { visuelId: id } };
    const figure = `<figure data-epingle="${id}"><img src="https://axion-ia.com/image-bank/ia-comptable.webp" width="1000" height="1500" loading="lazy" alt="${"Infographie en cinq étapes pour préparer un agent conversationnel. ".repeat(2)}"><figcaption>Cinq étapes</figcaption></figure>`;
    const ld = LD("ImageObject", `,"@id":"${LIEN}#infographie-${id}","contentUrl":"https://axion-ia.com/image-bank/ia-comptable.webp","width":1000,"height":1500,"caption":"Cinq étapes","license":"https://axion-ia.com/fr/mentions-legales#licence-images","creditText":"Axion IA SAS","author":{"@type":"Organization","name":"Axion IA SAS"}`);
    const lacunes = (r: ResultatControleDepart) => r.avertissements.filter((c) => c.regle === 12 && c.code === "12bis");
    // Sans demande du site (épingle sans `imageSurSite`) : la règle ne s'applique pas.
    expect(lacunes(controlerEpingleAvantDepart(entree()))).toEqual([]);
    // Absente de la page : avertissement.
    expect(lacunes(controlerEpingleAvantDepart(entree({}, sur)))).toHaveLength(1);
    // Complète : aucun constat.
    expect(lacunes(controlerEpingleAvantDepart(entree({ page: lue({ ld: [...BLOCS_BLOG, ld], img: figure }) }, sur)))).toEqual([]);
    // Figure sans ImageObject `#infographie-<id>` : avertissement.
    expect(lacunes(controlerEpingleAvantDepart(entree({ page: lue({ img: figure }) }, sur)))).toHaveLength(1);
    // ImageObject sans `license` : avertissement (exigée aussi pour la photo de Williams).
    const sansLicence = ld.replace(/"license":"[^"]*",/, "");
    expect(lacunes(controlerEpingleAvantDepart(entree({ page: lue({ ld: [...BLOCS_BLOG, sansLicence], img: figure }) }, sur)))).toHaveLength(1);
    // Plus ancienne que les 8 plus récentes de sa page : « hors plafond », avertissement, jamais bloquant même réglage allumé.
    const horsPlafond = controlerEpingleAvantDepart(entree({ reglages: { imageSurPageBloquant: true } }, { imageSurSite: { visuelId: id, rang: 9 } }));
    expect(lacunes(horsPlafond).map((c) => c.message).join(" ")).toContain("hors plafond");
    expect(horsPlafond.bloquants).toEqual([]);
  });
  it("12 bis · bloquante seulement derrière le réglage, jamais sur doute réseau", () => {
    const sur = { imageSurSite: { visuelId: "vis_ep-abc123" } };
    const sansReglage = controlerEpingleAvantDepart(entree({}, sur));
    expect(sansReglage.bloquants).toEqual([]);
    expect(sansReglage.ok).toBe(true);
    const bloquante = controlerEpingleAvantDepart(entree({ reglages: { imageSurPageBloquant: true } }, sur));
    expect(bloquante.bloquants.some((c) => c.regle === 12 && c.code === "12bis")).toBe(true);
    expect(bloquante.ok).toBe(false);
    const doute = controlerEpingleAvantDepart(entree({ page: { etat: "incertaine", raison: "délai dépassé" }, reglages: { imageSurPageBloquant: true } }, sur));
    expect(doute.bloquants).toEqual([]);
  });
  it("13 · dateModified de plus de 12 mois, date visible absente", () => {
    avertit(entree({ page: lue({ date: "2025-01-01" }) }), 13);
    avertit(entree({ page: lue({ visible: false }) }), 13);
  });
  it("14 · og:image trop étroite, blog sans og:type article ni article:published_time", () => {
    avertit(entree({ page: lue({ ogLargeur: "600" }) }), 14);
    avertit(entree({ page: lue({ ogType: "website" }) }), 14);
    avertit(entree({ page: lue({ publie: false }) }), 14);
  });
  it("un avertissement ne bloque jamais", () => {
    expect(controlerEpingleAvantDepart(entree({ page: lue({ titre: "Court", h2: 0, date: "2020-01-01" }), sitemaps: undefined })).ok).toBe(true);
  });
});

describe("interrupteur, doute réseau, autres réseaux", () => {
  it("interrupteur éteint : tout est signalé, rien ne bloque", () => {
    const r = controlerEpingleAvantDepart(entree({ reglages: { bloquantes: false }, page: lue({ robots: "noindex" }) }));
    expect(r.ok).toBe(true);
    expect(regles(r, "avertissements")).toContain(2);
  });
  it("page illisible (doute réseau) : on avertit, on ne bloque pas", () => {
    const r = controlerEpingleAvantDepart(entree({ page: { etat: "incertaine", raison: "lecture impossible ou trop lente" } }));
    expect(r.ok).toBe(true);
    expect(r.incertain).toBe(true);
    expect(r.avertissements[0].message).toContain("non vérifiée");
  });
  it("page illisible : un lien faux ou un titre faux bloquent quand même (aucune lecture nécessaire)", () => {
    const doute: PageLue = { etat: "incertaine", raison: "délai" };
    bloque(entree({ page: doute }, { lien: "https://autre.fr/fr/x" }), 1);
    bloque(entree({ page: doute }, { titre: "Court" }), 6);
  });
  it("autres réseaux : seules les règles 1 et 2 s'appliquent", () => {
    const r = controlerEpingleAvantDepart({ ...entree({ reseau: "linkedin", page: lue({ mots: 10, h1Multiple: true, ld: [] }) }) });
    expect(r.ok).toBe(true);
    const noindex = controlerEpingleAvantDepart({ ...entree({ reseau: "instagram", page: lue({ robots: "noindex" }) }) });
    expect(regles(noindex)).toEqual([2]);
  });
});

describe("lecture à la périphérie", () => {
  const rep = (statut: number, corps = "", entetes: Record<string, string> = {}) => async () => ({ status: statut, headers: new Headers(entetes), text: async () => corps }) as Pick<Response, "status" | "headers" | "text">;
  it("200, redirection constatée, 5xx = doute", async () => {
    viderCacheLecturePage();
    expect(await lirePageCible(LIEN, { http: rep(200, "<html></html>"), cacheMs: 0 })).toMatchObject({ etat: "lue", statut: 200, redirigee: false });
    expect(await lirePageCible(LIEN, { http: rep(301, "", { location: "/x" }), cacheMs: 0 })).toMatchObject({ etat: "lue", statut: 301, redirigee: true });
    expect(await lirePageCible(LIEN, { http: rep(503), cacheMs: 0 })).toMatchObject({ etat: "incertaine" });
  });
  it("délai dépassé ou erreur réseau = doute, jamais d'exception", async () => {
    const lent = (_u: string, o: { signal: AbortSignal }) => new Promise<never>((_, rejeter) => o.signal.addEventListener("abort", () => rejeter(new Error("abort"))));
    expect(await lirePageCible(LIEN, { http: lent, delaiMs: 10, cacheMs: 0 })).toMatchObject({ etat: "incertaine" });
    expect(await lirePageCible(LIEN, { http: async () => { throw new Error("réseau"); }, cacheMs: 0 })).toMatchObject({ etat: "incertaine" });
  });
  it("cache court : une seule lecture dans la minute", async () => {
    viderCacheLecturePage();
    const http = vi.fn(rep(200, "<html></html>"));
    await lirePageCible(LIEN, { http, maintenant: () => 1000 });
    await lirePageCible(LIEN, { http, maintenant: () => 2000 });
    expect(http).toHaveBeenCalledTimes(1);
    await lirePageCible(LIEN, { http, maintenant: () => 100_000 });
    expect(http).toHaveBeenCalledTimes(2);
  });
  it("sitemaps : pages et pages avec image ; illisible = undefined", async () => {
    viderCacheLecturePage();
    const xml = `<urlset><url><loc>${LIEN}</loc><image:image><image:loc>x</image:loc></image:image></url><url><loc>https://axion-ia.com/fr/b</loc></url></urlset>`;
    expect(await lireSitemaps("axion-ia.com", { http: rep(200, xml), cacheMs: 0 })).toEqual({ pages: [LIEN, "https://axion-ia.com/fr/b"], pagesAvecImage: [LIEN] });
    expect(await lireSitemaps("axion-ia.com", { http: rep(404), cacheMs: 0 })).toBeUndefined();
  });
  it("le domaine ne contient aucun appel réseau", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/domaine/epingles/controle-avant-depart.ts", "utf8");
    expect(source).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|node:http|node:https|Date\.now\s*\(|new Date\(\)/);
  });
});

describe("assemblage serveur (injecté)", () => {
  const deps = (page: PageLue, reglages: Record<string, unknown> = {}) => ({ lirePage: async () => page, lireSitemaps: async () => SITEMAPS, lireReglage: async (c: string) => reglages[c], maintenant: () => MAINTENANT });
  const demande = () => ({ reseau: "pinterest", epingle: { id: "vis_a", titre: TITRE, texteAlternatif: ALT, lien: LIEN, dateEnvoi: "2026-11-12T10:00:00Z" } });
  it("allumé par défaut : une page en noindex bloque", async () => {
    expect((await controlerEpingleEdge(demande(), deps(lue({ robots: "noindex" })))).ok).toBe(false);
  });
  it("réglage éteint (false) : plus de blocage, avertissement", async () => {
    const r = await controlerEpingleEdge(demande(), deps(lue({ robots: "noindex" }), { "publication.controle_epingle_actif": false }));
    expect(r.ok).toBe(true);
    expect(regles(r, "avertissements")).toContain(2);
  });
  it("réglage illisible : le défaut (allumé) s'applique", async () => {
    const d = { ...deps(lue({ robots: "noindex" })), lireReglage: async () => { throw new Error("base"); } };
    expect((await controlerEpingleEdge(demande(), d)).ok).toBe(false);
  });
  it("une panne de lecture ne bloque pas", async () => {
    const d = { ...deps(lue()), lirePage: async (): Promise<PageLue> => { throw new Error("panne"); } };
    const r = await controlerEpingleEdge(demande(), d);
    expect(r.ok).toBe(true);
    expect(r.incertain).toBe(true);
  });
  it("autre réseau : sans lien du site rien n'est contrôlé ; avec un lien, règles 1 et 2", async () => {
    const d = deps(lue({ robots: "noindex" }));
    expect(await controlerDemandeAvantEnvoi({ reseau: "linkedin", texte: "Bonjour", date: MAINTENANT }, d)).toBeUndefined();
    const r = await controlerDemandeAvantEnvoi({ reseau: "linkedin", texte: "Bonjour", premierCommentaire: `À lire : ${LIEN}.`, date: MAINTENANT }, d);
    expect(r && regles(r)).toEqual([2]);
  });
  it("une story n'est jamais contrôlée", async () => {
    expect(await controlerDemandeAvantEnvoi({ reseau: "pinterest", texte: "", date: MAINTENANT, story: true, epingle: { titre: TITRE, lien: LIEN } }, deps(lue()))).toBeUndefined();
  });
});

describe("branchements : validation au calendrier et envoi Zernio", () => {
  const refus: ResultatControleDepart = { ok: false, bloquants: [{ regle: 2, gravite: "bloquant", message: "La page est en noindex : elle ne sera pas indexée." }], avertissements: [], incertain: false };
  const creneau = { id: "cre_1", statut: "a_valider", heuresParReseau: { pinterest: "2026-11-12T10:00:00Z" }, visuelId: "vis_a" } as never;
  const base = (controlerEpingle?: () => Promise<ResultatControleDepart | undefined>) => ({
    obtenir: async () => creneau,
    enregistrer: vi.fn(async (c) => c),
    reglagesOuverts: async () => false,
    controlerEpingle,
  });

  it("validation : un constat bloquant refuse, rien n'est écrit, la raison est en français", async () => {
    const deps = base(async () => refus);
    const r = await validerEntree(deps, "cre_1", "studio", new Date(MAINTENANT));
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.message).toContain("noindex");
    expect(deps.enregistrer).not.toHaveBeenCalled();
  });
  it("validation : une panne du contrôle ne bloque pas ; un avertissement est dit dans le libellé", async () => {
    expect((await validerEntree(base(async () => { throw new Error("x"); }), "cre_1", "studio", new Date(MAINTENANT))).ok).toBe(true);
    const avert: ResultatControleDepart = { ok: true, bloquants: [], incertain: false, avertissements: [{ regle: 10, gravite: "avertissement", message: "Moins de 3 H2." }] };
    const r = await validerEntree(base(async () => avert), "cre_1", "studio", new Date(MAINTENANT));
    expect(r.ok && r.libelle).toContain("Moins de 3 H2.");
  });
  it("validation : sans contrôle branché, comportement inchangé", async () => {
    expect((await validerEntree(base(), "cre_1", "studio", new Date(MAINTENANT))).ok).toBe(true);
  });

  const demandeZernio = () => ({ reseau: "pinterest", texte: "Description", date: "2026-11-12T10:00:00Z", fichierCle: "https://exemple.test/a.png", cible: "acc:pin:111", cleEnvoi: "c".repeat(64), images: [{ url: "https://exemple.test/a.png", texteAlternatif: ALT }], epingle: { titre: TITRE, lien: LIEN } }) as never;
  it("envoi Zernio : un constat bloquant refuse avant tout appel réseau", async () => {
    const t = creerFauxClientZernio([]);
    const pub = creerPublicationZernio(CLE_FICTIVE, { clientPret: t.client, maintenant: t.horloge.maintenant, lirePinterestActif: async () => true, lireDomaineSite: async () => "axion-ia.com", lirePremierCommentaireCoupe: async () => false, lireSeoGeoActif: async () => false, controleAvantDepart: async () => refus });
    await expect(pub.envoyer(demandeZernio())).rejects.toMatchObject({ code: "refuse", message: expect.stringContaining("noindex") });
    expect(t.faux.appels).toEqual([]);
  });
  it("envoi Zernio : un contrôle qui plante n'empêche pas l'envoi d'aller au réseau", async () => {
    const t = creerFauxClientZernio([]);
    const pub = creerPublicationZernio(CLE_FICTIVE, { clientPret: t.client, maintenant: t.horloge.maintenant, lirePinterestActif: async () => true, lireDomaineSite: async () => "axion-ia.com", lirePremierCommentaireCoupe: async () => false, lireSeoGeoActif: async () => false, controleAvantDepart: async () => { throw new Error("panne"); } });
    const e = await pub.envoyer(demandeZernio()).catch((x: Error) => x);
    // L'envoi est allé jusqu'à la lecture du média (étape suivante) : le contrôle en panne n'a rien bloqué.
    expect(String(e instanceof Error ? e.message : e)).toContain("média");
  });
});
