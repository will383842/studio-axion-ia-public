import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CLE_REGLAGE_PONT_MONTEUR, unSeulChatFacecam } from "@/services/retouche-chat/pont-monteur";

const fichiers = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    if (n === "node_modules") return [];
    const p = join(d, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });

describe("réglage « un seul chat » (C7-11-a, X-43)", () => {
  it("a) éteint : tout sauf true exact", async () => {
    for (const valeur of [undefined, false, "true", 1]) expect(await unSeulChatFacecam(vi.fn(async () => valeur))).toBe(false);
    expect(await unSeulChatFacecam(vi.fn(async () => Promise.reject(new Error("base"))))).toBe(false);
  });

  it("b) allumé : la clé est lue une fois, avec son défaut éteint", async () => {
    const lire = vi.fn(async () => true);
    expect(await unSeulChatFacecam(lire)).toBe(true);
    expect(lire.mock.calls).toEqual([[CLE_REGLAGE_PONT_MONTEUR, false]]);
  });

  it("c) gardes de texte : un seul lecteur de la clé, un seul importeur, pas de lireParametre", () => {
    const src = readFileSync("src/services/retouche-chat/pont-monteur.ts", "utf8");
    expect(src).not.toMatch(/(?:from|import)\s*\(?\s*["'][^"']*(?:monteur-facecam|depense-claude-video)["']/);
    expect(src).not.toContain("lireParametre(");
    const autres = fichiers("src").filter((f) => !f.endsWith("pont-monteur.ts"));
    expect(autres.filter((f) => readFileSync(f, "utf8").includes(CLE_REGLAGE_PONT_MONTEUR))).toEqual([]);
    expect(autres.filter((f) => /from "@\/services\/retouche-chat\/pont-monteur"/.test(readFileSync(f, "utf8")))).toEqual([join("src", "app", "(studio)", "face-camera", "[videoId]", "page.tsx"), join("src", "app", "(studio)", "videos", "[id]", "page.tsx"), join("src", "services", "monteur-facecam.ts")]);
  });
});
