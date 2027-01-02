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

describe("C-17b · « Voir » dans le bon format", () => {
  const ligne = { cle: "nettete-visage", etat: "defaut", titre: "Netteté du visage", message: "Visage un peu flou.", format: "1:1", instantSec: 42 } as const;
  const bilan: VueBilan = { phrase: "1 point à regarder.", defauts: 0, casesACocher: [], lignes: [ligne] };

  it("ouvre d'abord le format, puis va au moment ; nom complet pour les lecteurs d'écran", () => {
    vi.useFakeTimers();
    const vus: unknown[] = [];
    const cible = new EventTarget();
    cible.addEventListener("studio:lire-format", (e) => vus.push((e as CustomEvent).detail));
    vi.stubGlobal("window", Object.assign(cible, { setTimeout }));
    enregistrerAller((t) => vus.push(t));
    const [bouton] = trouver(BilanFin({ bilan, videoId: "v" }), (e) => e.type === "button" && texteDe(e) === "Voir");
    expect(bouton.props["aria-label"]).toBe("Voir Netteté du visage à 0:42");
    (bouton.props.onClick as () => void)();
    expect(vus).toEqual([{ ratio: "1:1" }]);
    vi.advanceTimersByTime(60);
    expect(vus).toEqual([{ ratio: "1:1" }, 42]);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
