/**
 * Q2 · une épingle sur quatre renvoie vers la page Journée IA au lieu de l'article (fiche A1).
 * Tout est injecté : aucun réseau, aucun rendu, aucune écriture réelle hors dépôts en mémoire.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Correspondance, LectureCorrespondance } from "@/domaine/epingles/tableau-theme";
import type { CanalPublication } from "@/fournisseurs/types";
import { reinitialiserDepots } from "@/donnees/memoire";
import { raisonsQualiteEpingle } from "@/domaine/epingles/qualite-texte";
import { ecrireParametre, lireParametre } from "@/services/_commun";
import type { ArticleDuSite } from "@/services/epingles/articles-du-site";
import type { DepsImageArticle } from "@/services/epingles/fabriquer-image-article";
import type { DepsLot, ResultatImport, SaisieLot } from "@/services/epingles/import-lot";
import type { ArticlePourEpingle, TexteEpingleArticle } from "@/services/epingles/texte-epingle-article";
import type { DependancesEpinglesArticles } from "@/services/epingles/epingles-articles-auto";
import {
  ARTICLES_PAR_TOUR,
  LIEN_JOURNEE_IA_CHEMIN,
  PARAM_COMPTEUR,
  UNE_SUR,
  descriptionJourneeIA,
  tourEpinglesArticles,
} from "@/services/epingles/epingles-articles-auto";

// Le service importe la date « demain » et la validation du bouton « Programmer » : remplacés pour isoler l'essai.
vi.mock("@/components/visuels/BoutonProgrammerVisuel", () => ({
  jourParDefautParis: (instant: string) => new Date(Date.parse(instant) + 86_400_000).toISOString().slice(0, 10),
  validerParLeFondateur: async () => undefined,
}));

const DOMAINE = "exemple.fr";
const COMPTE = "compte-pin";
const MAINTENANT = new Date("2026-11-29T10:00:00.000Z");
const JOUR_MS = 86_400_000;
const TABLE: Correspondance = new Map([["devis", { theme: "devis", tableau: "Idées IA" }]]);

const CANAUX_UN: CanalPublication[] = [
  { id: `${COMPTE}:pin:111`, organisationId: "zernio", nom: "Compte · Idées IA", service: "pinterest", deconnecte: false },
];

const DESCRIPTION_ATTENDUE =
  "devis : Une journée sur place pour mettre l'IA au travail dans votre entreprise : vos tâches répétitives repérées, votre équipe formée, des gains chiffrés dans un rapport.";

function article(slug: string, publieLe: string): ArticleDuSite {
  return {
    slug,
    titre: `Comment automatiser vos devis ${slug} ?`,
    extrait: "Un devis bien réglé évite les oublis et accélère la relance.",
    theme: { slug: "devis", nom: "devis" },
    url: `https://exemple.fr/blog/${slug}`,
    publieLe,
  };
}

/** Du plus ancien (a0) au plus récent (a7) : l'ordre de traitement va du plus récent au plus ancien. */
const ARTICLES: ArticleDuSite[] = Array.from({ length: 8 }, (_, i) =>
  article(`a${i}`, `2026-11-${String(i + 1).padStart(2, "0")}T09:00:00Z`),
);

/** Texte d'épingle factice mais conforme à ce que le service attend (mot-clé, image). */
function texteOk(a: ArticlePourEpingle): TexteEpingleArticle {
  return {
    ok: true,
    texte: { titre: a.titre, description: `${a.question} ${a.reponse}`, texteAlternatif: "Image verticale de l'article", url: a.url, motCle: a.motCle, contenuIA: true },
    image: { titre: a.titre, pied: DOMAINE },
  };
}

/** Import factice qui note la saisie et rend des créneaux pour chaque ligne. */
function importerCapture() {
  const saisies: SaisieLot[] = [];
  const importer = vi.fn(async (_d: DepsLot, s: SaisieLot): Promise<ResultatImport> => {
    saisies.push(s);
    const n = (JSON.parse(s.json) as { epingles: unknown[] }).epingles.length;
    return {
      rapport: {
        ok: true,
        empreinte: "emp",
        lus: n,
        lignes: Array.from({ length: n }, (_, i) => ({ numero: i + 1, statut: "pret" as const, raisons: [] })),
        imagesAttendues: [],
        avertissements: [],
      },
      crees: n,
      dejaLa: 0,
      refusees: 0,
      enAttente: 0,
      creneauIds: Array.from({ length: n }, (_, i) => `cre_vis_art-${i}`),
    };
  });
  return { saisies, importer };
}

function depsTour(o: {
  articles?: ArticleDuSite[];
  importer?: ReturnType<typeof importerCapture>["importer"];
  maintenant?: Date;
} = {}): DependancesEpinglesArticles {
  return {
    maintenant: () => o.maintenant ?? MAINTENANT,
    lireArticles: vi.fn(async () => ({ ok: true as const, articles: o.articles ?? ARTICLES })),
    canaux: vi.fn(async () => CANAUX_UN),
    depsLot: async () => ({ domaineSite: async () => DOMAINE } as unknown as DepsLot),
    depsImage: async () => ({} as DepsImageArticle),
    fabriquerImage: vi.fn(async () => ({ nom: "article-test.png", prete: true })),
    texte: texteOk,
    tableaux: async (): Promise<LectureCorrespondance> => ({ ok: true, table: TABLE }),
    importer: o.importer ?? importerCapture().importer,
    valider: vi.fn(async () => ({ valides: 0, ignores: 0, erreurs: [] })) as unknown as NonNullable<DependancesEpinglesArticles["valider"]>,
    validerParLeFondateur: vi.fn(async () => undefined),
  };
}

