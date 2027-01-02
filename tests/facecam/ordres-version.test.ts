/** D-24c · « relis la vidéo », les logos, le seuil, l'avant / après : compris sans Claude. Aucun réseau. */
import { describe, expect, it, vi } from "vitest";
import { entreesPourLogos, ordreVersion, type OrdreVersion } from "@/moteurs/montage-facecam/monteur/ordres-version";

const table = { notion: { nom: "Notion" } };
vi.mock("@/services/logos-outils", () => ({ tableLogosPermis: async () => table, logosAValider: async () => [] }));
const { avecLogosFacecam } = await import("@/services/fabrication");

describe("D-24c · la phrase entière", () => {
  it.each<[string, OrdreVersion]>([
    ["relis la vidéo", { sorte: "relire" }],
    ["Relis la vidéo.", { sorte: "relire" }],
    ["revérifie la vidéo", { sorte: "relire" }],
    ["aucun logo", { sorte: "logos", geste: "aucun" }],
    ["Enlève tous les logos", { sorte: "logos", geste: "aucun" }],
    ["pas de logos", { sorte: "logos", geste: "aucun" }],
    ["remets les logos", { sorte: "logos", geste: "remettre" }],
    ["enlève le logo de Notion", { sorte: "logo", nom: "Notion", geste: "enlever" }],
    ["Ajoute le logo de Google Drive !", { sorte: "logo", nom: "Google Drive", geste: "ajouter" }],
    ["retire le logo d’Airtable", { sorte: "logo", nom: "Airtable", geste: "enlever" }],
    ["alerte-moi à 20 centimes", { sorte: "seuil", centimes: 20 }],
    ["préviens-moi au-delà de 0,20 €", { sorte: "seuil", centimes: 20 }],
    ["alerte moi à partir de 1 euro", { sorte: "seuil", centimes: 100 }],
    // Les valeurs folles sont lues : c'est l'appelant qui les refuse (phrase de X-03).
    ["alerte-moi à 0 centime", { sorte: "seuil", centimes: 0 }],
    ["alerte-moi à -5 centimes", { sorte: "seuil", centimes: -5 }],
    ["alerte-moi à 20 000 centimes", { sorte: "seuil", centimes: 20000 }],
    ["montre-moi l'avant / après", { sorte: "avant-apres" }],
    ["montre l’avant après", { sorte: "avant-apres" }],
  ])("%s", (phrase, ordre) => expect(ordreVersion(phrase)).toEqual(ordre));

  it.each([
    "relis la vidéo ?", "aucun logo ?", "tu peux relire la vidéo", "relis la vidéo et mets les sous-titres plus gros",
    "aucun logo sauf Notion", "enlève le logo de gauche", "enlève le logo de droite", "enlève le logo d'en bas", "retire le logo d’en haut", "enlève le logo de côté", "enlève le logo du haut", "enlève le logo de haut", "enlève le logo", "enlève le logo de la fin", "ajoute le logo de Notion en grand à droite",
    "alerte-moi à 20", "alerte-moi", "montre-moi un aperçu", "relis le texte", "",
  ])("laissé à Claude : « %s »", (phrase) => expect(ordreVersion(phrase)).toBeNull());
});

describe("D-24c · les entrées des logos", () => {
  const base = { facecam: { passages: [] }, facecamLogos: { table } };
  it("aucun : le choix seul, sans table ; le reste ne bouge pas", async () => {
    const r = entreesPourLogos(base, "aucun");
    expect(r).toEqual({ facecam: { passages: [] }, facecamLogos: { choix: "aucun" } });
    expect((await avecLogosFacecam(r)).facecamLogos).toEqual({ choix: "aucun" });
    expect(base.facecamLogos).toEqual({ table });
  });
  it("remettre : la clé reste (sinon la retouche reprend le choix figé), la table est de nouveau figée", async () => {
    const sans = entreesPourLogos(base, "aucun");
    const r = entreesPourLogos(sans, "remettre");
    expect(r).toHaveProperty("facecamLogos", {});
    // Comme `lancerRetouche` : le choix figé d'abord, les nouvelles entrées par-dessus.
    expect((await avecLogosFacecam({ facecamLogos: sans.facecamLogos, ...r })).facecamLogos).toEqual({ table });
  });
});
