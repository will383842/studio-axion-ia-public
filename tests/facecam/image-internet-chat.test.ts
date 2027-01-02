/** Fiche X-25b : les phrases du chat et la carte posée dans la vidéo. PUR. */
import { describe, expect, it } from "vitest";
import { carteDeLImage, ordreImage } from "@/moteurs/montage-facecam/monteur/image-internet";

const QUESTION = { type: "dire", phrase: "Une image de quoi ? Un à cinq mots." };

describe("X-25b · les phrases", () => {
  it.each(["propose-moi une image ici", "Propose moi une image.", "cherche une photo", "cherche une image de"])(
    "« %s » : aucune recherche, une question",
    (p) => expect(ordreImage(p, { instantSec: 12 })).toEqual(QUESTION),
  );

  it.each([
    ["propose-moi une image de bureau", "bureau"],
    ["Cherche une image de bureau lumineux.", "bureau lumineux"],
    ["cherche une image d’équipe au travail ici", "équipe au travail"],
    ["propose-moi une image ici de bureau", "bureau"],
  ])("« %s » : seuls les mots demandés", (p, mots) => {
    expect(ordreImage(p, {})).toEqual({ type: "proposer", mots });
  });

  it("l'instant du lecteur suit la demande", () => {
    expect(ordreImage("propose-moi une image de bureau ici", { instantSec: 12 })).toEqual({ type: "proposer", mots: "bureau", instantSec: 12 });
  });

  it("« une autre »", () => {
    for (const p of ["une autre", "Une autre image.", "propose-moi une autre image"]) expect(ordreImage(p, {}), p).toEqual({ type: "autre" });
  });

  it("des mots refusés : rien ne part", () => {
    for (const p of ["cherche une image de un deux trois quatre cinq six", "cherche une image de x@exemple.invalid"])
      expect(ordreImage(p, {})?.type, p).toBe("dire");
  });

  it("la taille ne se règle pas ; « l'image » se retire comme une capture", () => {
    expect(ordreImage("mets l'image plus petite", {})).toEqual({ type: "dire", phrase: "Pas encore possible : elle garde la même taille." });
    expect(ordreImage("image plus grande", {})).toEqual({ type: "dire", phrase: "Pas encore possible : elle garde la même taille." });
    for (const p of ["enlève l'image", "Enlève cette image."]) expect(ordreImage(p, {}), p).toEqual({ type: "dire", phrase: "Pour l'enlever, dites « enlève la capture »." });
  });

  it.each(["enlève-la", "enlève la capture", "zoome ici", "rends l'image plus chaude", "mets une photo par IA", "génère une image de bureau", "une autre phrase"])(
    "« %s » n'est pas pour les images d'internet",
    (p) => expect(ordreImage(p, {})).toBeNull(),
  );
});

describe("X-25b · la carte posée", () => {
  it("une capture en grand, vous en petit à droite, sans adresse", () => {
    const o = carteDeLImage({ id: "internet-pexels-1", largeur: 1880, hauteur: 1253 }, { debutMot: 3, finMot: 9 });
    expect(o).toEqual({
      type: "poser",
      carte: { sorte: "ecran-en-grand", captureId: "internet-pexels-1", largeur: 1880, hauteur: 1253, cote: "droite" },
      debutMot: 3,
      finMot: 9,
      nom: "image d'Internet",
    });
  });
});
