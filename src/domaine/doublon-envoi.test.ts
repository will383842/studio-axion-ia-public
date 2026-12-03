import { describe, expect, it } from "vitest";
import { ecarterDoublonsEnvoi } from "./doublon-envoi";

const rap = (id: string) => ({ id, reseau: "instagram" as const, via: "zernio" as const, statut: "programmee" as const, idExterne: "z1", rapatrieeLe: "2026-12-01T00:00:00Z", canalId: "c1", date: "2026-12-10T10:00:00Z" });

describe("ecarterDoublonsEnvoi : même post du diffuseur", () => {
  it("deux lignes rapatriées du même post, réseau et compte = une seule carte", () => {
    const r = ecarterDoublonsEnvoi([rap("zr_z1_c1"), rap("zr_z1_c1bis")], []);
    expect(r).toHaveLength(1);
    expect(r[0].id).toBe("zr_z1_c1");
  });
  it("même post sur deux réseaux : deux cartes", () => {
    expect(ecarterDoublonsEnvoi([rap("a"), { ...rap("b"), reseau: "facebook" as const }], [])).toHaveLength(2);
  });
});
