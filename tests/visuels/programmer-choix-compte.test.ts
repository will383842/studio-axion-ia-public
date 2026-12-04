/** « Programmer » : choix du compte Facebook ou LinkedIn, passé à la création du créneau. Dépôts en mémoire, aucun appel réel. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Depot, JournalDecalage } from "@/domaine/depots";
import type { Publication } from "@/domaine/types";
import type { Visuel } from "@/domaine/visuels/visuel";
import type { CreneauPlan } from "@/services/plan-editorial";
import type { DepotsPasserelle } from "@/services/plan-vers-publication";
import { BoutonProgrammerVisuel, programmerEnUnClic } from "@/components/visuels/BoutonProgrammerVisuel";

function faux<T extends { id: string }>(): Depot<T> {
  const m = new Map<string, T>();
  return {
    async lister(f) { return [...m.values()].filter((e) => !f || f(e)).map((e) => structuredClone(e)); },
    async obtenir(id) { const e = m.get(id); return e ? structuredClone(e) : null; },
    async trouver(f) { const e = [...m.values()].find(f); return e ? structuredClone(e) : null; },
    async enregistrer(e) { m.set(e.id, structuredClone(e)); return structuredClone(e); },
    async modifier(id, p) { const e = m.get(id)!; const n = { ...e, ...p }; m.set(id, n); return structuredClone(n); },
  } as Depot<T>;
}
const T0 = "2026-11-20T10:00:00.000Z";
async function monter(reseaux: string[]) {
  const d: DepotsPasserelle = { creneaux: faux<CreneauPlan>(), journal: faux<JournalDecalage>(), publications: faux<Publication>(), visuels: faux<Visuel>() };
  await d.visuels.enregistrer({ id: "vis_1", titre: "Visuel fictif", statut: "valide", reseaux, ...{} } as unknown as Visuel);
  return d;
}

describe("Programmer : choix du compte", () => {
  it("le compte choisi devient le compte cible du créneau", async () => {
    const d = await monter(["linkedin"]);
    const r = await programmerEnUnClic(d, "vis_1", "2026-11-25", T0, undefined, "compte1:li:2");
    expect((await d.creneaux.obtenir(r.creneauId))?.compteCible).toBe("compte1:li:2");
  });
  it("sans choix : compte-studio comme avant ; un compte de forme invalide est refusé", async () => {
    const d = await monter(["linkedin"]);
    const r = await programmerEnUnClic(d, "vis_1", "2026-11-25", T0);
    expect((await d.creneaux.obtenir(r.creneauId))?.compteCible).toBe("compte-studio");
    const d2 = await monter(["linkedin"]);
    await expect(programmerEnUnClic(d2, "vis_1", "2026-11-25", T0, undefined, "../x y")).rejects.toThrow();
    expect(await d2.creneaux.lister()).toHaveLength(0);
  });
  it("le formulaire propose les comptes, avec « Choix automatique » en premier", () => {
    const html = renderToStaticMarkup(createElement(BoutonProgrammerVisuel, { id: "v", action: async () => undefined, jourParDefaut: "2026-11-25", comptes: [{ id: "a:li:1", nom: "Page A" }, { id: "a:li:profil", nom: "Profil B" }] }));
    expect(html).toContain('name="compte"');
    expect(html).toContain("Choix automatique");
    expect(html).toContain("Page A");
    expect(html).toContain('value="a:li:profil"');
  });
  it("sans liste de comptes, aucun choix n'est montré", () => {
    expect(renderToStaticMarkup(createElement(BoutonProgrammerVisuel, { id: "v", action: async () => undefined, jourParDefaut: "2026-11-25" }))).not.toContain('name="compte"');
  });
});
