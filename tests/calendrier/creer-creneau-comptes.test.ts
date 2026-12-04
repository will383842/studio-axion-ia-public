/**
 * D2 · `creerCreneau` refuse un `comptesParReseau` incohérent (clé absente des heures, identifiant invalide) : erreur claire, 0 écriture.
 * Dépôts en mémoire, aucun appel réel, données fictives.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { reinitialiserDepots } from "@/donnees/memoire";
import { creerCreneau, type DepotsPlan } from "@/services/plan-editorial";

let d: ReturnType<typeof reinitialiserDepots>;
const plan = (): DepotsPlan => ({ creneaux: d.creneauxEditoriaux as DepotsPlan["creneaux"], journal: d.journalDecalages as unknown as DepotsPlan["journal"] });
const base = { id: "c1", jourVise: "2026-12-10", heuresParReseau: { linkedin: "2026-12-10T08:00:00Z", facebook: "2026-12-10T09:00:00Z" }, compteCible: "a:li:profil", videoId: "v1" } as const;
beforeEach(() => { d = reinitialiserDepots(); });

describe("D2 · creerCreneau et comptesParReseau", () => {
  it("clé hors heuresParReseau : refus, 0 écriture", async () => {
    await expect(creerCreneau(plan(), { ...base, comptesParReseau: { instagram: "b:ig:1" } } as never, "2026-11-20T10:00:00Z")).rejects.toThrow(/instagram/);
    expect(await d.creneauxEditoriaux.compter()).toBe(0);
  });
  it.each(["", "a b", "x".repeat(81), "é:1"])("identifiant invalide « %s » : refus, 0 écriture", async (v) => {
    await expect(creerCreneau(plan(), { ...base, comptesParReseau: { facebook: v } } as never, "2026-11-20T10:00:00Z")).rejects.toThrow(/compte/i);
    expect(await d.creneauxEditoriaux.compter()).toBe(0);
  });
  it("comptes cohérents : créé et gardé tel quel", async () => {
    const c = await creerCreneau(plan(), { ...base, comptesParReseau: { facebook: "b:fb:2" } } as never, "2026-11-20T10:00:00Z");
    expect(c.comptesParReseau).toEqual({ facebook: "b:fb:2" });
    expect(await d.creneauxEditoriaux.compter()).toBe(1);
  });
  it("sans le champ : créé comme avant", async () => {
    const c = await creerCreneau(plan(), base as never, "2026-11-20T10:00:00Z");
    expect(c.comptesParReseau).toBeUndefined();
  });
});
