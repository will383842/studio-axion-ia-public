/** T7 · action serveur de la fiche : entrée invalide, succès, exception. Lecture seule, aucun appel réel. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const exigerSession = vi.fn(async () => ({}));
const controler = vi.fn();
vi.mock("@/services/auth", () => ({ exigerSession: () => exigerSession() }));
vi.mock("@/services/epingles/controle-epingle-depart", () => ({ controlerCreneauEpingle: (x: string) => controler(x) }));

const { controlerEpingleFicheAction } = await import("@/app/(studio)/calendrier/actions/controle-epingle");

beforeEach(() => {
  controler.mockReset();
  exigerSession.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("controlerEpingleFicheAction", () => {
  it.each(["", "   ", "a b", "x".repeat(121), 42 as unknown as string])("entrée invalide %j : indisponible, aucun contrôle lancé", async (v) => {
    const r = await controlerEpingleFicheAction(v);
    expect(r.ok).toBe(false);
    expect(controler).not.toHaveBeenCalled();
  });
  it("succès : rend le verdict sérialisable", async () => {
    const v = { ok: true, bloquants: [], avertissements: [], incertain: false };
    controler.mockResolvedValue(v);
    const r = await controlerEpingleFicheAction("cre_1");
    expect(r).toEqual({ ok: true, donnees: v });
    expect(controler).toHaveBeenCalledTimes(1);
    expect(controler).toHaveBeenCalledWith("cre_1");
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });
  it("pas une épingle : null, sans planter", async () => {
    controler.mockResolvedValue(undefined);
    expect(await controlerEpingleFicheAction("cre_2")).toEqual({ ok: true, donnees: null });
  });
  it("exception : état « indisponible », sans planter", async () => {
    controler.mockRejectedValue(new Error("réseau"));
    const r = await controlerEpingleFicheAction("cre_3");
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("réseau");
  });
});
