/** ST-5 : LinkedIn avec les deux comptes cochés donne 2 créneaux, chacun avec son compte, sans avertissement de quota croisé. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesParReseau: async () => ({ linkedin: { choix: [{ id: "li-1", nom: "A" }, { id: "li-2", nom: "B" }] } }) }));

import { ajouterEntree } from "@/app/(studio)/calendrier/actions/ajouter";
import { compteDuReseau } from "@/domaine/plan-editorial/types";
import { reinitialiserDepots } from "@/donnees/memoire";

beforeEach(() => { reinitialiserDepots(); vi.useFakeTimers({ now: new Date("2026-11-20T10:00:00Z") }); });
afterEach(() => vi.useRealTimers());

describe("ajouterEntree : deux comptes LinkedIn le même jour", () => {
  it("2 créneaux, chacun son compte, aucun avertissement de quota", async () => {
    const d = reinitialiserDepots();
    const base = { jour: "2026-12-03", videoId: "v1", reseau: "linkedin" as const };
    const r1 = await ajouterEntree({ ...base, compteCible: "li-1", cle: "d1" });
    const r2 = await ajouterEntree({ ...base, compteCible: "li-2", cle: "d2" });
    expect(r1.ok && r2.ok).toBe(true);
    for (const r of [r1, r2]) if (r.ok) expect(r.avertissement).toBeUndefined();
    const l = await d.creneauxEditoriaux.lister();
    expect(l).toHaveLength(2);
    expect(l.map((c) => compteDuReseau(c, "linkedin")).sort()).toEqual(["li-1", "li-2"]);
  });
});
