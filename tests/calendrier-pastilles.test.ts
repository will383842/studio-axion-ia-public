import { describe, expect, it } from "vitest";
import { pastillesCommentaire } from "@/domaine/calendrier/pastilles";

describe("pastillesCommentaire", () => {
  it("oui / non selon la présence du texte", () => {
    expect(pastillesCommentaire({ reseau: "facebook", texteCommentaire: true }).commentaire).toEqual({ etat: "oui", etiquette: "1er commentaire : oui" });
    expect(pastillesCommentaire({ reseau: "linkedin" }).commentaire).toEqual({ etat: "non", etiquette: "1er commentaire : non" });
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
    expect(pastillesCommentaire({ reseau: "instagram", mot: " GUIDE " }).mot).toEqual({ mot: "GUIDE", etiquette: "mot à commenter : GUIDE → guide" });
    expect(pastillesCommentaire({ reseau: "facebook", mot: "" }).mot).toBeUndefined();
    expect(pastillesCommentaire({ reseau: "linkedin", mot: "GUIDE" }).mot).toBeUndefined();
  });
  it("n'écrit jamais « commentez »", () => {
    expect(JSON.stringify(pastillesCommentaire({ reseau: "instagram", texteCommentaire: true, mot: "GUIDE" }))).not.toMatch(/commentez/i);
  });
});
