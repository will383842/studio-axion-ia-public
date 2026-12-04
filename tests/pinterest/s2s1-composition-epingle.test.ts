/**
 * Image d'épingle d'article (S2s-1) : titre en gros (14 mots au plus, 100 signes au plus), mot-clé en noir souligné
 * d'orange, pied en petit ; image fixe 1000 × 1500 (2:3), rendue par `image-fixe` vers `TableauEpingleArticle` ; le
 * plan (`plan.ts`) calcule tout : déterministe. Aucune propriété ne vient d'Internet.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { raisonsImageEpingle } from "../../src/domaine/epingles/image";
import { EPINGLE_ARTICLE_EXEMPLE } from "../../studio-rendu/compositions/commune/epingle-article/exemple";
import { cleLigneEpingleArticle, controlerEpingleArticle, DIMENSIONS_EPINGLE_ARTICLE, planifierEpingleArticle, VERSION_EPINGLE_ARTICLE, zoneEpingleArticle, type ProprietesEpingleArticle } from "../../studio-rendu/compositions/commune/epingle-article/plan";

const base: ProprietesEpingleArticle = EPINGLE_ARTICLE_EXEMPLE;
const DOSSIER = join(process.cwd(), "studio-rendu/compositions/commune/epingle-article");
const sansCommentaires = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("image d'épingle d'article : gabarit", () => {
  it("dimensions 1000 × 1500, conformes à une épingle (2:3, ≥ 1000 px)", () => {
    expect(DIMENSIONS_EPINGLE_ARTICLE).toEqual({ largeur: 1000, hauteur: 1500 });
    expect(base.version).toBe(VERSION_EPINGLE_ARTICLE);
    expect(raisonsImageEpingle({ mime: "image/png", largeur: 1000, hauteur: 1500 }, 1)).toEqual([]);
  });

  it("l'exemple est valide ; refus : 15 mots, 101 signes, titre d'espaces, pied vide ou trop long, version inconnue", () => {
    expect(controlerEpingleArticle(base)).toEqual([]);
    // 14 mots acceptés, 15 refusés.
    const mots14 = Array.from({ length: 14 }, (_, i) => `m${i}`).join(" ");
    expect(controlerEpingleArticle({ ...base, titre: mots14, motCle: "m0" })).toEqual([]);
    const mots15 = Array.from({ length: 15 }, (_, i) => `m${i}`).join(" ");
    expect(controlerEpingleArticle({ ...base, titre: mots15, motCle: "m0" }).join()).toMatch(/15 mots \(14 au plus\)/);
    // 100 signes acceptés, 101 refusés (mots courts : aucun ne déborde à lui seul).
    const titre100 = Array.from({ length: 14 }, (_, i) => "a".repeat(i === 13 ? 9 : 6)).join(" ");
    expect(titre100).toHaveLength(100);
    expect(controlerEpingleArticle({ ...base, titre: titre100, motCle: "aaaaaa" })).toEqual([]);
    expect(controlerEpingleArticle({ ...base, titre: `${titre100}a`, motCle: "aaaaaa" }).join()).toMatch(/101 signes \(100 au plus\)/);
    // Titre fait d'espaces : vide.
    expect(controlerEpingleArticle({ ...base, titre: "   " }).join()).toMatch(/vide/);
    // Pied vide / trop long en signes.
    expect(controlerEpingleArticle({ ...base, pied: " " }).join()).toMatch(/vide/);
    expect(controlerEpingleArticle({ ...base, pied: "il fait un titre et il tient ici, voila." })).toEqual([]);
    expect(controlerEpingleArticle({ ...base, pied: "x".repeat(41) }).join()).toMatch(/41 signes \(40 au plus\)/);
    // Version inconnue.
    expect(controlerEpingleArticle({ ...base, version: "epingle-article/0" as never }).join()).toMatch(/version .* inconnue/);
  });

  it("mot-clé : casse et accents ignorés, mot étranger refusé", () => {
    expect(controlerEpingleArticle({ ...base, motCle: "HEURE" })).toEqual([]);
    expect(controlerEpingleArticle({ ...base, titre: "Qualité remarquable", motCle: "qualite" })).toEqual([]);
    expect(controlerEpingleArticle({ ...base, titre: "Qualité remarquable", motCle: "QUALITÉ" })).toEqual([]);
    expect(controlerEpingleArticle({ ...base, motCle: "autre" }).join()).toMatch(/pas un mot du titre/);
  });

  it("pied : 40 « W » trop large refusé, un pied normal de 40 signes accepté", () => {
    const messages = controlerEpingleArticle({ ...base, pied: "W".repeat(40) });
    expect(messages.join(" ")).toContain("le pied est trop large pour l'épingle : raccourcissez-le");
    expect(controlerEpingleArticle({ ...base, pied: "il fait un titre et il tient ici, voila." })).toEqual([]);
  });

  it("titre : un mot plus large que la zone est refusé en le citant, jamais posé", () => {
    const mot = "a".repeat(60);
    const p = { ...base, titre: `Gagner ${mot} heure`, motCle: "heure" };
    expect(controlerEpingleArticle(p).join(" ")).toContain(`le mot « ${mot} » est trop long pour l'épingle`);
    expect(() => planifierEpingleArticle(p)).toThrow(/le mot «/);
  });

  it("clés de ligne : deux lignes identiques ne produisent pas la même clé", () => {
    const a = cleLigneEpingleArticle(0, "même texte");
    const b = cleLigneEpingleArticle(1, "même texte");
    expect(a).not.toBe(b);
    expect(a).toBe("0-même texte");
    expect(b).toBe("1-même texte");
    const tsx = readFileSync(join(DOSSIER, "EpingleArticle.tsx"), "utf8");
    expect(tsx).toContain("cleLigneEpingleArticle(i, l.texte)");
    expect(tsx).not.toContain("key={l.texte}");
  });

  it("plan de l'exemple : tout tient dans la zone, le mot-clé est souligné sous son mot", () => {
    const plan = planifierEpingleArticle(base);
    const z = zoneEpingleArticle();
    expect(plan.lignes.map((l) => l.texte).join(" ")).toBe(base.titre);
    for (const l of plan.lignes) {
      expect(l.px.x).toBeGreaterThanOrEqual(z.x);
      expect(l.px.x + l.px.largeur).toBeLessThanOrEqual(z.x + z.largeur + 1);
      expect(l.px.y).toBeGreaterThanOrEqual(z.y);
      expect(l.px.y + l.px.hauteur).toBeLessThanOrEqual(plan.pied.px.y);
    }
    // Le pied est petit, collé en bas de la zone.
    expect(plan.pied.px.x).toBeGreaterThanOrEqual(z.x);
    expect(plan.pied.px.y + plan.pied.px.hauteur).toBeLessThanOrEqual(z.y + z.hauteur);
    expect(plan.pied.taille).toBeLessThan(plan.taille / 1.5);
    // Un seul mot-clé souligné, sous son mot, dans la largeur du mot.
    const cles = plan.lignes.flatMap((l) => l.mots.filter((m) => m.cle));
    expect(cles.map((m) => m.texte)).toEqual(["heure"]);
    expect(plan.traits).toHaveLength(1);
    expect(plan.traits[0].x).toBe(cles[0].x);
    expect(plan.traits[0].largeur).toBe(Math.round(cles[0].largeur));
  });

  it("déterministe, et un titre long tient dans la zone sans passer sous le plancher", () => {
    expect(JSON.stringify(planifierEpingleArticle(base))).toBe(JSON.stringify(planifierEpingleArticle(structuredClone(base))));
    const court = planifierEpingleArticle({ ...base, titre: "Gagner une heure", motCle: "heure" });
    const long = planifierEpingleArticle({ ...base, titre: Array.from({ length: 14 }, () => "dolor").join(" "), motCle: "dolor" });
    expect(long.taille).toBeLessThanOrEqual(court.taille);
    expect(long.taille).toBeGreaterThanOrEqual(Math.round(0.04 * 1500));
    const z = zoneEpingleArticle();
    for (const l of long.lignes) {
      expect(l.px.x).toBeGreaterThanOrEqual(z.x);
      expect(l.px.x + l.px.largeur).toBeLessThanOrEqual(z.x + z.largeur + 1);
      expect(l.px.y).toBeGreaterThanOrEqual(z.y);
      expect(l.px.y + l.px.hauteur).toBeLessThanOrEqual(long.pied.px.y);
    }
  });

  it("garde-fous : aucune couleur ni police en dur, ni alias « @/ », ni adresse réseau", () => {
    for (const f of readdirSync(DOSSIER).filter((x) => /\.tsx?$/.test(x))) {
      const code = sansCommentaires(readFileSync(join(DOSSIER, f), "utf8"));
      expect(code, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|fontFamily:\s*(?:["']|`(?!"\$\{))|from "@\//);
      expect(code, f).not.toMatch(/https?:\/\//);
    }
  });

  it("Compositions.tsx inscrit la composition ; aucune ligne retirée ; miniature-serie intact", () => {
    const compositions = readFileSync(join(process.cwd(), "studio-rendu/compositions/tableau/Compositions.tsx"), "utf8");
    expect(compositions).toContain("TableauEpingleArticle");
    expect(compositions).toContain("DIMENSIONS_EPINGLE_ARTICLE.largeur");
    const diff = execFileSync("git", ["diff", "-U0", "origin/master", "--", "studio-rendu/compositions/tableau/Compositions.tsx", "studio-rendu/compositions/Racine.tsx"], { encoding: "utf8" });
    expect(diff.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"))).toEqual([]);
    const miniatures = execFileSync("git", ["diff", "--name-only", "origin/master", "--", "studio-rendu/compositions/commune/miniature-serie"], { encoding: "utf8" });
    expect(miniatures.trim()).toBe("");
  });
});
