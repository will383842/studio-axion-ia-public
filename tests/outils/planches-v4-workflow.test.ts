import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const yml = readFileSync(join(process.cwd(), ".github/workflows/planches-v4.yml"), "utf8");

describe("workflow planches-v4", () => {
  it("se lance à la main, en lecture seule, sans secret", () => {
    expect(yml).toContain("workflow_dispatch:");
    expect(yml).not.toMatch(/^\s+(push|pull_request|schedule):/m);
    expect(yml).toMatch(/permissions:\r?\n\s+contents: read/);
    expect(yml).not.toContain("secrets.");
  });

  it("lance deux scripts de planche qui existent", () => {
    for (const script of ["outils/planche-objets/planche.mts", "outils/tendances-2027/planche.mts"]) {
      expect(yml).toContain(script);
      expect(existsSync(join(process.cwd(), script))).toBe(true);
    }
  });
});
