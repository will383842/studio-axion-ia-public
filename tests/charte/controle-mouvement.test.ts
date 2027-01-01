/** D-02 : la machine refuse qu'un modèle invente son propre mouvement (`scripts/controle-mouvement.mjs`). */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "scripts/controle-mouvement.mjs");
const dossiers: string[] = [];
afterEach(() => { for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true }); });

function controler(fichiers: Record<string, string>, permis: Record<string, Record<string, number>> = {}, minimum = 1) {
  const racine = mkdtempSync(join(tmpdir(), "mvt-"));
  dossiers.push(racine);
  for (const [nom, src] of Object.entries(fichiers)) {
    mkdirSync(join(racine, "v4", nom, ".."), { recursive: true });
    writeFileSync(join(racine, "v4", nom), src);
  }
  writeFileSync(join(racine, "exceptions.json"), JSON.stringify({ date: "2027-01-01", fichiers: permis }));
  const r = spawnSync(process.execPath, [SCRIPT, "--racine", racine, "--dossier", "v4", "--exceptions", "exceptions.json", "--minimum", String(minimum)], { encoding: "utf8" });
  return { code: r.status, texte: r.stdout + r.stderr };
}

describe("D-02 · contrôle du mouvement", () => {
  it.each([
    ["spring(", "const s = spring({ frame: 1, fps: 30 });"],
    ["Easing.", "const e = Easing.in(Easing.cubic);"],
    ["cubic-bezier", 'const t = "cubic-bezier(0,0,1,1)";'],
    ["blur(", 'const f = "blur(4px)";'],
    ["couleur", 'const c = "#123456";'],
    ["couleur", "const c = `rgba(0, 0, 0, 0.5)`;"],
  ])("faux modèle avec %s : refusé, avec fichier, ligne, règle et remède", (regle, ligne) => {
    const r = controler({ "Modele.tsx": `import x from "y";\n${ligne}\n` });
    expect(r.code).toBe(1);
    expect(r.texte).toContain(`v4/Modele.tsx:2 [${regle}]`);
    expect(r.texte).toMatch(/employez/);
  });

  it("faux modèle avec `entrer(` : accepté ; commentaires non lus", () => {
    const r = controler({ "Modele.tsx": "// spring( interdit\n/* Easing.out\n #ffffff */\nconst p = entrer(3); const u = 'https://x'; // blur(\n" });
    expect(r.code).toBe(0);
  });

  it("communs, planches, scènes et mesures ne sont pas lus", () => {
    const src = "spring()\n";
    const r = controler({ "communs/a.ts": src, "lot1/PlancheA.tsx": src, "lot1/ScenesA.tsx": src, "lot4/mesurer-x.tsx": src, "lot5/plan-lot5.ts": src, "lot6/rendus-a.tsx": src, "lot6/entree-a.tsx": src, "lot1/Bon.tsx": "entrer(1)\n" });
    expect(r.code).toBe(0);
  });

  it("une exception couvre exactement son nombre de lignes : plus = rouge, moins = rouge, fichier inconnu = rouge", () => {
    const deux = "Easing.a\nEasing.b\n";
    expect(controler({ "A.tsx": deux }, { "v4/A.tsx": { "Easing.": 2 } }).code).toBe(0);
    expect(controler({ "A.tsx": deux }, { "v4/A.tsx": { "Easing.": 1 } }).code).toBe(1);
    const moins = controler({ "A.tsx": "Easing.a\n" }, { "v4/A.tsx": { "Easing.": 2 } });
    expect(moins.code).toBe(1);
    expect(moins.texte).toContain("retirez cette exception");
    expect(controler({ "A.tsx": "x\n" }, { "v4/Parti.tsx": { "Easing.": 1 } }).code).toBe(1);
  });

  it("un contrôle qui ne lit rien est rouge", () => {
    expect(controler({ "A.tsx": "x\n" }, {}, 26).code).toBe(1);
  });

  it("le dépôt est vert, le contrôle lit au moins 26 fichiers et la CI le lance", () => {
    const r = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
    expect(r.stdout + r.stderr).toMatch(/(\d+) fichiers lus/);
    expect(Number(/(\d+) fichiers lus/.exec(r.stdout)![1])).toBeGreaterThanOrEqual(26);
    expect(r.status).toBe(0);
    expect(readFileSync(join(process.cwd(), ".github/workflows/verifier.yml"), "utf8")).toContain("node scripts/controle-mouvement.mjs");
  });
});
