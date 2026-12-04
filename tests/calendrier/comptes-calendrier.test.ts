/** D1 : repère de compte (famille, initiales, nom court). Fonctions pures, noms fictifs. */
import { describe, expect, it } from "vitest";
import { familleDe, repereDe } from "../../src/components/calendrier/comptes-calendrier";

const canaux = [
  { id: "o:li:page", nom: "Axion IA", service: "linkedin", genre: "page" },
  { id: "o:li:profil", nom: "Prénom Test", service: "linkedin", genre: "profile" },
  { id: "o:fb:1", nom: "Axion IA", service: "facebook", genre: "page" },
  { id: "o:fb:2", nom: "Prénom Test", service: "facebook", genre: "page" },
  { id: "o:ig:1", nom: "Axion IA", service: "instagram" },
];

describe("repereDe", () => {
  it("Axion IA, page LinkedIn et page Facebook : marque", () => {
    expect(repereDe("o:li:page", canaux, "linkedin")?.famille).toBe("marque");
    expect(repereDe("o:fb:1", canaux, "facebook")?.famille).toBe("marque");
  });
  it("profil LinkedIn : personne", () => {
    expect(repereDe("o:li:profil", canaux, "linkedin")?.famille).toBe("personne");
  });
  it("page Facebook sans « axion » : personne", () => {
    expect(repereDe("o:fb:2", canaux, "facebook")?.famille).toBe("personne");
  });
  it("compte-studio ou absent : a-choisir", () => {
    expect(repereDe("compte-studio", canaux, "linkedin")?.famille).toBe("a-choisir");
    expect(repereDe(undefined, canaux, "facebook")?.famille).toBe("a-choisir");
  });
  it("Instagram : pas de repère", () => {
    expect(repereDe("o:ig:1", canaux, "instagram")).toBeUndefined();
  });
  it("initiales et nom court", () => {
    const r = repereDe("o:li:page", canaux, "linkedin");
    expect(r?.initiales).toBe("AI");
    expect(r?.nomCourt).toBe("Axion IA · Page");
    expect(repereDe("o:li:profil", canaux, "linkedin")?.nomCourt).toBe("Prénom Test · Profil");
  });
  it("familleDe est le raccourci", () => {
    expect(familleDe("o:fb:2", "facebook", canaux)).toBe("personne");
    expect(familleDe("o:ig:1", "instagram", canaux)).toBeUndefined();
  });
});
