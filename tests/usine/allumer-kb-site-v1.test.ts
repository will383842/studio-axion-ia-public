/**
 * ALLUMER-KB-SITE-v1 : la porte de lecture des faits du site (`kb_site.lecture.actif`, fiche KB-02) est ALLUMÉE par
 * défaut dans le code. Sans réglage en base, `chercherFaitsSite` lit le site ; un `false` ÉCRIT en base l'éteint ; le
 * réglage est relu à chaque recherche (bascule sans redémarrage). Seul le booléen exact `true` allume : une valeur
 * écrite `"true"` ou `1` laisse la porte éteinte, comme avant, et une lecture de réglage qui échoue reste éteinte
 * (défaut sûr, jamais d'exception).
 * Sans `SITE_KB_URL` : aucun effet et aucune erreur — aucun appel ne part, la fonction rend « éteinte ».
 * Rien d'autre n'est allumé : la Méthode du site (`kb_site.methode.actif`, fiche KB-05c) reste ÉTEINTE.
 *
 * COÛT PAR VIDÉO QUE LE CODE PERMET : 0 € — cette porte ne dépense rien et ne touche aucun plafond de coût existant :
 * aucun fournisseur, aucun appel payant, un seul GET par recherche, déclenché par un geste humain (écran Réglages ›
 * Base de connaissances, ou le bouton du gardien des chiffres), plafonné à 20 appels par minute.
 * Doubles seulement : faux serveur (fetch injecté), dépôts en mémoire, aucun appel réel.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const { chercherFaitsSite, lectureSiteDisponible, lireMethodeSite, REGLAGE_LECTURE_SITE, REGLAGE_METHODE_SITE, reinitialiserCadenceSite } = await import("@/services/kb-site");

const RACINE = join(__dirname, "..", "..");
const SITE = "https://site.exemple.fr";
const ENV = { SITE_KB_URL: SITE };
const SECRET = "x".repeat(40);

/** Un fait de la forme exacte attendue par la porte (toute autre forme est refusée). */
const FAIT = { entryId: "e-1", translationId: "t-1", type: "faq", slug: "question-1", title: "Fait fictif", excerpt: "Un extrait neutre.", locale: "fr", rank: 0.5 };

function fauxSite(corps: unknown = { hits: [FAIT], total: 1 }) {
  const appels: string[] = [];
  const f = vi.fn(async (entree: RequestInfo | URL) => {
    appels.push(String(entree));
    return new Response(JSON.stringify(corps), { status: 200 });
  });
  return { f: f as unknown as typeof fetch, mock: f, appels };
}

beforeEach(() => {
  reinitialiserDepots();
  reinitialiserCadenceSite();
});

describe("(a) sans réglage en base : allumée", () => {
  it("rien en base : la porte est ouverte, un seul GET, le fait est rendu", async () => {
    const s = fauxSite();
    const r = await chercherFaitsSite("relances", { env: ENV, fetchImpl: s.f });
    expect(s.mock).toHaveBeenCalledTimes(1);
    expect(r.etat).toBe("ok");
    expect(r.faits.map((h) => h.entryId)).toEqual(["e-1"]);
  });

  it("l'écran voit la porte allumée (lectureSiteDisponible)", async () => {
    expect(await lectureSiteDisponible(ENV)).toEqual({ allumee: true, adresse: true });
  });

  it("le seul appel réseau est la recherche du site (aucun appel payant)", async () => {
    const s = fauxSite();
    await chercherFaitsSite("forfait", { env: ENV, fetchImpl: s.f });
    expect(s.appels).toHaveLength(1);
    const u = new URL(s.appels[0]!);
    expect(u.origin + u.pathname).toBe(`${SITE}/api/internal/kb/search`);
  });
});

