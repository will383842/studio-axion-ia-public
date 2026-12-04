/** ST-5 : le serveur refuse LinkedIn ou Facebook sur « compte-studio » quand le réseau a au moins 2 comptes. Aucun appel réel. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
let comptes: Record<string, { choix: { id: string; nom: string }[] }> = {};
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesParReseau: async () => comptes }));

import { ajouterEntree } from "@/app/(studio)/calendrier/actions/ajouter";
import { compteDuReseau } from "@/domaine/plan-editorial/types";
import { reinitialiserDepots } from "@/donnees/memoire";

const base = { jour: "2026-12-03", videoId: "v1" };
const deux = (a: string, b: string) => ({ choix: [{ id: a, nom: "A" }, { id: b, nom: "B" }] });
beforeEach(() => { reinitialiserDepots(); comptes = {}; vi.useFakeTimers({ now: new Date("2026-11-20T10:00:00Z") }); });
afterEach(() => vi.useRealTimers());

describe("ajouterEntree : compte obligatoire quand un réseau a plusieurs comptes", () => {
  it("compte-studio + Facebook avec 2 pages : refus clair, 0 créneau", async () => {
    comptes = { facebook: deux("fb-1", "fb-2") };
    const d = reinitialiserDepots();
    const r = await ajouterEntree({ ...base, reseau: "facebook", compteCible: "compte-studio", cle: "s1" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/Choisissez le compte Facebook/);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("idem LinkedIn avec 2 comptes", async () => {
    comptes = { linkedin: deux("li-1", "li-2") };
    expect((await ajouterEntree({ ...base, reseau: "linkedin", compteCible: "compte-studio", cle: "s2" })).ok).toBe(false);
  });
  it("un compte précis, ou un seul compte relié : accepté", async () => {
    comptes = { facebook: deux("fb-1", "fb-2") };
    expect((await ajouterEntree({ ...base, reseau: "facebook", compteCible: "fb-2", cle: "s3" })).ok).toBe(true);
    comptes = { linkedin: { choix: [{ id: "li-1", nom: "A" }] } };
    expect((await ajouterEntree({ ...base, reseau: "linkedin", compteCible: "compte-studio", cle: "s4" })).ok).toBe(true);
  });
  it("un compte qui n'est pas dans les choix du réseau : refus, 0 créneau", async () => {
    comptes = { facebook: deux("fb-1", "fb-2"), linkedin: deux("li-1", "li-2") };
    const d = reinitialiserDepots();
    const r = await ajouterEntree({ ...base, reseau: "facebook", compteCible: "li-1", cle: "s5" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toBe("Ce compte n'est pas un compte Facebook relié.");
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("le créneau naît avec comptesParReseau ; pas sur compte-studio", async () => {
    comptes = { linkedin: deux("li-1", "li-2") };
    const d = reinitialiserDepots();
    await ajouterEntree({ ...base, reseau: "linkedin", compteCible: "li-2", cle: "s6" });
    comptes = {};
    await ajouterEntree({ ...base, reseau: "instagram", compteCible: "compte-studio", cle: "s7" });
    const l = await d.creneauxEditoriaux.lister();
    const a = l.find((c) => c.id === "manuel-s6")!;
    expect(a.comptesParReseau).toEqual({ linkedin: "li-2" });
    expect(compteDuReseau(a, "linkedin")).toBe("li-2");
    expect(l.find((c) => c.id === "manuel-s7")!.comptesParReseau).toBeUndefined();
  });
});
