/** D3 : l'entrée d'un créneau porte, pour chaque réseau, SON compte (compteDuReseau) ; sans comptesParReseau, compteCible vaut pour tous. */
import { describe, expect, it } from "vitest";
import type { Depot } from "@/domaine/depots";
import { listerEntrees, type DepotsCalendrier } from "@/services/calendrier";
import { familleDe, type CanalRepere } from "@/components/calendrier/comptes-calendrier";

function faux<T extends { id: string }>(init: T[] = []): Depot<T> {
  const m = new Map<string, T>(init.map((e) => [e.id, e]));
  return { async lister(f?: (e: T) => boolean) { return [...m.values()].filter((e) => !f || f(e)); }, async obtenir(id: string) { return m.get(id) ?? null; } } as unknown as Depot<T>;
}
const depots = (creneaux: unknown[]): DepotsCalendrier => ({ creneaux: faux(creneaux as never[]), publications: faux(), videos: faux(), visuels: faux() }) as unknown as DepotsCalendrier;
const base = { jourVise: "2026-11-24", statut: "valide", decalages: 0, heuresParReseau: { linkedin: "2026-11-24T09:00:00.000Z", facebook: "2026-11-24T10:00:00.000Z" } };
const canaux: CanalRepere[] = [
  { id: "x:li:page", nom: "Axion IA", service: "linkedin" },
  { id: "x:fb:2", nom: "Page de Prénom Test", service: "facebook" },
];

describe("entrée de créneau : le compte de chaque réseau", () => {
  it("LinkedIn et Facebook avec comptesParReseau : chaque réseau garde son compte et sa famille", async () => {
    const e = (await listerEntrees(depots([{ ...base, id: "c1", compteCible: "x:li:page", comptesParReseau: { facebook: "x:fb:2" } }]), "2026-11-23", "2026-11-29"))[0] as unknown as { comptes?: Record<string, string> };
    expect(e.comptes).toEqual({ linkedin: "x:li:page", facebook: "x:fb:2" });
    expect(familleDe(e.comptes!.linkedin, "linkedin", canaux)).toBe("marque");
    expect(familleDe(e.comptes!.facebook, "facebook", canaux)).toBe("personne");
  });
  it("créneau ancien, sans comptesParReseau : compteCible pour tous les réseaux", async () => {
    const e = (await listerEntrees(depots([{ ...base, id: "c2", compteCible: "x:li:page" }]), "2026-11-23", "2026-11-29"))[0] as unknown as { comptes?: Record<string, string> };
    expect(e.comptes).toEqual({ linkedin: "x:li:page", facebook: "x:li:page" });
  });
});
