import { describe, expect, it } from "vitest";
import { obtenirReseau } from "@/reseaux";
import { nomDuReseau } from "@/reseaux/hors-video";

describe("nom d'un réseau hors vidéo (Pinterest)", () => {
  it("obtenirReseau ne connaît pas pinterest, nomDuReseau ne lève pas", () => {
    expect(() => obtenirReseau("pinterest")).toThrow();
    expect(nomDuReseau("pinterest")).toMatch(/pinterest/i);
  });
  it("un identifiant inconnu renvoie l'identifiant sans lever", () => {
    expect(nomDuReseau("inconnu-xyz")).toBe("inconnu-xyz");
  });
});
