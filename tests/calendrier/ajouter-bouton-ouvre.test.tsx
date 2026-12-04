/**
 * Les boutons « + Ajouter » (barre du haut, « + » d'une case) arrivent sur la vue Jour AVEC le formulaire ouvert.
 * Aucun appel réel : le formulaire est remplacé par un repère.
 */
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdReseau } from "@/domaine/types";

vi.mock("react", async (o) => ({
  ...(await o<typeof import("react")>()),
  ...(await import("../aides/crochets-factices")).crochets,
  useId: () => "id-fixe",
}));
vi.mock("@/components/calendrier/AjouterEntreeProposant", () => ({ AjouterEntreeProposant: () => null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/services/publications", () => ({ listerCalendrier: async () => [], listerAProgrammer: async () => [] }));
vi.mock("@/app/(studio)/calendrier/charger-plan", () => ({ chargerPlanDuJour: async () => [] }));
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesCibles: async () => ({}) }));

import { monter, trouver } from "../aides/crochets-factices";
beforeEach(() => { monter(() => null, {}).rendre(); });

type El = ReactElement<Record<string, unknown>>;
const reseaux: IdReseau[] = ["linkedin", "tiktok"];

describe("AjouterDuJour : ouverture selon ?ajout=", () => {
  async function formulaire(ajout?: string) {
    const { AjouterDuJour } = await import("@/components/calendrier/AjouterDuJour");
    const { AjouterEntreeProposant } = await import("@/components/calendrier/AjouterEntreeProposant");
    const arbre = monter(AjouterDuJour, { jour: "2026-12-04", aujourdhui: "2026-12-04", reseaux, comptes: {}, ajout }).rendre() as ReactNode;
    return trouver(arbre, (e) => e.type === AjouterEntreeProposant)[0] as El | undefined;
  }
  it("ajout=linkedin : ouvert, LinkedIn coché", async () => {
    expect((await formulaire("linkedin"))?.props).toMatchObject({ reseau: "linkedin", aucunReseau: false });
  });
  it("ajout=1 : ouvert, aucun réseau coché", async () => {
    expect((await formulaire("1"))?.props).toMatchObject({ aucunReseau: true });
  });
  it("sans ajout : fermé", async () => {
    expect(await formulaire(undefined)).toBeUndefined();
  });
  it("valeur inconnue : ouvert sans réseau, sans planter", async () => {
    expect((await formulaire("n-importe-quoi"))?.props).toMatchObject({ aucunReseau: true });
  });
});

describe("page Calendrier : transmet ?ajout= et pointe « + Ajouter » vers le formulaire", () => {
  async function rendre(searchParams: Record<string, string>) {
    vi.resetModules();
    vi.doMock("@/components/calendrier/AjouterDuJour", () => ({ AjouterDuJour: ({ ajout }: { ajout?: string }) => <p data-marqueur="ajouter" data-ajout={ajout ?? "aucun"} /> }));
    vi.useFakeTimers({ now: new Date("2026-12-04T10:00:00Z"), toFake: ["Date"] });
    const { default: Page } = await import("../../src/app/(studio)/calendrier/page");
    return renderToStaticMarkup(await Page({ searchParams: Promise.resolve(searchParams) }));
  }
  it("la page transmet la valeur de ajout", async () => {
    expect(await rendre({ vue: "jour", date: "2026-12-04", ajout: "linkedin" })).toContain('data-ajout="linkedin"');
    expect(await rendre({ vue: "jour", date: "2026-12-04" })).toContain('data-ajout="aucun"');
  });
  it("« + Ajouter » du haut : jour affiché (ou aujourd'hui) avec ajout=1", async () => {
    expect(await rendre({ vue: "semaine" })).toContain("/calendrier?vue=jour&amp;date=2026-12-04&amp;ajout=1");
    expect(await rendre({ vue: "jour", date: "2026-12-09" })).toContain("/calendrier?vue=jour&amp;date=2026-12-09&amp;ajout=1");
  });
});
