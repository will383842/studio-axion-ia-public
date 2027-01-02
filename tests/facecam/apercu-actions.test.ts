/** X-22d : les deux actions de l'aperçu, et le chemin de réglages qu'elles partagent avec « Faire la vidéo ». */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  preparer: vi.fn(),
  lancer: vi.fn(),
  annuler: vi.fn(),
  rafraichir: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/app/(studio)/face-camera/rafraichir", () => ({ rafraichirFaceCamera: h.rafraichir }));
vi.mock("@/services/monteur-facecam", () => ({ preparerReglages: h.preparer }));
vi.mock("@/services/apercu-facecam", () => ({ lancerApercu: h.lancer, annulerApercu: h.annuler }));

const { lancerApercuAction, annulerApercuAction } = await import("@/app/(studio)/videos/actions-facecam");

beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset();
});

describe("lancerApercuAction", () => {
  it("prépare les réglages puis lance avec les styles et les entrées, et rafraîchit", async () => {
    h.preparer.mockResolvedValue({ changes: {}, styles: { lut: null }, entrees: { a: 1 }, phrase: "p" });
    h.lancer.mockResolvedValue({ travailId: "t", versionId: "v", pretVers: "14 h 05" });
    expect(await lancerApercuAction("v1", { retouche: "soigne" })).toEqual({ ok: true, donnees: { travailId: "t", pretVers: "14 h 05" } });
    expect(h.preparer).toHaveBeenCalledWith("v1", { retouche: "soigne" });
    expect(h.lancer).toHaveBeenCalledWith("v1", { styles: { lut: null }, entrees: { a: 1 } });
    expect(h.rafraichir).toHaveBeenCalledWith("v1");
  });
  it("rien de changé : refus avec la phrase, aucun aperçu, aucun rafraîchissement", async () => {
    h.preparer.mockResolvedValue({ rien: true });
    expect(await lancerApercuAction("v1", {})).toMatchObject({ ok: false, message: "Il n'y a rien à voir : rien n'a changé." });
    expect(h.lancer).not.toHaveBeenCalled();
    expect(h.rafraichir).not.toHaveBeenCalled();
  });
});

describe("annulerApercuAction", () => {
  it("rend ce qu'a fait le service, puis rafraîchit", async () => {
    h.annuler.mockResolvedValue({ annule: true });
    expect(await annulerApercuAction("v1")).toEqual({ ok: true, donnees: { annule: true } });
    expect(h.rafraichir).toHaveBeenCalledWith("v1");
  });
  it("échec : le message, sans rafraîchir", async () => {
    const { ErreurStudio } = await import("@/services/_commun");
    h.annuler.mockRejectedValue(new ErreurStudio("X", "Non."));
    expect(await annulerApercuAction("v1")).toMatchObject({ ok: false, message: "Non." });
    expect(h.rafraichir).not.toHaveBeenCalled();
  });
});
