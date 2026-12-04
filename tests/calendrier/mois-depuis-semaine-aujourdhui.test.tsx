/** Semaine → Mois : le mois proposé est celui d'aujourd'hui quand aujourd'hui est dans la semaine affichée. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/services/publications", () => ({ listerCalendrier: async () => [], listerAProgrammer: async () => [] }));

async function lienMois(params: Record<string, string>, now = "2026-12-04T10:00:00Z") {
  vi.resetModules();
  vi.useFakeTimers({ now: new Date(now), toFake: ["Date"] });
  const { default: Page } = await import("../../src/app/(studio)/calendrier/page");
  const h = renderToStaticMarkup(await Page({ searchParams: Promise.resolve(params) }));
  return [...h.matchAll(/href="(\/calendrier\?vue=mois[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

describe("lien « Mois » depuis la Semaine", () => {
  it("semaine du 30 nov au 6 déc, aujourd'hui le 4 : le mois d'aujourd'hui (décembre)", async () => {
    const liens = await lienMois({ vue: "semaine" });
    expect(liens).toContain("/calendrier?vue=mois&date=2026-12-04");
    expect(liens.some((l) => l.includes("date=2026-11"))).toBe(false);
  });
  it("même chose avec ?date= dans la semaine d'aujourd'hui", async () => {
    const liens = await lienMois({ vue: "semaine", date: "2026-12-01" });
    expect(liens).toContain("/calendrier?vue=mois&date=2026-12-04");
  });
  it("une autre semaine (sans aujourd'hui) garde le mois du lundi affiché", async () => {
    const liens = await lienMois({ vue: "semaine", date: "2026-11-23" });
    expect(liens).toContain("/calendrier?vue=mois&date=2026-11-23");
  });
});
