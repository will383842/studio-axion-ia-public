import { describe, expect, it } from "vitest";
import { pastillesCommentaire } from "@/domaine/calendrier/pastilles";

describe("pastillesCommentaire", () => {
  it("oui / non selon la présence du texte", () => {
    expect(pastillesCommentaire({ reseau: "facebook", texteCommentaire: true }).commentaire).toEqual({ etat: "oui", etiquette: "1er commentaire : oui" });
    expect(pastillesCommentaire({ reseau: "linkedin", texteCommentaire: false }).commentaire).toEqual({ etat: "non", etiquette: "1er commentaire : non" });
    expect(pastillesCommentaire({ reseau: "linkedin" }).commentaire).toEqual({ etat: "non-evalue", etiquette: "1er commentaire : à vérifier" });
  });
  it("sans objet pour TikTok, Pinterest, YouTube et stories", () => {
    for (const reseau of ["tiktok", "pinterest", "youtube"]) {
      expect(pastillesCommentaire({ reseau, texteCommentaire: true, mot: "GUIDE" }).commentaire.etat).toBe("sans-objet");
    }
    const s = pastillesCommentaire({ reseau: "instagram", story: true, texteCommentaire: true, mot: "GUIDE" });
    expect(s.commentaire.etat).toBe("sans-objet");
    expect(s.mot).toBeUndefined();
  });
  it("mot à commenter seulement Facebook et Instagram", () => {
    expect(pastillesCommentaire({ reseau: "instagram", mot: " GUIDE " }).mot).toMatchObject({ mot: "GUIDE", etiquette: "mot à commenter : GUIDE → guide non vérifié" });
    expect(pastillesCommentaire({ reseau: "facebook", mot: "" }).mot).toBeUndefined();
    expect(pastillesCommentaire({ reseau: "linkedin", mot: "GUIDE" }).mot).toBeUndefined();
  });
  it("n'écrit jamais « commentez »", () => {
    expect(JSON.stringify(pastillesCommentaire({ reseau: "instagram", texteCommentaire: true, mot: "GUIDE" }))).not.toMatch(/commentez/i);
  });
  describe("verdict du mot", () => {
    const base = { reseau: "instagram", mot: "GUIDE" } as const;
    it("prêt seulement si guide trouvé + système allumé + validations ok", () => {
      const m = pastillesCommentaire({ ...base, guide: "trouve", systeme: "allume", validations: "ok" }).mot;
      expect(m).toMatchObject({ etat: "pret", etiquette: "mot GUIDE → guide trouvé · prêt", alerte: false });
    });
    it("guide manquant ou non vérifié", () => {
      expect(pastillesCommentaire({ ...base, guide: "manquant", systeme: "allume", validations: "ok" }).mot).toMatchObject({ etat: "manquant", etiquette: "mot GUIDE → guide MANQUANT", alerte: true });
      expect(pastillesCommentaire({ ...base, guide: "inconnu", systeme: "allume", validations: "ok" }).mot?.etiquette).toBe("mot GUIDE → guide non vérifié");
    });
    it("système éteint et validations en attente", () => {
      expect(pastillesCommentaire({ ...base, guide: "trouve", systeme: "eteint", validations: "ok" }).mot?.etiquette).toContain("système éteint");
      expect(pastillesCommentaire({ ...base, guide: "trouve", systeme: "allume", validations: "en-attente" }).mot?.etiquette).toContain("validations en attente");
    });
    it("jamais prêt sans preuve", () => {
      for (const e of [{ guide: "trouve" }, { guide: "trouve", systeme: "allume" }, { guide: "trouve", validations: "ok" }] as const) {
        expect(pastillesCommentaire({ ...base, ...e }).mot?.etat).not.toBe("pret");
      }
    });
    it("sans information de guide : étiquette neutre, et rien hors Facebook/Instagram", () => {
      expect(pastillesCommentaire(base).mot).toMatchObject({ etat: "non-evalue", alerte: false });
      expect(pastillesCommentaire({ reseau: "tiktok", mot: "GUIDE", guide: "manquant" }).mot).toBeUndefined();
    });
  });
});