describe("(b) un `false` écrit l'éteint", () => {
  it("`false` en base : éteinte, zéro appel", async () => {
    await ecrireParametre(REGLAGE_LECTURE_SITE, false);
    const s = fauxSite();
    const r = await chercherFaitsSite("relances", { env: ENV, fetchImpl: s.f });
    expect(s.mock).toHaveBeenCalledTimes(0);
    expect(r.etat).toBe("eteinte");
    expect(r.faits).toEqual([]);
    expect(await lectureSiteDisponible(ENV)).toEqual({ allumee: false, adresse: true });
  });

  it("le réglage est relu à chaque recherche (bascule sans redémarrage)", async () => {
    const s = fauxSite();
    expect((await chercherFaitsSite("a", { env: ENV, fetchImpl: s.f })).etat).toBe("ok"); // rien en base = allumée
    await ecrireParametre(REGLAGE_LECTURE_SITE, false);
    expect((await chercherFaitsSite("a", { env: ENV, fetchImpl: s.f })).etat).toBe("eteinte");
    await ecrireParametre(REGLAGE_LECTURE_SITE, true);
    expect((await chercherFaitsSite("a", { env: ENV, fetchImpl: s.f })).etat).toBe("ok");
    expect(s.mock).toHaveBeenCalledTimes(2);
  });

  const valeurs: [string, unknown][] = [
    ["« true » texte", "true"],
    ["1", 1],
  ];
  for (const [nom, valeur] of valeurs) {
    it(`valeur écrite ${nom} : éteinte (seul le booléen exact \`true\` allume)`, async () => {
      await ecrireParametre(REGLAGE_LECTURE_SITE, valeur);
      const s = fauxSite();
      expect((await chercherFaitsSite("relances", { env: ENV, fetchImpl: s.f })).etat).toBe("eteinte");
      expect(s.mock).toHaveBeenCalledTimes(0);
    });
  }

  it("lecture du réglage impossible : éteinte, zéro appel, aucune exception", async () => {
    const panne = vi.spyOn(depots().parametres, "obtenir").mockRejectedValue(new Error("base absente"));
    const s = fauxSite();
    const r = await chercherFaitsSite("relances", { env: ENV, fetchImpl: s.f });
    panne.mockRestore();
    expect(r.etat).toBe("eteinte");
    expect(r.faits).toEqual([]);
    expect(s.mock).toHaveBeenCalledTimes(0);
  });
});

describe("(c) sans SITE_KB_URL : aucun effet et aucune erreur", () => {
  const cas: [string, Record<string, string | undefined>][] = [
    ["absente", {}],
    ["vide", { SITE_KB_URL: "" }],
    ["invalide", { SITE_KB_URL: "n'importe quoi" }],
    ["non http", { SITE_KB_URL: "ftp://site.exemple.fr" }],
  ];
  for (const [nom, env] of cas) {
    it(`adresse ${nom} : éteinte, zéro appel, aucun rejet`, async () => {
      const s = fauxSite();
      const r = await chercherFaitsSite("relances", { env, fetchImpl: s.f });
      expect(s.mock).toHaveBeenCalledTimes(0);
      expect(r.etat).toBe("eteinte");
      expect(r.faits).toEqual([]);
      expect(r.message.length).toBeGreaterThan(0);
    });
  }

  it("l'écran le dit sans erreur : allumée, mais adresse absente", async () => {
    expect(await lectureSiteDisponible({})).toEqual({ allumee: true, adresse: false });
  });
});

describe("(d) rien d'autre n'est allumé, et la description donne le coût", () => {
  it("la Méthode du site reste éteinte : zéro appel", async () => {
    const s = fauxSite({ items: [] });
    const r = await lireMethodeSite("relances", { env: { ...ENV, METHODE_STUDIO_SECRET: SECRET }, fetchImpl: s.f });
    expect(REGLAGE_METHODE_SITE).toBe("kb_site.methode.actif");
    expect(r.etat).toBe("eteinte");
    expect(s.mock).toHaveBeenCalledTimes(0);
  });

  it("l'inventaire porte l'entrée allumée et garde la Méthode éteinte", () => {
    const inventaire = readFileSync(join(RACINE, "tests/usine/inventaire/site-et-visuels.test.ts"), "utf8");
    expect(inventaire).toContain('{ cle: "kb_site.lecture.actif", etat: "allume", appel: "src/services/kb-site.ts", motif: /REGLAGE_LECTURE_SITE, true\\)\\) === true/');
    expect(inventaire).toContain('{ cle: "kb_site.methode.actif", etat: "eteint"');
  });

  it("la description de la porte donne le coût par vidéo que le code permet : 0 €", () => {
    expect(readFileSync(join(RACINE, "src/services/kb-site.ts"), "utf8")).toMatch(/COÛT PAR VIDÉO QUE LE CODE PERMET : 0 €/);
  });
});
