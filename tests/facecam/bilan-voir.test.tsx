/** C-17 · « Voir » : le bouton mène au moment du défaut. Sans DOM : le composant est appelé, puis son arbre est lu. */
import { describe, expect, it, vi } from "vitest";
import { BilanFin } from "@/components/facecam/BilanFin";
import { enregistrerAller } from "@/components/videos/tempsLecture";
import type { VueBilan } from "@/domaine/bilan-facecam";
import { texteDe, trouver } from "../aides/crochets-factices";

vi.mock("@/components/publication/ContexteVideo", () => ({ useVideoFacultatif: () => null }));

describe("C-17 · « Voir »", () => {
  it("déplace la lecture au moment du défaut ; sans moment, aucun bouton", () => {
    const vus: number[] = [];
    enregistrerAller((t) => vus.push(t));
    const bilan: VueBilan = { phrase: "2 points à regarder.", defauts: 0, casesACocher: [], lignes: [{ cle: "reecoute", etat: "a-regarder", titre: "Réécoute", message: "x", instantSec: 42 }, { cle: "lumiere", etat: "a-regarder", titre: "Lumière", message: "y" }] };
    const boutons = trouver(BilanFin({ bilan, videoId: "v" }), (e) => e.type === "button" && texteDe(e) === "Voir");
    expect(boutons).toHaveLength(1);
    (boutons[0].props.onClick as () => void)();
    expect(vus).toEqual([42]);
  });
});
