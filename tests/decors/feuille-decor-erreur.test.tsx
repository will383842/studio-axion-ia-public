/** FeuilleDecor : une estimation ou un geste qui échoue s'écrit dans la feuille (plus de « Préparation… » sans fin). */
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("react", async (o) => {
  const crochets = (await import("../aides/crochets-factices")).crochets;
  return { ...(await o<typeof import("react")>()), ...crochets, useEffect: (f: () => unknown) => void f() };
});
const estimer = vi.fn(async () => ({ ok: false as const, message: "Estimation impossible pour l'instant." }));
vi.mock("@/components/decors/actions", () => ({ estimerLookAction: () => estimer(), mettreEnAvantAction: vi.fn(), preparerLookAction: vi.fn(), rangerDecorAction: vi.fn(), validerDecorAction: vi.fn() }));
vi.mock("@/components/decors/RelierLookHeygen", () => ({ RelierLookHeygen: () => null }));
vi.mock("@/components/decors/VignetteDecor", () => ({ VignetteDecor: () => null }));

import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";
import { FeuilleDecor } from "@/components/decors/FeuilleDecor";

const decor = { id: "d1", nom: "Bureau", description: "", etat: "look-a-creer", libelleEtat: "À fabriquer", ton: "neutre", surDouble: false, image: null, misEnAvant: false, defautAvocat: false, clair: false, range: false, methode: "autre", looksRelies: [] } as never;

describe("FeuilleDecor", () => {
  it("estimation en échec : le message remplace « Préparation… »", async () => {
    const m = monter(FeuilleDecor, { decor, silhouette: "", onFermer: () => undefined });
    m.rendre();
    await attendre();
    const texte = texteDe(m.rendre() as ReactNode);
    expect(texte).toContain("Estimation impossible pour l'instant.");
    expect(texte).not.toContain("Préparation…");
    expect(trouver(m.rendre() as ReactNode, (e) => e.props.role === "alert").length).toBeGreaterThan(0);
  });
});
