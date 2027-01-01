/** D11 · relecture : carte animée avant envoi, serveur strict sur le média, « Épingle » grise les autres réseaux. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesParReseau: async () => ({}) }));
import { reinitialiserDepots } from "@/donnees/memoire";
import { ajouterEntree, type SaisieEntree } from "@/app/(studio)/calendrier/actions/ajouter";
import { raisonEpingle } from "@/components/calendrier/AjouterEntree";

let d: ReturnType<typeof reinitialiserDepots>;
beforeEach(() => { d = reinitialiserDepots(); vi.useFakeTimers({ now: new Date("2026-11-20T10:00:00Z") }); });
const base = (cle: string, p: Partial<SaisieEntree>): SaisieEntree => ({ jour: "2026-12-03", compteCible: "compte-studio", reseau: "linkedin", videoId: "v1", cle, ...p });

describe("D11 relecture", () => {
  it("un créneau « infographie-animee » donne une carte vidéo animée avant l'envoi", async () => {
    vi.resetModules();
    vi.doMock("server-only", () => ({}));
    const { chargerCreneauxProposes } = await import("@/app/(studio)/calendrier/charger-plan");
    await ajouterEntree(base("a1", { type: "infographie-animee" }));
    const cartes = await chargerCreneauxProposes("2026-12-01", "2026-12-07");
    expect(cartes).toHaveLength(1);
    expect(cartes[0]).toMatchObject({ type: "video", animee: true });
  });
  it("un créneau « epingle » ne retombe pas sur « video » par défaut sans animee", async () => {
    vi.resetModules();
    vi.doMock("server-only", () => ({}));
    const { chargerCreneauxProposes } = await import("@/app/(studio)/calendrier/charger-plan");
    await ajouterEntree(base("e1", { type: "epingle", reseau: "pinterest" }));
    const cartes = await chargerCreneauxProposes("2026-12-01", "2026-12-07");
    expect(cartes[0]?.animee).toBeUndefined();
  });
  it("serveur : « infographie-animee » refusée avec un visuel (non vidéo)", async () => {
    const r = await ajouterEntree(base("a2", { type: "infographie-animee", videoId: undefined, visuelId: "vis1" }));
    expect(r.ok).toBe(false);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("formulaire : « Épingle » grise tout réseau autre que Pinterest", () => {
    expect(raisonEpingle("epingle", "linkedin")).toBe("Une épingle ne va que sur Pinterest");
    expect(raisonEpingle("epingle", "instagram")).toBe("Une épingle ne va que sur Pinterest");
    expect(raisonEpingle("epingle", "pinterest")).toBeNull();
    expect(raisonEpingle("video", "linkedin")).toBeNull();
  });
});
