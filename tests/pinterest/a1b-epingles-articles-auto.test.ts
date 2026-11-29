/**
 * A1b · les articles du blog deviennent des épingles Pinterest, seules, une fois par 24 h.
 * Tout est injecté : aucun réseau, aucun rendu, aucune écriture réelle hors dépôts en mémoire.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Correspondance } from "@/domaine/epingles/tableau-theme";
import type { CanalPublication } from "@/fournisseurs/types";
import { depots, reinitialiserDepots } from "@/donnees/memoire";
import { ecrireParametre, lireParametre } from "@/services/_commun";
import type { ArticleDuSite, ResultatLectureArticles } from "@/services/epingles/articles-du-site";
import type { DepsImageArticle } from "@/services/epingles/fabriquer-image-article";
import type { DepsLot, ResultatImport, SaisieLot } from "@/services/epingles/import-lot";
import type { ArticlePourEpingle, TexteEpingleArticle } from "@/services/epingles/texte-epingle-article";
import type { DependancesEpinglesArticles } from "@/services/epingles/epingles-articles-auto";
import { PARAM_DERNIERE, PARAM_FAITS, PARAM_REGLAGES, tourEpinglesArticles } from "@/services/epingles/epingles-articles-auto";

// Le service importe la date « demain » et la validation du bouton « Programmer » : remplacés pour isoler l'essai.
vi.mock("@/components/visuels/BoutonProgrammerVisuel", () => ({
  jourParDefautParis: (instant: string) => new Date(Date.parse(instant) + 86_400_000).toISOString().slice(0, 10),
  validerParLeFondateur: async () => undefined,
}));

const DOMAINE = "exemple.fr";
const COMPTE = "compte-pin";
const MAINTENANT = new Date("2026-11-29T10:00:00.000Z");
const TABLE: Correspondance = new Map([["devis", { theme: "devis", tableau: "Idées IA" }]]);

const CANAUX_UN: CanalPublication[] = [
  { id: `${COMPTE}:pin:111`, organisationId: "zernio", nom: "Compte · Idées IA", service: "pinterest", deconnecte: false },
  { id: `${COMPTE}:pin:222`, organisationId: "zernio", nom: "Compte · Guides", service: "pinterest", deconnecte: false },
];
const DEUX_COMPTES: CanalPublication[] = [
  { id: "compte-a:pin:111", organisationId: "zernio", nom: "A · Idées", service: "pinterest", deconnecte: false },
  { id: "compte-b:pin:222", organisationId: "zernio", nom: "B · Idées", service: "pinterest", deconnecte: false },
];

function article(slug: string, publieLe: string | null = "2026-11-20T09:00:00Z"): ArticleDuSite {
  return {
    slug,
    titre: `Comment automatiser vos devis ${slug} ?`,
    extrait: "Un devis bien réglé évite les oublis et accélère la relance.",
    theme: { slug: "devis", nom: "devis" },
    url: `https://exemple.fr/blog/${slug}`,
    publieLe,
  };
}

/** Texte d'épingle factice mais conforme à ce que le service attend (mot-clé, image). */
function texteOk(a: ArticlePourEpingle): TexteEpingleArticle {
  return {
    ok: true,
    texte: { titre: a.titre, description: `${a.question} ${a.reponse}`, texteAlternatif: "Image verticale de l'article", url: a.url, motCle: a.motCle, contenuIA: true },
    image: { titre: a.titre, pied: DOMAINE },
  };
}

function importerVide() {
  return vi.fn(async (): Promise<ResultatImport> => ({
    rapport: { ok: true, empreinte: "emp", lus: 0, lignes: [], imagesAttendues: [], avertissements: [] },
    crees: 0,
    dejaLa: 0,
    refusees: 0,
    enAttente: 0,
    creneauIds: [],
  }));
}

/** Import factice qui note la saisie et rend des créneaux pour chaque ligne. */
function importerCapture(creneauIds?: string[]) {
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
      creneauIds: creneauIds ?? Array.from({ length: n }, (_, i) => `cre_vis_art-${i}`),
    };
  });
  return { saisies, importer };
}

