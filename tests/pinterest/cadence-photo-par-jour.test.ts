/**
 * Variété par jour des épingles : au plus 1 photo de Will et 1 formation-ville par jour, photo de Will en premier.
 * Fonction PURE, données fictives, aucune photo : les médias sont référencés par identifiant.
 */
import { describe, expect, it } from "vitest";
import {
  FORMATIONS_VILLE_PAR_JOUR_MAX,
  PHOTOS_WILL_PAR_JOUR_MAX,
  planifierEpingles,
  type EpinglePlanifiable,
} from "@/domaine/epingles/planification";

const J = "2099-01-05";
const MAINTENANT = Date.parse("2099-01-01T08:00:00Z");
const BASE = { jourDepart: J, maintenant: MAINTENANT, heures: ["08:30", "12:30", "17:30"] };
const ep = (cle: string, genre: EpinglePlanifiable["genre"]): EpinglePlanifiable => ({ cle, tableau: "A", genre });
const parJour = (planning: { cle: string; jour: string }[], cles: string[]) => {
  const m = new Map<string, number>();
  for (const p of planning) if (cles.includes(p.cle)) m.set(p.jour, (m.get(p.jour) ?? 0) + 1);
  return [...m.values()];
};

describe("variété par jour des épingles", () => {
  it("plafonds : 1 photo de Will et 1 formation-ville par jour", () => {
    expect(PHOTOS_WILL_PAR_JOUR_MAX).toBe(1);
    expect(FORMATIONS_VILLE_PAR_JOUR_MAX).toBe(1);
    const epingles = [ep("p1", "photo-will"), ep("p2", "photo-will"), ep("p3", "photo-will"), ep("v1", "formation-ville"), ep("v2", "formation-ville"), ep("v3", "formation-ville"), ep("x1", "autre"), ep("x2", "autre")];
    const { planning } = planifierEpingles({ ...BASE, epingles });
    expect(planning).toHaveLength(8);
    expect(Math.max(...parJour(planning, ["p1", "p2", "p3"]))).toBe(1);
    expect(Math.max(...parJour(planning, ["v1", "v2", "v3"]))).toBe(1);
  });

  it("une photo de Will passe en premier sur un jour qui n'en a pas", () => {
    const { planning } = planifierEpingles({ ...BASE, epingles: [ep("x1", "autre"), ep("v1", "formation-ville"), ep("p1", "photo-will")] });
    const jour1 = planning.filter((p) => p.jour === J).map((p) => p.cle);
    expect(jour1[0]).toBe("p1");
  });

  it("une photo déjà occupée ce jour-là repousse la suivante au lendemain", () => {
    const { planning } = planifierEpingles({ ...BASE, epingles: [ep("p1", "photo-will")], occupes: [{ jour: J, heure: "08:30", tableau: "A", genre: "photo-will" }] });
    expect(planning).toHaveLength(1);
    expect(planning[0].jour).not.toBe(J);
  });

  it("sans genre, rien ne change : aucun plafond", () => {
    const { planning } = planifierEpingles({ ...BASE, epingles: ["a", "b", "c"].map((cle) => ({ cle, tableau: "A" })) });
    expect(planning.filter((p) => p.jour === J)).toHaveLength(3);
  });
});
