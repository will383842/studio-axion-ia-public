// [TIERS-L2] Garde du workflow essai-modele-tiers.yml : le YAML est lu comme du texte (aucun reseau).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MARGE_CODER, MARGE_PR } from "../../outils/gardes/heures-tiers.mjs";

const TEXTE = fs.readFileSync(path.resolve(__dirname, "../../.github/workflows/essai-modele-tiers.yml"), "utf8");
const LIGNES = TEXTE.split(/\r?\n/);

// Decoupe en jobs : un job commence par "  nom:" (2 espaces) sous "jobs:".
function jobs(): Record<string, string[]> {
  const debut = LIGNES.findIndex((l) => l === "jobs:");
  expect(debut).toBeGreaterThan(0);
  const res: Record<string, string[]> = {};
  let courant: string | null = null;
  for (const l of LIGNES.slice(debut + 1)) {
    const m = /^ {2}([a-z][a-z-]*):\s*$/.exec(l);
    if (m) { courant = m[1]; res[courant] = []; continue; }
    if (courant) res[courant].push(l);
  }
  return res;
}
const J = jobs();
const bloc = (n: string) => J[n].join("\n");

// Corps des "run:" d'un job (bloc ou ligne unique).
function corpsRun(lignes: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lignes.length; i++) {
    const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(lignes[i]);
    if (!m) continue;
    const indent = m[1].length;
    if (/^[|>]/.test(m[2])) {
      for (let k = i + 1; k < lignes.length; k++) {
        const l = lignes[k];
        if (l.trim() !== "" && l.length - l.trimStart().length <= indent) break;
        out.push(l);
      }
    } else out.push(m[2]);
  }
  return out;
}

