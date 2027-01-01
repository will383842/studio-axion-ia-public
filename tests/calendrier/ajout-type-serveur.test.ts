/** D11 : l'action accepte « infographie-animee » et « epingle » ; une épingle ne va que sur Pinterest. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesParReseau: async () => ({}) }));
import { reinitialiserDepots } from "@/donnees/memoire";
import { ajouterEntree, type SaisieEntree } from "@/app/(studio)/calendrier/actions/ajouter";

let d: ReturnType<typeof reinitialiserDepots>;
beforeEach(() => { d = reinitialiserDepots(); vi.useFakeTimers({ now: new Date("2026-11-20T10:00:00Z") }); });
const base = (cle: string, p: Partial<SaisieEntree>): SaisieEntree => ({ jour: "2026-12-03", compteCible: "compte-studio", reseau: "linkedin", videoId: "v1", cle, ...p });

describe("ajouterEntree : types d'ajout", () => {
  it("infographie animée : le créneau porte typeContenu", async () => {
    expect((await ajouterEntree(base("t1", { type: "infographie-animee" }))).ok).toBe(true);
    expect(((await d.creneauxEditoriaux.lister())[0] as { typeContenu?: string }).typeContenu).toBe("infographie-animee");
  });
  it("épingle sur Pinterest : acceptée ; sur LinkedIn : refus clair, 0 créneau", async () => {
    expect((await ajouterEntree(base("t2", { type: "epingle", reseau: "pinterest" }))).ok).toBe(true);
    const r = await ajouterEntree(base("t3", { type: "epingle" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/Pinterest/);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
  });
});
