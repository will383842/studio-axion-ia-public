/** Fiche X-25a : règles pures et lecture des réponses des banques d'images (réponses inventées, aucun réseau). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { imageUtilisable, motsDeRecherche, type ImageInternet } from "@/domaine/images-internet";
import { licenceAcceptee, lireImagesPexels, lireImagesPixabay } from "@/fournisseurs/illustration/images-libres";

const pexels = (id: number, largeur: number, hauteur: number) => ({
  id,
  width: largeur,
  height: hauteur,
  url: `https://www.pexels.com/photo/${id}/`,
  photographer: "Auteur inventé",
  src: { large2x: `https://images.pexels.com/photos/${id}.jpeg` },
});
const pixabay = (id: number, largeur: number, hauteur: number) => ({
  id,
  imageWidth: largeur,
  imageHeight: hauteur,
  pageURL: `https://pixabay.com/photos/${id}/`,
  user: "inventé",
  largeImageURL: `https://pixabay.com/get/${id}.jpg`,
});

describe("licence", () => {
  it("sans licence connue ou à crédit obligatoire : refusée", () => {
    expect(licenceAcceptee(undefined)).toBe(false);
    expect(licenceAcceptee({ type: "libre", usageCommercial: false, reseaux: [], source: "Pexels" })).toBe(false);
    expect(licenceAcceptee({ type: "libre", usageCommercial: true, reseaux: [], source: "Pexels", creditObligatoire: "Photo : x" })).toBe(false);
    expect(licenceAcceptee({ type: "libre", usageCommercial: true, reseaux: [], source: "Pexels" })).toBe(true);
  });
});

describe("lecture des banques", () => {
  it("garde les horizontales et les carrées de 1 280 px au moins", () => {
    const a = lireImagesPexels({ photos: [pexels(1, 4000, 3000), pexels(2, 1279, 800), pexels(3, 2000, 3000), pexels(4, 1300, 1300), null] });
    expect(a.map((c) => c.idExterne)).toEqual(["1", "4"]);
    expect(a[0]).toMatchObject({ source: "pexels", page: "https://www.pexels.com/photo/1/", auteur: "Auteur inventé" });
    expect(lireImagesPixabay({ hits: [pixabay(5, 1920, 1080), pixabay(6, 1080, 1920)] }).map((c) => c.idExterne)).toEqual(["5"]);
    expect(lireImagesPexels("rien")).toEqual([]);
    expect(lireImagesPixabay(null)).toEqual([]);
  });

  it("le module n'importe ni fabrication d'image ni recherche de vidéos", () => {
    const source = readFileSync("src/fournisseurs/illustration/images-libres.ts", "utf8") + readFileSync("src/services/images-internet.ts", "utf8");
    expect(source).not.toMatch(/from "[^"]*\/(fal|reel)"/);
  });
});

describe("motsDeRecherche", () => {
  it("un à cinq mots, 60 signes", () => {
    expect(motsDeRecherche("  bureau   lumineux ")).toBe("bureau lumineux");
    expect(motsDeRecherche("salle d'attente vide en 2027")).toBe("salle d'attente vide en 2027");
    for (const non of ["", "un deux trois quatre cinq six", "a".repeat(61), "appel 0612345678", "appel 06 12 34 56 78", "écrire à x@exemple.invalid", "voir www.exemple.invalid", "exemple.fr", "https://x"]) {
      expect(motsDeRecherche(non), non).toBeNull();
    }
  });
});

describe("imageUtilisable", () => {
  const bonne: ImageInternet = {
    id: "pexels-1",
    etat: "acceptee",
    cle: "facecam/v/internet/pexels-1.jpg",
    largeur: 1920,
    hauteur: 1080,
    preuve: { source: "pexels", page: "https://www.pexels.com/photo/1/", licence: "libre", adresseLicence: "https://www.pexels.com/license/", conditionsLuesLe: "2027-01-01", empreinte: "ab", recueLe: "2027-01-01T00:00:00.000Z" },
    reponse: { oui: true, le: "2027-01-01T00:00:00.000Z" },
  };

  it("faux sans réponse, après « non », sans preuve complète ou sans empreinte", () => {
    expect(imageUtilisable(bonne)).toBe(true);
    const mauvaises: ImageInternet[] = [
      { ...bonne, reponse: undefined },
      { ...bonne, reponse: { oui: false, le: "x" } },
      { ...bonne, etat: "en-attente" },
      { ...bonne, cle: undefined },
      ...(["page", "licence", "adresseLicence", "conditionsLuesLe", "empreinte", "recueLe"] as const).map((champ) => ({ ...bonne, preuve: { ...bonne.preuve, [champ]: "" } })),
    ];
    for (const i of mauvaises) expect(imageUtilisable(i)).toBe(false);
  });
});