function depsTour(o: {
  articles?: ArticleDuSite[];
  lecture?: ResultatLectureArticles;
  canaux?: CanalPublication[];
  texte?: (a: ArticlePourEpingle) => TexteEpingleArticle;
  prete?: boolean;
  importer?: ReturnType<typeof importerCapture>["importer"] | ReturnType<typeof importerVide>;
  valider?: DependancesEpinglesArticles["valider"];
  maintenant?: Date;
} = {}): DependancesEpinglesArticles {
  const lecture = o.lecture ?? { ok: true, articles: o.articles ?? [article("a")] };
  return {
    maintenant: () => o.maintenant ?? MAINTENANT,
    lireArticles: vi.fn(async () => lecture),
    canaux: vi.fn(async () => o.canaux ?? CANAUX_UN),
    depsLot: async () => ({ domaineSite: async () => DOMAINE } as unknown as DepsLot),
    depsImage: async () => ({} as DepsImageArticle),
    fabriquerImage: vi.fn(async () => ({ nom: "article-test.png", prete: o.prete ?? true })),
    texte: o.texte ?? texteOk,
    tableaux: async () => ({ ok: true, table: TABLE }),
    importer: o.importer ?? importerVide(),
    valider: o.valider ?? (vi.fn(async () => ({ valides: 0, ignores: 0, erreurs: [] })) as unknown as NonNullable<DependancesEpinglesArticles["valider"]>),
    validerParLeFondateur: vi.fn(async () => undefined),
  };
}

const evenements = async (texte: string) => (await depots().evenements.lister((e) => e.message.includes(texte))).length;

beforeEach(() => {
  reinitialiserDepots();
});

describe("A1b · rien ne part quand il ne faut pas", () => {
  it("interrupteur coupé : rien n'est lu, aucun import", async () => {
    await ecrireParametre(PARAM_REGLAGES, { actif: false });
    const d = depsTour();
    await tourEpinglesArticles(d);
    expect(vi.mocked(d.lireArticles!)).not.toHaveBeenCalled();
    expect(vi.mocked(d.importer!)).not.toHaveBeenCalled();
    expect(await lireParametre(PARAM_DERNIERE, null)).toBeNull();
  });

  it("moins de 24 h depuis le dernier tour : rien n'est lu", async () => {
    await ecrireParametre(PARAM_DERNIERE, "2026-11-29T10:00:00.000Z");
    const d = depsTour({ maintenant: new Date("2026-11-30T09:00:00.000Z") });
    await tourEpinglesArticles(d);
    expect(vi.mocked(d.lireArticles!)).not.toHaveBeenCalled();
    expect(vi.mocked(d.importer!)).not.toHaveBeenCalled();
  });

  it("site non relié : journalisé, date NON écrite (nouvel essai au tour suivant), aucun import", async () => {
    const importer = importerVide();
    const d = depsTour({ lecture: { ok: false, raison: "non_relie" }, importer });
    await tourEpinglesArticles(d);
    expect(importer).not.toHaveBeenCalled();
    expect(await lireParametre(PARAM_DERNIERE, null)).toBeNull();
    expect(await evenements("non_relie")).toBe(1);
  });

  it("zéro compte Pinterest : aucun import, date non écrite", async () => {
    const importer = importerVide();
    const d = depsTour({ canaux: [], importer });
    await tourEpinglesArticles(d);
    expect(importer).not.toHaveBeenCalled();
    expect(await lireParametre(PARAM_DERNIERE, null)).toBeNull();
    expect(await evenements("aucun compte Pinterest unique")).toBe(1);
  });

  it("deux comptes Pinterest distincts : aucun import, jamais un compte au hasard", async () => {
    const importer = importerVide();
    const d = depsTour({ canaux: DEUX_COMPTES, importer });
    await tourEpinglesArticles(d);
    expect(importer).not.toHaveBeenCalled();
    expect(await lireParametre(PARAM_DERNIERE, null)).toBeNull();
    expect(await evenements("aucun compte Pinterest unique")).toBe(1);
  });
});

