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
  it("n'est plus la formule fixe : le sujet de l'article y figure", () => {
    const t = alt(article());
    expect(t).not.toMatch(/^Image verticale avec le titre/);
    expect(t).toContain("devis automatique");
    expect(t).toContain(article().titre);
    expect(t).toContain(DOMAINE);
  });
  it("deux articles différents ne donnent pas la même structure ni le même texte", () => {
    const autre = article({ titre: "Relances clients : ne plus rien oublier", motCle: "relances clients", question: "Comment ne plus oublier de relancer vos clients ?", reponse: article().reponse, url: "https://exemple.fr/fr/blog/relances" });
    expect(alt(autre)).not.toBe(alt(article()));
    expect(alt(autre)).toContain("relances clients");
  });
  it("secteur ou fonction : cité quand il est connu (champ ou repéré dans l'article), absent sinon", () => {
    expect(alt(article({ secteur: "les artisans du bâtiment" }))).toContain("les artisans du bâtiment");
    expect(alt(article({ reponse: `${article().reponse} Un plombier ou un électricien gagne ainsi ses soirées.` }))).toMatch(/artisan/i);
    expect(alt(article())).not.toMatch(/pensé pour|destiné/i);
  });
  it("les 2 épingles d'un même article ont un texte alternatif distinct, tous deux conformes", () => {
    const a = alt(article({ secteur: "les artisans du bâtiment" }));
    const b = alt(article({ secteur: "les artisans du bâtiment" }), { ...OPTIONS, variante: 2 });
    expect(a).not.toBe(b);
    expect(b).toContain(article().titre);
    expect(b.length).toBeGreaterThanOrEqual(80);
    expect(b.length).toBeLessThanOrEqual(500);
  });
  it("langage de dirigeant : aucun chiffre promis, jamais « garanti », prix, « générée par IA », Grenoble", () => {
    for (const v of [1, 2] as const) {
      const t = alt(article({ secteur: "les artisans du bâtiment" }), { ...OPTIONS, variante: v });
      expect(t).not.toMatch(/garanti|grenoble|g[ée]n[ée]r[ée]e? par|€|euros?|\d/i);
    }
  });
  it("jamais le contrôle de relecture : la formule générique n'est plus reconnue", async () => {
    const { controlerEpingleAvantDepart } = await import("@/domaine/epingles/controle-avant-depart");
    expect(alt(article())).not.toMatch(/^image verticale avec le titre .{0,300}? et l['’]adresse/i);
    expect(controlerEpingleAvantDepart).toBeTypeOf("function");
  });
});

describe("Q1b · contrôle avant départ (règle 7) sur le texte alternatif produit", () => {
  it("les deux variantes passent la règle 7 sans blocage ni avertissement", async () => {
    const { controlerEpingleAvantDepart } = await import("@/domaine/epingles/controle-avant-depart");
    for (const variante of [1, 2] as const) {
      const r = texteEpingleArticle(article(), { ...OPTIONS, variante });
      if (!r.ok) throw new Error(r.raisons.join(" "));
      const c = controlerEpingleAvantDepart({ epingle: { titre: r.texte.titre, texteAlternatif: r.texte.texteAlternatif, lien: r.texte.url }, moment: "validation" } as never);
      expect([...c.bloquants, ...c.avertissements].filter((x) => x.regle === 7)).toEqual([]);
    }
  });
});
