/** X-24b, partie pure : où le mot pourrait se poser. Aucune image, aucun calcul lourd. */
import { describe, expect, it } from "vitest";
import { zoneSure } from "@/briques/formats-facecam/zones";
import type { PlanCamera } from "@/briques/realisation";
import { hauteursPossibles, passageDuMot } from "@/moteurs/montage-facecam/place-mot-derriere";

const plan = (debutSec: number, finSec: number) => ({ debutSec, finSec }) as PlanCamera;
const passage = (motSec: number, occupes: [number, number][] = [], plans = [plan(0, 10), plan(10, 20)]) =>
  passageDuMot({ plans, motSec, occupes: occupes.map(([debutSec, finSec]) => ({ debutSec, finSec })) });

describe("X-24b · passageDuMot", () => {
  it("le plus long passage permis : 2,2 s à partir du mot", () => {
    expect(passage(2)).toEqual({ debutSec: 2, finSec: 4.2 });
  });
  it("un changement de plan le raccourcit tant qu'il reste 1,4 s, sinon null", () => {
    expect(passage(8.5)).toEqual({ debutSec: 8.5, finSec: 10 });
    expect(passage(8.6)).toEqual({ debutSec: 8.6, finSec: 10 });
    expect(passage(8.7)).toBeNull();
  });
  it("une carte à 0,4 s : null ; plus loin, elle raccourcit à 0,5 s d'elle", () => {
    expect(passage(2, [[2.4, 5]])).toBeNull();
    expect(passage(2, [[0, 1.6]])).toBeNull();
    expect(passage(2, [[4.2, 6]])).toEqual({ debutSec: 2, finSec: 3.7 });
    expect(passage(2, [[0, 1.5], [4.7, 6]])).toEqual({ debutSec: 2, finSec: 4.2 });
  });
  it("mot hors de tout plan, liste vide ou instant illisible : null", () => {
    expect(passage(25)).toBeNull();
    expect(passage(2, [], [])).toBeNull();
    expect(passage(Number.NaN)).toBeNull();
  });
});

describe("X-24b · hauteursPossibles", () => {
  const visage = { x: 340, y: 500, largeur: 400, hauteur: 500 };
  const haut = zoneSure("9:16").haut * 1920;
  it("trois hauteurs au plus, jamais entre le front et le menton, jamais au-dessus de la zone sûre", () => {
    const h = hauteursPossibles(visage);
    expect(h).toHaveLength(3);
    for (const y of h) {
      expect(y < visage.y || y > visage.y + visage.hauteur).toBe(true);
      expect(y).toBeGreaterThanOrEqual(haut);
    }
  });
  it("« plus haut » et « plus bas » changent l'ordre d'essai, pas les hauteurs", () => {
    const h = hauteursPossibles(visage);
    const monte = hauteursPossibles(visage, "plus-haut");
    const descend = hauteursPossibles(visage, "plus-bas");
    expect(monte).toEqual([...h].sort((a, b) => a - b));
    expect(descend).toEqual([...monte].reverse());
    expect(monte).not.toEqual(h);
  });
  it("visage collé en haut : les hauteurs hors zone disparaissent ; visage illisible : aucune", () => {
    expect(hauteursPossibles({ ...visage, y: 40 }).every((y) => y >= haut && y > 540)).toBe(true);
    expect(hauteursPossibles({ ...visage, hauteur: 0 })).toEqual([]);
    expect(hauteursPossibles({ ...visage, y: Number.NaN })).toEqual([]);
  });
});

describe("X-24b · les raccords donnés (des plans fusionnés peuvent enjamber une coupe)", () => {
  const plan = [{ debutSec: 0, finSec: 10 }] as unknown as Parameters<typeof passageDuMot>[0]["plans"];
  const avec = (raccords: number[]) => passageDuMot({ plans: plan, motSec: 2, occupes: [], raccords });

  it("le passage s'arrête au premier raccord qui suit le mot", () => {
    expect(avec([7, 3.6])).toEqual({ debutSec: 2, finSec: 3.6 });
  });
  it("un raccord trop près : aucun passage", () => {
    expect(avec([3])).toBeNull();
  });
  it("un raccord avant le mot, ou sur le mot, ne compte pas", () => {
    expect(avec([1, 2])).toEqual({ debutSec: 2, finSec: 4.2 });
  });
});
