/**
 * Garde « pas d'article du générateur sur Instagram ni LinkedIn » : un créneau qui ne vise que ces réseaux avec un visuel
 * d'origine article est refusé (rien d'écrit), au lieu de passer « programme » avec 0 Publication. Dépôts en mémoire, données fictives.
 */
import { describe, expect, it } from "vitest";
import type { Depot, JournalDecalage } from "@/domaine/depots";
import type { Publication } from "@/domaine/types";
import type { Visuel } from "@/domaine/visuels/visuel";
import type { CreneauPlan } from "@/services/plan-editorial";
import { programmerVisuel, type DepotsPasserelle } from "@/services/plan-vers-publication";

function faux<T extends { id: string }>(): Depot<T> {
  const m = new Map<string, T>();
  return {
    async lister(f) { return [...m.values()].filter((e) => !f || f(e)).map((e) => structuredClone(e)); },
    async obtenir(id) { const e = m.get(id); return e ? structuredClone(e) : null; },
    async trouver(f) { const e = [...m.values()].find(f); return e ? structuredClone(e) : null; },
    async enregistrer(e) { m.set(e.id, structuredClone(e)); return structuredClone(e); },
    async modifier(id, p) {
      const e = m.get(id);
      if (!e) throw new Error("absent");
      const n = { ...e, ...p }; m.set(id, n); return structuredClone(n);
    },
  } as Depot<T>;
}
const T0 = "2026-11-20T10:00:00.000Z";

async function monter(heures: Record<string, string>, sousType: string) {
  const d: DepotsPasserelle = { creneaux: faux<CreneauPlan>(), journal: faux<JournalDecalage>(), publications: faux<Publication>(), visuels: faux<Visuel>() };
  await d.visuels.enregistrer({ id: "vis_1", titre: "Visuel fictif", statut: "valide", famille: "carrousel", sousType } as unknown as Visuel);
  await d.creneaux.enregistrer({
    id: "c1", jourVise: "2026-11-25", compteCible: "compte-fictif-1", visuelId: "vis_1", statut: "valide", decalages: 0,
    heuresParReseau: heures,
  } as unknown as CreneauPlan);
  return d;
}

describe("programmerVisuel et la garde des articles", () => {
  it("refuse un créneau qui ne vise qu'Instagram et LinkedIn avec un visuel d'origine article : rien d'écrit", async () => {
    const d = await monter({ instagram: "2026-11-25T16:00:00.000Z", linkedin: "2026-11-25T08:30:00.000Z" }, "article");
    await expect(programmerVisuel(d, "c1", T0)).rejects.toThrow(/générateur d'articles.*refus, rien d'écrit/);
    expect(await d.publications.lister()).toHaveLength(0);
    expect((await d.visuels.obtenir("vis_1"))?.statut).toBe("valide");
    expect((await d.creneaux.obtenir("c1"))?.statut).toBe("valide");
  });

  it("garde les autres réseaux d'un créneau mixte avec un visuel d'origine article", async () => {
    const d = await monter({ instagram: "2026-11-25T16:00:00.000Z", facebook: "2026-11-25T17:00:00.000Z" }, "article");
    const pubs = await programmerVisuel(d, "c1", T0);
    expect(pubs.map((p) => p.reseau)).toEqual(["facebook"]);
  });
});
