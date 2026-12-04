/** P1 : « Ajouter ce jour-là » relaie les comptes Pinterest au formulaire (la case n'est plus grisée). */
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdReseau } from "@/domaine/types";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets, useId: () => "id-fixe" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/components/calendrier/AjouterEntreeProposant", async () => {
  const { AjouterEntree } = await import("@/components/calendrier/AjouterEntree");
  return { AjouterEntreeProposant: (p: Record<string, unknown>) => <AjouterEntree {...(p as object as Parameters<typeof AjouterEntree>[0])} /> };
});

import { monter, trouver } from "../aides/crochets-factices";
beforeEach(() => { monter(() => null, {}).rendre(); });

const reseaux: IdReseau[] = ["pinterest", "linkedin"];
const base = { jour: "2026-12-10", aujourdhui: "2026-12-04", reseaux, comptes: {}, ajout: "pinterest" };

vi.setConfig({ testTimeout: 30000 });
describe("AjouterDuJour : comptes Pinterest (P1)", () => {
  it("transmet comptesReseau au formulaire", async () => {
    const { AjouterDuJour } = await import("@/components/calendrier/AjouterDuJour");
    const { AjouterEntreeProposant } = await import("@/components/calendrier/AjouterEntreeProposant");
    const comptesReseau = { pinterest: { choix: [{ id: "pin:1", nom: "Axion" }], memorises: [] } };
    const el = trouver(monter(AjouterDuJour, { ...base, comptesReseau }).rendre() as ReactNode, (e) => e.type === AjouterEntreeProposant)[0] as ReactElement<Record<string, unknown>>;
    expect(el.props.comptesReseau).toEqual(comptesReseau);
  });
  it("avec un compte relié : pas de « Aucun compte Pinterest relié. », la case « Axion » est là", async () => {
    const { AjouterDuJour } = await import("@/components/calendrier/AjouterDuJour");
    const html = renderToStaticMarkup(monter(AjouterDuJour, { ...base, comptesReseau: { pinterest: { choix: [{ id: "pin:1", nom: "Axion" }], memorises: [] } } }).rendre() as ReactElement);
    expect(html).not.toContain("Aucun compte Pinterest relié.");
    expect(html).toContain("Axion");
  });
  it("sans compte Pinterest : la phrase reste (non-régression)", async () => {
    const { AjouterDuJour } = await import("@/components/calendrier/AjouterDuJour");
    const html = renderToStaticMarkup(monter(AjouterDuJour, { ...base, comptesReseau: {} }).rendre() as ReactElement);
    expect(html).toContain("Aucun compte Pinterest relié.");
  });
});
