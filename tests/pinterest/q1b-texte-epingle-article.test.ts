/**
 * Q1b · texte Pinterest d'un article : titre, description (question puis réponse, coupée en fin de phrase), texte
 * alternatif et image, contrôlés par les règles existantes ; bout en bout avec la lecture du lot.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { lireLotEpingles } from "@/domaine/epingles/format-lot";
import { ligneLotImageArticle } from "@/services/epingles/fabriquer-image-article";
import { texteEpingleArticle, type ArticlePourEpingle, type OptionsTexteEpingle } from "@/services/epingles/texte-epingle-article";

vi.mock("server-only", () => ({}));

const DOMAINE = "exemple.fr";
const URL_ARTICLE = "https://exemple.fr/fr/blog/devis-plus-rapides";
const OPTIONS: OptionsTexteEpingle = { domaineSite: DOMAINE, contenuIA: true };

const article = (p: Partial<ArticlePourEpingle> = {}): ArticlePourEpingle => ({
  titre: "Devis automatique : gagner du temps chaque semaine",
  motCle: "devis automatique",
  question: "Comment gagner du temps sur vos devis chaque semaine ?",
  reponse:
    "Un devis automatique bien réglé évite les oublis et accélère la relance. Vous choisissez les modèles, l'outil prépare les lignes, puis vous validez chaque envoi. La méthode reste simple et garde le dirigeant aux commandes.",
  url: URL_ARTICLE,
  ...p,
});

/** Refus attendu : aucune pièce partielle (ni texte, ni image). */
function refus(a: ArticlePourEpingle): string[] {
  const r = texteEpingleArticle(a, OPTIONS);
  expect(r.ok).toBe(false);
  if (r.ok) throw new Error("refus attendu");
  expect("texte" in r).toBe(false);
  expect("image" in r).toBe(false);
  return r.raisons;
}

