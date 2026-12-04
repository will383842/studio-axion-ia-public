/**
 * ST-4 : « + Ajouter » ouvre le formulaire SANS changer de vue (Semaine, Mois), au-dessus de la grille. Aucun appel réel.
 */
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdReseau } from "@/domaine/types";

vi.setConfig({ testTimeout: 30000 });
vi.mock("react", async (o) => ({
  ...(await o<typeof import("react")>()),
  ...(await import("../aides/crochets-factices")).crochets,
  useId: () => "id-fixe",
}));
vi.mock("@/components/calendrier/AjouterEntreeProposant", () => ({ AjouterEntreeProposant: () => null }));
const remplacer = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: remplacer }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/services/publications", () => ({ listerCalendrier: async () => [], listerAProgrammer: async () => [] }));
vi.mock("@/app/(studio)/calendrier/charger-plan", () => ({ chargerPlanDuJour: async () => [], chargerCreneauxProposes: async () => [] }));
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesCibles: async () => ({}), comptesParReseau: async () => ({}), reperesComptes: async () => [] }));

import { monter, trouver } from "../aides/crochets-factices";
beforeEach(() => { monter(() => null, {}).rendre(); remplacer.mockReset(); });

type El = ReactElement<Record<string, unknown>>;

describe("page Calendrier : le panneau d'ajout s'ouvre dans la vue courante", () => {
  async function rendre(searchParams: Record<string, string>) {
    vi.resetModules();
    vi.doMock("@/components/calendrier/PanneauAjout", () => ({ PanneauAjout: (p: { jour: string; ajout?: string; compte?: string }) => <p data-marqueur="panneau" data-jour={p.jour} data-ajout={p.ajout ?? "aucun"} data-compte={p.compte ?? "aucun"} /> }));
    vi.useFakeTimers({ now: new Date("2026-12-04T10:00:00Z"), toFake: ["Date"] });
    const { default: Page } = await import("../../src/app/(studio)/calendrier/page");
    return renderToStaticMarkup(await Page({ searchParams: Promise.resolve(searchParams) }));
  }
  it("Semaine + ajout=1 : le panneau est là, aujourd'hui par défaut, et la vue reste Semaine", async () => {
    const html = await rendre({ vue: "semaine", ajout: "1" });
    expect(html).toContain('data-marqueur="panneau"');
    expect(html).toContain('data-jour="2026-12-04"');
    expect(html).toContain('data-ajout="1"');
  });
  it("Semaine + ajout=facebook&date=2026-12-10 : Facebook et le 10", async () => {
    const html = await rendre({ vue: "semaine", ajout: "facebook", date: "2026-12-10" });
    expect(html).toContain('data-jour="2026-12-10"');
    expect(html).toContain('data-ajout="facebook"');
  });
  it("?compte= est transmis au panneau (compte coché d'avance)", async () => {
    expect(await rendre({ vue: "semaine", ajout: "facebook", compte: "fb-2" })).toContain('data-compte="fb-2"');
  });
  it("Mois + ajout=1 : le panneau est là aussi", async () => {
    expect(await rendre({ vue: "mois", ajout: "1" })).toContain('data-marqueur="panneau"');
  });
  it("sans ajout : aucun panneau", async () => {
    expect(await rendre({ vue: "semaine" })).not.toContain('data-marqueur="panneau"');
    expect(await rendre({ vue: "mois" })).not.toContain('data-marqueur="panneau"');
  });
  it("le lien « + Ajouter » garde la vue (jamais vue=jour depuis Semaine ou Mois)", async () => {
    const semaine = await rendre({ vue: "semaine" });
    expect(semaine).toContain("/calendrier?vue=semaine&amp;date=2026-12-04&amp;ajout=1");
    expect(semaine).not.toContain("vue=jour&amp;date=2026-12-04&amp;ajout=1");
    expect(await rendre({ vue: "mois" })).toContain("/calendrier?vue=mois&amp;date=2026-12-04&amp;ajout=1");
    expect(await rendre({ vue: "jour", date: "2026-12-09" })).toContain("/calendrier?vue=jour&amp;date=2026-12-09&amp;ajout=1");
  });
});

describe("PanneauAjout", () => {
  const props = { jour: "2026-12-10", aujourdhui: "2026-12-04", reseaux: ["linkedin", "facebook"] as IdReseau[], comptes: {} };
  async function formulaire(extra: Record<string, unknown>) {
    vi.resetModules();
    vi.doUnmock("@/components/calendrier/PanneauAjout");
    const { PanneauAjout } = await import("@/components/calendrier/PanneauAjout");
    const { AjouterEntreeProposant } = await import("@/components/calendrier/AjouterEntreeProposant");
    const arbre = monter(PanneauAjout, { ...props, ...extra } as never).rendre() as ReactNode;
    return { arbre, form: trouver(arbre, (e) => e.type === AjouterEntreeProposant)[0] as El | undefined };
  }
  it("ajout=facebook : Facebook coché, jour du 10", async () => {
    expect((await formulaire({ ajout: "facebook" })).form?.props).toMatchObject({ reseau: "facebook", aucunReseau: false, jour: "2026-12-10" });
  });
  it("ajout=1 : aucun réseau coché", async () => {
    expect((await formulaire({ ajout: "1" })).form?.props).toMatchObject({ aucunReseau: true, jour: "2026-12-10" });
  });
  it("un titre, et « Fermer » retire ajout de l'adresse (le formulaire reçoit aussi Annuler)", async () => {
    const { arbre, form } = await formulaire({ ajout: "1" });
    expect(renderToStaticMarkup(arbre as ReactElement)).toContain("Ajouter une publication");
    const fermer = trouver(arbre, (e) => e.type === "button" && e.props["data-fermer"] !== undefined)[0];
    expect(fermer).toBeDefined();
    vi.stubGlobal("window", { location: { href: "http://x/calendrier?vue=semaine&ajout=1&date=2026-12-10" } });
    try {
      (fermer!.props.onClick as () => void)();
      expect(remplacer).toHaveBeenCalledWith("/calendrier?vue=semaine&date=2026-12-10", { scroll: false });
      remplacer.mockReset();
      (form!.props.onFermer as () => void)();
      expect(remplacer).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllGlobals(); }
  });
});
