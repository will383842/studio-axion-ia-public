/** « Préparer la démo » (vitrine) : la phrase dit la vérité, rien n'est envoyé. */
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/components/formats/vitrines/EnvoiDemoFacecam", () => ({ EnvoiDemoFacecam: () => null }));

import { monter, trouver } from "../aides/crochets-factices";
import { FormulaireDemoFacecam } from "@/components/formats/vitrines/FormulaireDemoFacecam";
import { PauseVitrine } from "@/components/formats/vitrines/RemarquesFiche";

type El = ReactElement<Record<string, unknown>>;

describe("vitrine démo facecam", () => {
  it("après « Préparer la démo » : « Rien n'est envoyé pour l'instant. », jamais « gardées »", () => {
    const vitrine = FormulaireDemoFacecam({}) as El;
    const m = monter(vitrine.type as (p: unknown) => ReactNode, {});
    const formulaire = trouver(m.rendre() as ReactNode, (e) => e.type === "form")[0] as El;
    (formulaire.props.onSubmit as (e: unknown) => void)({ preventDefault: () => undefined });
    const pause = trouver(m.rendre() as ReactNode, (e) => e.type === PauseVitrine)[0] as El;
    expect(String(pause.props.phrase)).toContain("Rien n'est envoyé pour l'instant.");
    expect(String(pause.props.phrase)).not.toMatch(/gardées/);
  });
});