/** Nombre de tours nécessaires pour préparer les 8 articles, quelle que soit la taille d'un tour. */
const NB_TOURS = Math.ceil(ARTICLES.length / ARTICLES_PAR_TOUR);

beforeEach(() => {
  reinitialiserDepots();
});

describe("Q2 · une épingle sur quatre vers la Journée IA", () => {
  it("8 articles : rangs globaux 3 et 7 vers /fr/journee-ia, les autres gardent l'URL de l'article", async () => {
    const { saisies, importer } = importerCapture();
    const compteurs: number[] = [];
    for (let tour = 0; tour < NB_TOURS; tour++) {
      await tourEpinglesArticles(depsTour({ importer, maintenant: new Date(MAINTENANT.getTime() + tour * JOUR_MS) }));
      compteurs.push(await lireParametre<number>(PARAM_COMPTEUR, -1));
    }

    const lignes = saisies.flatMap((s) => (JSON.parse(s.json) as { epingles: { titre: string; description: string; url: string; cle: string; image: string; tableau: string; motCle: string }[] }).epingles);
    expect(lignes).toHaveLength(8);
    expect(UNE_SUR).toBe(4);

    // Le compteur est repris d'un tour à l'autre (jamais remis à zéro entre deux tours).
    expect(compteurs).toEqual(Array.from({ length: NB_TOURS }, (_, i) => Math.min((i + 1) * ARTICLES_PAR_TOUR, ARTICLES.length)));

    const versJournee = lignes.map((l) => l.url === `https://${DOMAINE}${LIEN_JOURNEE_IA_CHEMIN}`);
    expect(versJournee).toEqual([false, false, false, true, false, false, false, true]);

    for (const [rang, ligne] of lignes.entries()) {
      if (rang === 3 || rang === 7) {
        expect(ligne.url).toBe(`https://${DOMAINE}${LIEN_JOURNEE_IA_CHEMIN}`);
        expect(ligne.description).toBe(DESCRIPTION_ATTENDUE);
      } else {
        const slug = ligne.cle.slice("art-".length);
        expect(ligne.url).toBe(`https://exemple.fr/blog/${slug}`);
        expect(ligne.description).not.toBe(DESCRIPTION_ATTENDUE);
      }
    }
  });

  it("titre, image, tableau, motCle et clé restent ceux de l'article sur une ligne Journée IA", async () => {
    const { saisies, importer } = importerCapture();
    for (let tour = 0; tour < NB_TOURS; tour++) {
      await tourEpinglesArticles(depsTour({ importer, maintenant: new Date(MAINTENANT.getTime() + tour * JOUR_MS) }));
    }
    const lignes = saisies.flatMap((s) => (JSON.parse(s.json) as { epingles: { titre: string; url: string; cle: string; image: string; tableau: string; motCle: string }[] }).epingles);

    // Les lignes de rangs globaux 3 et 7 sont celles des articles a4 et a0 (traitement du plus récent au plus ancien).
    const parCle = new Map(lignes.map((l) => [l.cle, l]));
    for (const slug of ["a4", "a0"]) {
      const ligne = parCle.get(`art-${slug}`);
      expect(ligne).toBeDefined();
      expect(ligne!.url).toBe(`https://${DOMAINE}${LIEN_JOURNEE_IA_CHEMIN}`);
      expect(ligne!.titre).toBe(article(slug, "2026-11-01T09:00:00Z").titre);
      expect(ligne!.cle).toBe(`art-${slug}`);
      expect(ligne!.image).toBe("article-test.png");
      expect(ligne!.tableau).toBe("Idées IA");
      expect(ligne!.motCle).toBe("devis");
    }
  });

  it("compteur illisible : traité comme 0 (aucune Journée IA au premier tour) puis écrit en nombre", async () => {
    await ecrireParametre(PARAM_COMPTEUR, "pas-un-nombre");
    const { saisies, importer } = importerCapture();
    await tourEpinglesArticles(depsTour({ articles: ARTICLES.slice(0, 3), importer }));

    const lignes = (JSON.parse(saisies[0].json) as { epingles: { url: string }[] }).epingles;
    expect(lignes).toHaveLength(3);
    for (const ligne of lignes) expect(ligne.url).not.toContain(LIEN_JOURNEE_IA_CHEMIN);
    expect(await lireParametre<unknown>(PARAM_COMPTEUR, -1)).toBe(3);
  });

  it("description Journée IA : aucun chiffre suivi de « € », jamais « garanti »", () => {
    const d = descriptionJourneeIA("devis");
    expect(d).toBe(DESCRIPTION_ATTENDUE);
    expect(d).not.toMatch(/\d\s*€/);
    expect(d).not.toMatch(/garanti/i);
    expect(d).toContain("journée sur place");
  });

  it("description Journée IA : acceptée par les contrôles stricts de l'import (mot-clé présent, assez longue)", () => {
    const raisons = raisonsQualiteEpingle({
      titre: "Cas d'usage : 3 quick wins IA opérationnels",
      description: descriptionJourneeIA("Cas d'usage"),
      texteAlternatif: "Image verticale avec le titre de l'article et l'adresse du site.",
      url: `https://${DOMAINE}${LIEN_JOURNEE_IA_CHEMIN}`,
      motCle: "Cas d'usage",
    });
    expect(raisons).toEqual([]);
  });
});