describe("A1b · articles neufs et ligne d'import", () => {
  it("5 articles neufs : 3 traités, du plus récent au plus ancien", async () => {
    const { saisies, importer } = importerCapture();
    const articles = [
      article("s1", "2026-11-01T09:00:00Z"),
      article("s2", "2026-11-02T09:00:00Z"),
      article("s3", "2026-11-03T09:00:00Z"),
      article("s4", "2026-11-04T09:00:00Z"),
      article("s5", "2026-11-05T09:00:00Z"),
    ];
    await tourEpinglesArticles(depsTour({ articles, importer }));

    expect(importer).toHaveBeenCalledTimes(1);
    expect(saisies).toHaveLength(1);
    const epingles = (JSON.parse(saisies[0].json) as { epingles: { titre: string; cle: string }[] }).epingles;
    expect(epingles.map((e) => e.cle)).toEqual(["art-s5", "art-s4", "art-s3"]);
    expect(epingles.map((e) => e.titre)).toEqual([article("s5").titre, article("s4").titre, article("s3").titre]);
  });

  it("un slug déjà fait est ignoré", async () => {
    await ecrireParametre(PARAM_FAITS, ["s2"]);
    const { saisies, importer } = importerCapture();
    await tourEpinglesArticles(depsTour({ articles: [article("s1"), article("s2")], importer }));
    expect(saisies).toHaveLength(1);
    const epingles = (JSON.parse(saisies[0].json) as { epingles: { cle: string }[] }).epingles;
    expect(epingles.map((e) => e.cle)).toEqual(["art-s1"]);
  });

  it("la ligne passée à importerLot porte motCle et la clé « art-<slug> »", async () => {
    const { saisies, importer } = importerCapture();
    await tourEpinglesArticles(depsTour({ articles: [article("mon-article")], importer }));
    expect(saisies).toHaveLength(1);
    const [ligne] = (JSON.parse(saisies[0].json) as { epingles: { cle: string; motCle: string; tableau: string; image: string }[] }).epingles;
    expect(ligne.cle).toBe("art-mon-article");
    expect(ligne.motCle).toBe("devis");
    expect(ligne.tableau).toBe("Idées IA");
    expect(ligne.image).toBe("article-test.png");
  });
});

describe("A1b · refus et reprises", () => {
  it("image pas prête : aucun import, le slug n'est PAS noté, la date du tour est écrite", async () => {
    const importer = importerVide();
    await tourEpinglesArticles(depsTour({ prete: false, importer }));
    expect(importer).not.toHaveBeenCalled();
    expect(await lireParametre(PARAM_FAITS, [])).toEqual([]);
    expect(await lireParametre(PARAM_DERNIERE, null)).toBe(MAINTENANT.toISOString());
  });

  it("texte refusé : le slug est noté et aucun import n'est tenté", async () => {
    const importer = importerVide();
    const texte = (): TexteEpingleArticle => ({ ok: false, raisons: ["titre : mot interdit"] });
    await tourEpinglesArticles(depsTour({ articles: [article("refuse")], texte, importer }));
    expect(importer).not.toHaveBeenCalled();
    expect(await lireParametre(PARAM_FAITS, [])).toEqual(["refuse"]);
    expect(await lireParametre(PARAM_DERNIERE, null)).toBe(MAINTENANT.toISOString());
    expect(await evenements("refusé")).toBe(1);
  });
});

describe("A1b · validation du fondateur", () => {
  it("validerLot reçoit exactement les créneaux rendus par l'import", async () => {
    const { importer } = importerCapture(["cre_vis_art-1", "cre_vis_art-2"]);
    const valider = vi.fn(async () => ({ valides: 2, ignores: 0, erreurs: [] }));
    await tourEpinglesArticles(depsTour({ articles: [article("s1"), article("s2")], importer, valider }));
    expect(valider).toHaveBeenCalledTimes(1);
    expect(valider.mock.calls[0][1]).toEqual(["cre_vis_art-1", "cre_vis_art-2"]);
  });
});