describe("Q1b · article complet", () => {
  it("texte alternatif de 80 signes au moins (seuil du site), titre cité, même pour un titre très court", () => {
    for (const titreImage of ["Devis automatique", "Devis automatique : gagner du temps chaque semaine"]) {
      const r = texteEpingleArticle(article({ titreImage }), OPTIONS);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.texte.texteAlternatif.length).toBeGreaterThanOrEqual(80);
        expect(r.texte.texteAlternatif).toContain(titreImage);
      }
    }
  });
  it("fabrique un texte conforme et une image dont le mot-clé vient du titre", () => {
    const r = texteEpingleArticle(article(), OPTIONS);
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    expect(r.texte.titre).toBe(article().titre);
    expect(r.texte.description.startsWith(article().question)).toBe(true);
    expect(r.texte.motCle).toBe("devis automatique");
    expect(r.texte.url).toBe(URL_ARTICLE);
    expect(r.texte.contenuIA).toBe(true);

    expect(r.image.titre).toBe(r.texte.titre);
    expect(r.image.pied).toBe(DOMAINE);
    expect(r.image.motCle).toBe("automatique");
    expect(r.image.titre.split(/\s+/).map((mot) => mot.replace(/[^\p{L}\p{N}'’-]/gu, ""))).toContain(r.image.motCle);
  });

  it("BOUT EN BOUT : la ligne produite passe la lecture du lot", () => {
    const r = texteEpingleArticle(article(), OPTIONS);
    if (!r.ok) throw new Error(r.raisons.join(" "));
    const ligne = { ...ligneLotImageArticle({ ...r.texte, tableau: "Idées" }, "article-abc.png"), motCle: r.texte.motCle };
    const lu = lireLotEpingles(JSON.stringify({ version: 1, epingles: [ligne] }), DOMAINE);
    expect(lu.ok).toBe(true);
    if (lu.ok) {
      expect(lu.lignes[0].erreurs).toEqual([]);
      expect(lu.lignes[0].epingle?.motCle).toBe("devis automatique");
    }
  });

  it("déterminisme : deux appels donnent exactement le même résultat", () => {
    expect(texteEpingleArticle(article(), OPTIONS)).toEqual(texteEpingleArticle(article(), OPTIONS));
  });
});

describe("Q1b · réponse longue", () => {
  const phrase = "Un devis automatique bien réglé évite les oublis et accélère la relance. ";
  const longue = phrase.repeat(8).slice(0, 700);

  it("coupe juste après la dernière fin de phrase, sans mot coupé ni « … »", () => {
    const r = texteEpingleArticle(article({ reponse: longue }), OPTIONS);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.texte.description.length).toBeLessThanOrEqual(500);
    expect(r.texte.description).toMatch(/[.!?]$/);
    expect(r.texte.description).not.toContain("…");
    expect(r.texte.description.startsWith(article().question)).toBe(true);
  });

  it("réponse de 700 signes sans point : refus « sans fin de phrase »", () => {
    const sansPoint = "Un devis automatique bien réglé évite les oublis et accélère la relance ".repeat(10).trim();
    expect(sansPoint.length).toBeGreaterThanOrEqual(700);
    const raisons = refus(article({ reponse: sansPoint }));
    expect(raisons.some((raison) => raison.includes("sans fin de phrase"))).toBe(true);
  });
});

describe("Q1b · refus avec leur raison", () => {
  it("question sans « ? »", () => {
    const raisons = refus(article({ question: "Comment gagner du temps sur vos devis chaque semaine" }));
    expect(raisons).toContain("question : elle doit finir par « ? »");
  });

  it("question de 3 mots", () => {
    const raisons = refus(article({ question: "Pourquoi ce retard ?" }));
    expect(raisons).toContain("question : trop courte pour une vraie question de dirigeant");
  });

  it("titre sans le mot-clé", () => {
    const raisons = refus(article({ titre: "Un titre sans le mot demandé" }));
    expect(raisons).toContain("titre : le mot-clé « devis automatique » doit y figurer");
  });

  it("titre de 101 signes : refusé par la limite du schéma, jamais tronqué", () => {
    const titre = "a".repeat(101);
    const raisons = refus(article({ titre }));
    expect(raisons).toContain("titre : 100 signes au plus");
  });

  it("titre d'image de 15 mots : refusé par le gabarit d'image", () => {
    const titreImage = Array.from({ length: 15 }, (_, i) => `m${i}`).join(" ");
    const raisons = refus(article({ titreImage }));
    expect(raisons.some((raison) => raison.includes("15 mots"))).toBe(true);
  });

  it("montant fictif dans la réponse : prix interdit", () => {
    const montant = "12" + " " + "€";
    const raisons = refus(article({ reponse: `Un devis automatique revient à ${montant} par mois. Vous validez chaque envoi sans perdre de temps. La méthode reste simple et garde le dirigeant aux commandes.` }));
    expect(raisons).toContain("description : prix interdit");
  });

  it("ville interdite dans le titre : mot interdit", () => {
    const ville = ["Gre", "noble"].join("");
    const raisons = refus(article({ titre: `Devis automatique à ${ville}` }));
    expect(raisons.some((raison) => raison.includes("titre : mot interdit"))).toBe(true);
  });

  it("lien vers l'accueil : page exacte attendue", () => {
    const raisons = refus(article({ url: "https://exemple.fr/fr/" }));
    expect(raisons).toContain("lien : la page exacte est attendue, pas l'accueil du site");
  });
});

describe("Q1b · source pure", () => {
  const source = readFileSync(join(process.cwd(), "src/services/epingles/texte-epingle-article.ts"), "utf8");

  it("n'importe ni le lot, ni les actions, ni la fabrication d'image, ni Zernio", () => {
    expect(source).not.toMatch(/import-lot/);
    expect(source).not.toMatch(/importer-epingles\/actions/);
    expect(source).not.toMatch(/fabriquer-image-article/);
    expect(source).not.toMatch(/zernio/i);
  });

  it("n'écrit aucune limite en dur (les constantes sont importées)", () => {
    expect(source).not.toMatch(/\b(?:100|120|500)\b/);
  });
});

describe("Q1b · texte alternatif propre à chaque épingle", () => {
  const alt = (a: ArticlePourEpingle, o = OPTIONS) => {
    const r = texteEpingleArticle(a, o);
    if (!r.ok) throw new Error(r.raisons.join(" "));
    return r.texte.texteAlternatif;
  };
  const avecSlug = (slug: string, p: Partial<ArticlePourEpingle> = {}) => article({ url: `https://exemple.fr/fr/blog/${slug}`, ...p });
  const SLUGS = Array.from({ length: 40 }, (_, i) => `article-numero-${i}`);

  it("le sujet, le titre et l'adresse figurent dans le texte alternatif", () => {
    for (const slug of SLUGS.slice(0, 12)) {
      const t = alt(avecSlug(slug));
      expect(t).toContain("devis automatique");
      expect(t).toContain(article().titre);
      expect(t).toContain(DOMAINE);
    }
  });
  it("au moins 6 tournures différentes, choisies par l'empreinte du slug (stable)", () => {
    const gabarit = (t: string) => t.split(article().titre)[0];
    const debuts = new Set(SLUGS.map((slug) => gabarit(alt(avecSlug(slug)))));
    expect(debuts.size).toBeGreaterThanOrEqual(6);
    expect(alt(avecSlug("meme-slug"))).toBe(alt(avecSlug("meme-slug")));
  });
  it("secteur : cité seulement quand il est fourni, jamais deviné dans le texte", () => {
    const tous = SLUGS.map((slug) => alt(avecSlug(slug, { secteur: "les artisans du bâtiment" })));
    expect(tous.some((t) => t.includes("les artisans du bâtiment"))).toBe(true);
    const rhone = article({ reponse: `${article().reponse} Le Rhône, le paiement, Mâcon et la facturation n'y changent rien.` });
    for (const slug of SLUGS) {
      expect(alt({ ...rhone, url: `https://exemple.fr/fr/blog/${slug}` })).not.toMatch(/artisan|comptab|ressources humaines|restaurat|commerçants|santé|transport|juridiques|immobili/i);
    }
  });
  it("jamais « avec le thème … mis en valeur » ; le mot souligné n'est annoncé que s'il existe dans le titre", () => {
    for (const slug of SLUGS) {
      expect(alt(avecSlug(slug))).not.toMatch(/mis en valeur|avec le th[eè]me/i);
      const sans = alt(avecSlug(slug, { titre: "Devis automatique : gagner du temps", titreImage: "Gagner du temps chaque semaine", titrePinterest: "Devis automatique : gagner du temps" }));
      expect(sans).not.toMatch(/soulign/i);
    }
    const avec = SLUGS.map((slug) => alt(avecSlug(slug)));
    expect(avec.some((t) => /soulign/i.test(t))).toBe(true);
    expect(avec.every((t) => !/soulign/i.test(t) || /un mot du titre souligné d'orange/.test(t))).toBe(true);
  });
  it("langage de dirigeant, longueur respectée, aucun mot interdit", () => {
    for (const slug of SLUGS) {
      const t = alt(avecSlug(slug, { secteur: "les artisans du bâtiment" }));
      expect(t).not.toMatch(/garanti|grenoble|g[ée]n[ée]r[ée]e? par|€|euros?|\d/i);
      expect(t.length).toBeGreaterThanOrEqual(80);
      expect(t.length).toBeLessThanOrEqual(500);
    }
  });
});

describe("Q1b · contrôle avant départ (règle 7) sur le texte alternatif produit", () => {
  const PAGE = { etat: "incertaine", raison: "test" } as const;
  const SLUGS = Array.from({ length: 24 }, (_, i) => `regle-sept-${i}`);
  // Le titre de l'article ne contient pas le thème : le titre Pinterest le préfixe, l'image garde le titre de l'article.
  const sansTheme = (slug: string) =>
    article({ url: `https://exemple.fr/fr/blog/${slug}`, titre: "Gagner du temps chaque semaine", titrePinterest: "devis automatique : Gagner du temps chaque semaine", titreImage: "Gagner du temps chaque semaine" });

  it("toutes les tournures passent la règle 7 aux moments « validation » et « envoi »", async () => {
    const { controlerEpingleAvantDepart } = await import("@/domaine/epingles/controle-avant-depart");
    for (const slug of SLUGS) {
      const r = texteEpingleArticle(sansTheme(slug), OPTIONS);
      if (!r.ok) throw new Error(r.raisons.join(" "));
      for (const moment of ["validation", "envoi"] as const) {
        for (const titreVisuel of [undefined, r.image.titre]) {
          const c = controlerEpingleAvantDepart({
            epingle: { titre: r.texte.titre, texteAlternatif: r.texte.texteAlternatif, lien: r.texte.url, titreVisuel },
            page: PAGE,
            moment,
            maintenant: "2026-12-03T08:00:00.000Z",
          });
          expect([...c.bloquants, ...c.avertissements].filter((x) => x.regle === 7)).toEqual([]);
        }
      }
    }
  });
});
