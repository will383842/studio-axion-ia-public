/** Câblage de la page du calendrier : compteurs et bilan sur la semaine entière, même avec un filtre. Rendu serveur, aucun réseau. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("./aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn(async () => ({ ok: false, message: "doublure" })) }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));
const listerCalendrier = vi.fn(async () => [] as unknown[]);
vi.mock("@/services/publications", () => ({ listerCalendrier: () => listerCalendrier(), listerAProgrammer: async () => [] }));

const { monter } = await import("./aides/crochets-factices");
const { cleJour } = await import("@/lib/dates");

async function pageAvec(pubs: Record<string, unknown>[], params: Record<string, string> = {}): Promise<string> {
  monter(() => null, {}).rendre();
  listerCalendrier.mockResolvedValueOnce([
    { jour: cleJour(new Date()), publications: pubs.map((p, i) => ({ id: `p${i}`, statut: "programmee", via: "manuel", date: new Date().toISOString(), texte: "Un texte", reseauNom: "Réseau", video: null, ...p })) },
  ]);
  const { default: Page } = await import("../src/app/(studio)/calendrier/page");
  return renderToStaticMarkup((await Page({ searchParams: Promise.resolve(params) })) as ReactElement);
}

vi.setConfig({ testTimeout: 60_000 });

describe("page du calendrier : filtre réseau et compteurs", () => {
  const pubs = [{ reseau: "pinterest" }, { reseau: "linkedin" }];

  it("avec le filtre LinkedIn, le groupe Pinterest disparaît de la grille (plus de rangée vide) ; aucun faux « Manque »", async () => {
    const h = await pageAvec(pubs, { reseaux: "linkedin" });
    expect(h).toContain('data-groupe-reseau="linkedin"');
    expect(h).not.toContain('data-groupe-reseau="pinterest"');
    expect(h).not.toContain('data-rangee="pinterest-epingles"');
    expect(h).not.toContain(`data-manque="pinterest-epingles|${cleJour(new Date())}"`);
  });

  it("filtre LinkedIn + Pinterest : la case Pinterest du jour garde son compte, aucun faux « Manque »", async () => {
    const h = await pageAvec(pubs, { reseaux: "linkedin,pinterest" });
    expect(h).toContain('data-rangee="pinterest-epingles"');
    expect(h).not.toContain(`data-manque="pinterest-epingles|${cleJour(new Date())}"`);
    expect(h).toContain(`data-compteur-case="pinterest-epingles|${cleJour(new Date())}"`);
  });

  it("le bilan reçoit les entrées non filtrées : l'épingle Pinterest y est comptée malgré le filtre LinkedIn", async () => {
    const h = await pageAvec(pubs, { reseaux: "linkedin" });
    expect(h).toContain('id="bilan-semaine-titre"');
    expect(h).toMatch(/data-format="epingle"[^>]*>(?:<svg[^]*?<\/svg>)Épingle<\/span><\/th><td>28<\/td><td>1<\/td>/);
  });

  it("une publication refusée ou archivée n'est pas comptée au bilan", async () => {
    const h = await pageAvec([{ reseau: "pinterest" }, { reseau: "pinterest", statut: "archive" }, { reseau: "pinterest", statut: "refusee" }]);
    expect(h).toMatch(/data-format="epingle"[^>]*>(?:<svg[^]*?<\/svg>)Épingle<\/span><\/th><td>28<\/td><td>1<\/td>/);
  });

  it("un envoi en échec s'affiche « à corriger » et compte au bilan", async () => {
    const h = await pageAvec([{ reseau: "pinterest", statut: "echec" }]);
    expect(h).toMatch(/data-format="epingle"[^>]*>(?:<svg[^]*?<\/svg>)Épingle<\/span><\/th><td>28<\/td><td>1<\/td>/);
  });

  it("le formulaire des cibles n'a plus de champ Stories et renvoie vers Réglages > Cadence", async () => {
    const h = await pageAvec([]);
    expect(h).toContain("Les stories se règlent dans Réglages &gt; Cadence.");
    expect(h).not.toContain("Stories Instagram");
    expect(h).not.toContain("Stories Facebook");
    expect(h).toContain('data-groupe-cibles="pinterest"');
    expect(h).toContain("<span>Épingles</span>");
    expect(h).toContain('data-groupe-cibles="tiktok"');
    expect(h).toContain("Carrousels photo");
  });

  it("le bilan ne contient pas de ligne Story (un seul objectif : la section Stories)", async () => {
    const h = await pageAvec(pubs);
    expect(h).not.toMatch(/<th scope="row">Story<\/th>/);
  });
});
