/** D-16c, étapes 1 à 3 : les phrases du chat. Pur, aucun appel. */
import { describe, expect, it } from "vitest";
import { ordreScene } from "@/moteurs/montage-facecam/monteur/ordres-scene";

const DIRE = { dire: "Pas encore possible : je peux l'enlever, ou en inventer une autre." };

describe("D-16c · les phrases", () => {
  it.each(["Invente-moi une scène", "invente une scène.", "Une autre scène", "Propose une scène inventée", "Propose-moi une scène !", "Invente-moi une autre scène, s'il te plaît"])("proposer : %s", (p) => {
    expect(ordreScene(p)).toEqual({ type: "proposer" });
  });

  it.each(["Enlève la scène", "retire la scène inventée", "Supprime cette scène", "Enlevez la scène inventée, s'il vous plaît"])("retirer : %s", (p) => {
    expect(ordreScene(p)).toEqual({ type: "retirer" });
  });

  it.each(["Change les couleurs de la scène", "mets-la à gauche", "Mets la scène en haut", "Agrandis la scène inventée"])("pas encore possible : %s", (p) => {
    expect(ordreScene(p)).toEqual(DIRE);
  });

  it.each([
    "coupe la scène du début",
    "enlève la scène où je tousse",
    "retire la scène à 0:20",
    "écris « invente-moi une scène »",
    "ajoute le mot \"scène\"",
    "« enlève la scène »",
    "invente-moi une scène et enlève les sous-titres",
    "enlève l'animation",
    "cette scène est belle",
    "",
  ])("laissé à Claude : %s", (p) => {
    expect(ordreScene(p)).toBeNull();
  });
});
