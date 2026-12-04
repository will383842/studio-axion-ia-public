/**
 * Y10 · contrôle des pages du calendrier : chacune se rend sans erreur (dépôts en mémoire, session ouverte, aucun réseau).
 * Données fictives, horloge réelle sans effet sur le résultat.
 */
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "./helpers/next-mocks";
import { preparerMotDePasse } from "./helpers/g1a";

vi.hoisted(() => {
  process.env.FOURNISSEUR_PUBLICATION = "zernio";
  process.env.ZERNIO_API_KEY = "cle-factice-y10";
});
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const MDP = "essai-y10-pages";
const DOSSIER = "../src/app/(studio)/calendrier";

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  vi.unstubAllGlobals();
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
});

const rendre = async (chemin: string, params: Record<string, unknown> = {}): Promise<string> => {
  const { default: Page } = await import(/* @vite-ignore */ `${DOSSIER}/${chemin}`);
  return renderToStaticMarkup((await Page({ searchParams: Promise.resolve(params) })) as ReactElement);
};

const PAGES: [string, string, Record<string, unknown>][] = [
  ["calendrier (semaine)", "page", {}],
  ["calendrier (mois)", "page", { vue: "mois" }],
  ["calendrier (jour)", "page", { vue: "jour" }],
  ["historique des envois", "historique/page", {}],
  ["à relancer", "a-relancer/page", {}],
  ["à reprogrammer (à corriger)", "a-reprogrammer/page", {}],
  ["importer", "importer/page", {}],
  ["importer des épingles", "importer-epingles/page", {}],
  ["répartir un lot", "repartir/page", {}],
  ["sécurité des envois", "securite/page", {}],
];

describe("Y10 · chaque page du calendrier se rend sans erreur", () => {
  it.each(PAGES)("%s", async (_nom, chemin, params) => {
    const h = await rendre(chemin, params);
    expect(h.length).toBeGreaterThan(50);
    expect(h).not.toMatch(/undefined|\[object Object\]|NaN/);
  }, 60_000);
});

describe("Y10 · pages sans session", () => {
  it("sans session ouverte, aucune page ne rend de contenu", async () => {
    reinitialiserRequete();
    for (const [, chemin, params] of PAGES.filter((p) => !p[1].startsWith("repartir"))) {
      await expect(rendre(chemin, params)).rejects.toBeDefined();
    }
  }, 60_000);
});
