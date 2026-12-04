/** T10 PR1 · mot de commentaire par publication : admissibilité par réseau et contrôle de la légende (fonctions pures). */
import { describe, expect, it } from "vitest";
import { controlerLegendeMot, motAdmissible } from "@/domaine/guide-reseau/mot-publication";
import type { ElementCatalogue, LiaisonMot } from "@/domaine/guide-reseau/cibles-contrat";
import type { IdReseau } from "@/domaine/types";

const pub = (reseau: IdReseau, extra: Record<string, unknown> = {}) => ({ reseau, motCommentaire: "GUIDE", ...extra });

describe("motAdmissible", () => {
  it("admis sur Facebook et Instagram", () => {
    expect(motAdmissible({ reseau: "facebook" })).toBe(true);
    expect(motAdmissible({ reseau: "instagram" })).toBe(true);
  });
  it.each(["pinterest", "tiktok", "youtube", "youtube-shorts", "linkedin"] as IdReseau[])("refusé sur %s", (r) => {
    expect(motAdmissible({ reseau: r })).toBe(false);
  });
  it("refusé sur une Story, même Facebook ou Instagram", () => {
    expect(motAdmissible({ reseau: "instagram", story: true })).toBe(false);
    expect(motAdmissible({ reseau: "facebook", story: true })).toBe(false);
    expect(motAdmissible({ reseau: "facebook", story: false })).toBe(true);
  });
});

describe("controlerLegendeMot", () => {
  it("accepte une légende avec le mot et sans « comment… »", () => {
    expect(controlerLegendeMot(pub("instagram"), "Écris GUIDE pour le recevoir", "Merci !")).toEqual({ ok: true, raisons: [] });
  });
  it("refuse le mot absent de la légende", () => {
    const r = controlerLegendeMot(pub("facebook"), "Un super post", "");
    expect(r.ok).toBe(false);
    expect(r.raisons.join(" ")).toContain("n'apparaît pas");
  });
  it("refuse un mot absent ou invalide", () => {
    expect(controlerLegendeMot({ reseau: "facebook" }, "GUIDE", "").ok).toBe(false);
    expect(controlerLegendeMot(pub("facebook", { motCommentaire: "x" }), "x", "").ok).toBe(false);
  });
  it("ne prend pas le mot au milieu d'un autre mot", () => {
    expect(controlerLegendeMot(pub("facebook"), "Les GUIDES arrivent", "").ok).toBe(false);
  });
  it.each(["commente", "Commentez", "COMMENTER", "en commentaire", "Un commentaire ci-dessous"])("refuse « %s » dans la légende", (t) => {
    expect(controlerLegendeMot(pub("instagram"), `GUIDE ${t}`, "").ok).toBe(false);
  });
  it("refuse « comment… » dans le 1er commentaire", () => {
    const r = controlerLegendeMot(pub("instagram"), "Écris GUIDE", "Commentez ci-dessous");
    expect(r.ok).toBe(false);
    expect(r.raisons.join(" ")).toContain("1er commentaire");
  });
  it("accents et casse : « guidé » ≠ mot, « Guide » = GUIDE ; mot accentué normalisé", () => {
    expect(controlerLegendeMot(pub("facebook", { motCommentaire: "guide" }), "Écris Guide !", "").ok).toBe(true);
    expect(controlerLegendeMot(pub("facebook", { motCommentaire: "Été" }), "Écris ÉTÉ !", "").ok).toBe(true);
    expect(controlerLegendeMot(pub("facebook", { motCommentaire: "ete" }), "Écris été", "").ok).toBe(true);
  });
  it("refuse tout réseau non admissible et toute Story", () => {
    for (const r of ["pinterest", "tiktok", "youtube", "linkedin"] as IdReseau[]) {
      expect(controlerLegendeMot(pub(r), "GUIDE", "").ok).toBe(false);
    }
    expect(controlerLegendeMot(pub("instagram", { story: true }), "GUIDE", "").ok).toBe(false);
  });
  it("cumule les raisons", () => {
    const j = controlerLegendeMot(pub("pinterest"), "commentez", "commente").raisons.join(" ");
    expect(j).toContain("Facebook ou Instagram");
    expect(j).toContain("n'apparaît pas");
    expect(j).toContain("La légende ne doit pas");
    expect(j).toContain("1er commentaire");
  });

  describe("cohérence mot / guide (cibleDuMot)", () => {
    const cat = (code: string, actif = true): ElementCatalogue => ({ code, type: "guide", titre: "G", actif, test: false });
    const lia = (codeCible: string): LiaisonMot => ({ mot: "GUIDE", reseau: "tous", codeCible, actif: true });
    const p = pub("instagram", { guideId: "gde-aaaaaa" });
    it("ok si la liaison pointe le guide attendu", () => {
      expect(controlerLegendeMot(p, "Écris GUIDE", "", { liaisons: [lia("gde-aaaaaa")], catalogue: [cat("gde-aaaaaa")] }).ok).toBe(true);
    });
    it("refuse sans liaison", () => {
      expect(controlerLegendeMot(p, "Écris GUIDE", "", { liaisons: [], catalogue: [] }).ok).toBe(false);
    });
    it("refuse une cible divergente", () => {
      const r = controlerLegendeMot(p, "Écris GUIDE", "", { liaisons: [lia("gde-bbbbbb")], catalogue: [cat("gde-bbbbbb")] });
      expect(r.raisons.join(" ")).toContain("autre guide");
    });
    it("liaison présente mais cible absente du catalogue : message « introuvable ou inactif »", () => {
      const r = controlerLegendeMot(p, "Écris GUIDE", "", { liaisons: [lia("gde-aaaaaa")], catalogue: [] });
      expect(r.ok).toBe(false);
      expect(r.raisons.join(" ")).toContain("introuvable ou inactif");
      expect(r.raisons.join(" ")).not.toContain("Aucun guide n'est lié");
    });
    it("refuse une cible inactive", () => {
      expect(controlerLegendeMot(p, "Écris GUIDE", "", { liaisons: [lia("gde-aaaaaa")], catalogue: [cat("gde-aaaaaa", false)] }).ok).toBe(false);
    });
  });
});