describe("essai-modele-tiers.yml (lot L2)", () => {
  it("les 5 jobs attendus existent", () => {
    expect(Object.keys(J)).toEqual(["choisir", "coder", "verifier-correctif", "relire-pr", "publier-verdict"]);
  });

  it("timeout-minutes + 10 = MARGE_CODER (coder) et MARGE_PR (relire-pr)", () => {
    const t = (n: string) => Number(/^ {4}timeout-minutes:\s*(\d+)\s*$/m.exec(bloc(n))?.[1]);
    expect(t("coder") + 10).toBe(MARGE_CODER);
    expect(t("relire-pr") + 10).toBe(MARGE_PR);
  });

  it("la garde horaire utilise les durees des jobs (80 et 40)", () => {
    expect(/DUREE: "80"/.test(bloc("coder"))).toBe(true);
    expect(/DUREE: "40"/.test(bloc("relire-pr"))).toBe(true);
  });

  it("aucun inputs.fournisseur|modele|relecteur hors choisir, run-name et concurrency", () => {
    const fautes: string[] = [];
    LIGNES.forEach((l, i) => {
      if (!/inputs\.(fournisseur|modele|relecteur)\b/.test(l)) return;
      if (/^\s*#/.test(l) || /^run-name:/.test(l) || /^\s*group:/.test(l)) return;
      fautes.push(`${i + 1}: ${l.trim().slice(0, 80)}`);
    });
    const dansChoisir = fautes.filter((f) => {
      const n = Number(f.split(":")[0]);
      const debut = LIGNES.findIndex((l) => /^ {2}choisir:\s*$/.test(l)) + 1;
      const fin = LIGNES.findIndex((l) => /^ {2}coder:\s*$/.test(l)) + 1;
      return n >= debut && n < fin;
    });
    expect(fautes.filter((f) => !dansChoisir.includes(f))).toEqual([]);
  });

  it("choisir : aucune interpolation dans un run:", () => {
    const corps = corpsRun(J["choisir"]).filter((l) => l.includes("${{"));
    expect(corps).toEqual([]);
  });

  it("aucun set -x ni ACTIONS_STEP_DEBUG hors commentaires", () => {
    const code = LIGNES.filter((l) => !/^\s*#/.test(l)).join("\n");
    expect(/set\s+-[a-z]*x/.test(code)).toBe(false);
    expect(/ACTIONS_STEP_DEBUG/.test(code)).toBe(false);
  });

  it("needs.choisir.result == 'success' dans les 4 jobs en aval", () => {
    for (const n of ["coder", "verifier-correctif", "relire-pr", "publier-verdict"]) {
      expect(bloc(n), n).toContain("needs.choisir.result == 'success'");
      expect(bloc(n), n).toContain("needs.choisir.outputs.fournisseur != 'aucun'");
    }
  });

  it("aucun niveau de service lent, quelle que soit la casse", () => {
    expect(/flex|service_tier/i.test(TEXTE)).toBe(false);
  });

  it("seulement DeepSeek : ni kimi ni mimo", () => {
    expect(/kimi|mimo|moonshot/i.test(TEXTE)).toBe(false);
  });

  it("DeepInfra : une seule chaine de modele, le Flash exact", () => {
    const modeles = new Set(TEXTE.match(/deepseek-ai\/[A-Za-z0-9._-]+/g) ?? []);
    expect([...modeles]).toEqual(["deepseek-ai/DeepSeek-V4.1-Flash"]);
    expect(TEXTE).toContain("deepinfra : seul le Flash exact est permis");
  });

  it("le fournisseur par defaut est auto", () => {
    expect(TEXTE).toContain("options: [auto, deepseek, deepinfra]");
    expect(/options: \[auto, deepseek, deepinfra\]\n\s+default: auto/.test(TEXTE)).toBe(true);
  });

  it("etapes nommees exactement (le lanceur les lit)", () => {
    expect(bloc("choisir")).toContain("- name: Refus durs");
    expect(bloc("choisir")).toContain("- name: Soldes (cle)");
    expect(bloc("choisir")).toContain("- name: Choisir (sans cle)");
    for (const n of ["coder", "relire-pr"]) {
      expect(bloc(n), n).toContain("- name: Garde horaire");
      expect(bloc(n), n).toContain("- name: Signal solde vide");
    }
  });

  it("la garde horaire est la premiere etape executable de coder et de relire-pr", () => {
    for (const n of ["coder", "relire-pr"]) {
      const noms = [...bloc(n).matchAll(/^ {6}- (?:name|uses): (.*)$/gm)].map((m) => m[1]);
      expect(noms.slice(0, 2), n).toEqual(["Module de confiance (heures pleines)", "Garde horaire"]);
    }
  });

  it("choisir : les cles ne sont que dans Soldes (cle), qui ne fait que des curl", () => {
    const b = bloc("choisir");
    const etapes = b.split(/^ {6}- /m);
    const avecCle = etapes.filter((e) => /secrets\./.test(e));
    expect(avecCle.length).toBe(1);
    expect(avecCle[0].startsWith("name: Soldes (cle)")).toBe(true);
    const run = corpsRun(avecCle[0].split("\n")).join("\n");
    expect(/\bnode\b|\bclaude\b|\bnpm\b|\bpnpm\b|\bgit\b|\beval\b/.test(run)).toBe(false);
    expect((run.match(/\bcurl\b/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(run).not.toMatch(/echo[^\n]*(ds|di)-reponse/);
    expect(run).toContain("-H @");
  });

  it("stripe_balance DeepInfra : negatif = ok (centimes), 0 ou positif = inconnu, signe a confirmer", () => {
    expect(TEXTE).toContain("STRIPE_DIVISEUR=100");
    expect(TEXTE).not.toContain("STRIPE_SIGNE");
    expect(TEXTE).toContain("signe a confirmer par un releve reel");
    expect(TEXTE).toContain('if ($n != null and $n < 0) then {etat:"ok",usd:(-$n / $div)} else {etat:"inconnu",usd:null} end');
  });

  it("Soldes (cle) : 402 = vide, tout autre code (403, 429, panne) = inconnu, pour les deux fournisseurs", () => {
    const run = corpsRun(bloc("choisir").split(/^ {6}- /m).find((e) => e.startsWith("name: Soldes (cle)"))!.split("\n")).join("\n");
    expect((run.match(/^\s*402\) D[SI]='\{"etat":"vide","usd":0\}' ;;$/gm) ?? []).length).toBe(2);
    expect((run.match(/^\s*\*\) D[SI]='\{"etat":"inconnu","usd":null\}' ;;$/gm) ?? []).length).toBe(2);
    expect(/\*\) D[SI]='\{"etat":"vide"/.test(run)).toBe(false);
  });

  it("secrets.DEEPINFRA_BILLING_KEY n'apparait qu'une seule fois (etape Soldes)", () => {
    const code = LIGNES.filter((l) => !/^\s*#/.test(l)).join("\n");
    expect((code.match(/secrets\.DEEPINFRA_BILLING_KEY/g) ?? []).length).toBe(1);
  });

  it("ANTHROPIC_AUTH_TOKEN et CLE ne dependent que de needs.choisir.outputs.fournisseur", () => {
    const l = LIGNES.filter((x) => /^\s*(ANTHROPIC_AUTH_TOKEN|CLE):\s*\$\{\{/.test(x));
    expect(l.length).toBeGreaterThanOrEqual(4);
    for (const x of l) {
      const refs = [...x.matchAll(/\b(needs|inputs|github|env|steps|vars)\.[A-Za-z0-9_.-]+/g)].map((m) => m[0]);
      expect(refs.every((r) => r === "needs.choisir.outputs.fournisseur"), x).toBe(true);
    }
  });

  it("garde horaire : teste FOURNISSEUR === \"deepseek\" et appelle deepseekAutorise", () => {
    for (const n of ["coder", "relire-pr"]) {
      const b = bloc(n);
      expect(b, n).toContain('process.env.FOURNISSEUR === "deepseek"');
      expect(b, n).toContain("M.deepseekAutorise(new Date(), duree)");
    }
  });

  it("mode PR : le fournisseur passe a deepseek avant d'appeler le module", () => {
    const b = bloc("choisir");
    const i = b.indexOf('const fournisseur = pr !== "" ? "deepseek" : fournisseurSaisi;');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(b.indexOf("M.choisir("));
  });

  it("description : plus de cout calcule ; heures creuses DeepSeek, heures pleines DeepInfra", () => {
    expect(/cout calcule/.test(TEXTE)).toBe(false);
    expect(TEXTE).toContain("en heures creuses DeepSeek direct, en heures pleines DeepInfra Flash (secours : l'autre compte si solde vide)");
  });

  it("sur() accepte 74 caracteres", () => {
    expect((TEXTE.match(/\{1,74\}\$\/\.test\(x\)/g) ?? []).length).toBe(2);
    expect(/\{1,40\}\$\/\.test\(x\)/.test(TEXTE)).toBe(false);
  });

  it("INTERDIT protege les tests de la file", () => {
    expect(TEXTE).toContain("tests/outils/heures-tiers");
    expect(TEXTE).toContain("tests/outils/essai-modele-tiers-workflow");
  });

  it("les jetons sont envoyes en artefact d'un jour", () => {
    expect(TEXTE).toContain("name: jetons-${{ inputs.nom }}");
    expect(bloc("coder")).toMatch(/jetons-\$\{\{ inputs\.nom \}\}[\s\S]*?retention-days: 1/);
  });

  it("le bilan du choix est un artefact d'un jour", () => {
    expect(bloc("choisir")).toMatch(/name: choix-\$\{\{ inputs\.nom \}\}[\s\S]*?retention-days: 1/);
  });
});
