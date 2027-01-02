/** Fiche D-16, la forme : bornes, empreinte, porte du « oui ». Tout est pur, données fabriquées, aucun réseau. */
import { describe, expect, it } from "vitest";
import { empreinteScene, ICONES_SCENE, MODELE_SCENE, SCENE, sceneAcceptee, schemaAccordScene, schemaScene, type SceneInventee } from "@/domaine/scene-inventee";

const scene: SceneInventee = {
  version: 1,
  pieces: [
    { id: "a", sorte: "mots", texte: "plus tard", case: { x: 1, y: 1, l: 4, h: 1 }, quand: 0, depuis: "place" },
    { id: "b", sorte: "icone", icone: "horloge", case: { x: 1, y: 2, l: 1, h: 1 }, quand: 1, depuis: "bas" },
  ],
  gestes: [{ type: "barrer", piece: "a", quand: 1 }],
};
const accord = { le: "2027-01-02T10:00:00.000Z", empreinte: empreinteScene(scene) };
const avec = (plus: Record<string, unknown>) => ({ ...scene, ...plus });
const piece = (plus: Record<string, unknown>) => avec({ pieces: [{ ...scene.pieces[0], ...plus }, scene.pieces[1]] });

describe("D-16 · la forme", () => {
  it("les noms et les bornes", () => {
    expect(MODELE_SCENE).toBe("scene-inventee");
    expect(SCENE).toMatchObject({ colonnes: 6, rangees: 4, pieces: [2, 6], temps: [2, 6], gestes: [1, 3], motsParPiece: 3, signesParPiece: 24, dureeSec: [3, 7], poseMinSec: 1.2 });
    expect(ICONES_SCENE).toHaveLength(16);
    expect(schemaScene.safeParse(scene).success).toBe(true);
  });

  it.each([
    ["clé inconnue", avec({ code: "x" })],
    ["clé inconnue dans une pièce", piece({ style: "x" })],
    ["icône hors liste", avec({ pieces: [scene.pieces[0], { ...scene.pieces[1], icone: "fusee" }] })],
    ["nombre non entier", piece({ case: { x: 0.5, y: 0, l: 1, h: 1 } })],
    ["hors grille", piece({ case: { x: 4, y: 0, l: 3, h: 1 } })],
    ["texte de 25 signes", piece({ texte: "a".repeat(25) })],
    ["quatre mots", piece({ texte: "a b c d" })],
    ["une seule pièce", avec({ pieces: [scene.pieces[0]] })],
    ["aucun geste", avec({ gestes: [] })],
    ["geste sur une pièce inconnue", avec({ gestes: [{ type: "barrer", piece: "z", quand: 1 }] })],
    ["deux pièces de même nom", avec({ pieces: [scene.pieces[0], { ...scene.pieces[1], id: "a" }] })],
    ["deux pièces fortes", avec({ pieces: scene.pieces.map((p) => ({ ...p, fort: true })) })],
    ["septième moment", piece({ quand: 6 })],
  ])("refusée : %s", (_nom, brut) => {
    expect(schemaScene.safeParse(brut).success).toBe(false);
  });
});

describe("D-16 · la porte du « oui »", () => {
  it("scène valide, accord présent, empreinte égale : elle passe", () => {
    expect(sceneAcceptee({ scene, accord })).toEqual(scene);
    expect(schemaAccordScene.safeParse(accord).success).toBe(true);
  });

  it("l'empreinte ne dépend pas de l'ordre des clés", () => {
    const melangee = JSON.parse(JSON.stringify({ gestes: scene.gestes, pieces: scene.pieces.map((p) => Object.fromEntries(Object.entries(p).reverse())), version: 1 })) as SceneInventee;
    expect(empreinteScene(melangee)).toBe(empreinteScene(scene));
  });

  it.each([
    ["sans accord", { scene }],
    ["sans scène", { accord }],
    ["une case changée après le oui", { scene: piece({ case: { x: 0, y: 1, l: 4, h: 1 } }), accord }],
    ["accord recopié d'une autre scène", { scene, accord: { ...accord, empreinte: empreinteScene(piece({ texte: "demain" }) as SceneInventee) } }],
    ["scène illisible", { scene: {}, accord }],
    ["accord illisible", { scene, accord: "oui" }],
    ["rien du tout", {}],
  ])("%s : null", (_nom, contenu) => {
    expect(sceneAcceptee(contenu)).toBeNull();
  });

  it("ne lève jamais", () => {
    expect(sceneAcceptee(null as never)).toBeNull();
    expect(sceneAcceptee(undefined as never)).toBeNull();
  });
});
