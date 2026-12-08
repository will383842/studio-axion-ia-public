import { describe, expect, it } from "vitest";
import { DIMENSIONS_PORTRAIT, libelleRolePortrait, proprietesPortrait, ratioPourReseau } from "../../studio-rendu/compositions/commune/portrait-collaborateur/plan";
import { PORTRAIT_EXEMPLE } from "../../studio-rendu/compositions/commune/portrait-collaborateur/exemple";

describe("G3 · plan du portrait de collaborateur (données fictives)", () => {
  it("deux formats : 1080×1080 (1:1) et 1080×1350 (4:5)", () => {
    expect(DIMENSIONS_PORTRAIT["1:1"]).toEqual({ largeur: 1080, hauteur: 1080 });
    expect(DIMENSIONS_PORTRAIT["4:5"]).toEqual({ largeur: 1080, hauteur: 1350 });
  });
  it("le texte dit « collaboratrice|collaborateur du réseau Axion-IA.com »", () => {
    expect(libelleRolePortrait("f")).toBe("collaboratrice du réseau Axion-IA.com");
    expect(libelleRolePortrait("m")).toBe("collaborateur du réseau Axion-IA.com");
    expect(libelleRolePortrait("n")).toBe("collaborateur du réseau Axion-IA.com");
  });
  it("Instagram prend le 4:5, LinkedIn et Facebook le 1:1", () => {
    expect(ratioPourReseau("instagram")).toBe("4:5");
    expect(ratioPourReseau("linkedin")).toBe("1:1");
    expect(ratioPourReseau("facebook")).toBe("1:1");
  });
  it("propriétés : prénom, rôle, lieu, ratio ; refus d'un prénom vide", () => {
    const p = proprietesPortrait({ prenom: "Prénom-test", genre: "f", lieu: "en Isère", photo: "https://exemple.test/p.jpg", ratio: "4:5" });
    expect(p.prenom).toBe("Prénom-test");
    expect(p.role).toBe("collaboratrice du réseau Axion-IA.com");
    expect(p.ratio).toBe("4:5");
    expect(() => proprietesPortrait({ prenom: "  ", genre: "f", lieu: "x", photo: "", ratio: "1:1" })).toThrow(/prénom/i);
  });
  it("l'exemple est fictif", () => {
    expect(PORTRAIT_EXEMPLE.prenom).toMatch(/test/i);
  });
});
