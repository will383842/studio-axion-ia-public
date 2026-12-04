/** COUPES-RETOUCHE-FINE (pièce 1) : déplacer le début ou la fin d'UNE coupe, sans casser la liste. Aucun réseau. */
import { describe, expect, it } from "vitest";
import type { CoupeFacecam } from "@/domaine/facecam";
import { complement } from "@/briques/coupes";
import { DUREE_COUPE_MIN_SEC, ajusterCoupe } from "@/briques/coupes/ajuster";

const coupe = (id: string, type: CoupeFacecam["type"], debutSec: number, finSec: number, libelle?: string): CoupeFacecam =>
  libelle === undefined ? { id, type, debutSec, finSec } : { id, type, debutSec, finSec, libelle };

/** Trois coupes triées sans chevauchement : la fenêtre libre de « b » est [1.5, 8]. */
const liste = (): CoupeFacecam[] => [
  coupe("a", "debut", 0.5, 1.5),
  coupe("b", "silence", 3, 4, "Silence de 1 s"),
  coupe("c", "fin", 8, 9.5),
];

describe("ajusterCoupe · élargir et rétrécir", () => {
  it("élargit des deux côtés dans la fenêtre libre", () => {
    const sortie = ajusterCoupe(liste(), "b", { debutSec: 2, finSec: 5 }, 10);
    expect(sortie[1]).toEqual(coupe("b", "silence", 2, 5, "Silence de 1 s"));
  });

  it("rétrécit par le début, puis par la fin", () => {
    expect(ajusterCoupe(liste(), "b", { debutSec: 3.5 }, 10)[1]).toEqual(coupe("b", "silence", 3.5, 4, "Silence de 1 s"));
    expect(ajusterCoupe(liste(), "b", { finSec: 3.5 }, 10)[1]).toEqual(coupe("b", "silence", 3, 3.5, "Silence de 1 s"));
  });

  it("sans borne demandée : la coupe ne bouge pas", () => {
    expect(ajusterCoupe(liste(), "b", {}, 10)[1]).toEqual(coupe("b", "silence", 3, 4, "Silence de 1 s"));
  });

  it("arrondit les bornes à 3 décimales", () => {
    expect(ajusterCoupe(liste(), "b", { debutSec: 2.1234, finSec: 5.9876 }, 10)[1]).toEqual(coupe("b", "silence", 2.123, 5.988, "Silence de 1 s"));
  });
});

describe("ajusterCoupe · butées", () => {
  it("bute sur la voisine des deux côtés", () => {
    expect(ajusterCoupe(liste(), "b", { debutSec: 0 }, 10)[1]).toEqual(coupe("b", "silence", 1.5, 4, "Silence de 1 s"));
    expect(ajusterCoupe(liste(), "b", { finSec: 20 }, 10)[1]).toEqual(coupe("b", "silence", 3, 8, "Silence de 1 s"));
  });

  it("bute sur 0 et sur la durée de la prise", () => {
    expect(ajusterCoupe(liste(), "a", { debutSec: -3 }, 10)[0]).toEqual(coupe("a", "debut", 0, 1.5));
    expect(ajusterCoupe(liste(), "c", { finSec: 42 }, 10)[2]).toEqual(coupe("c", "fin", 8, 10));
  });

  it("fenêtre libre plus courte que la durée minimale : copie égale à l'entrée", () => {
    const serree = [coupe("a", "debut", 1, 2), coupe("b", "silence", 2.01, 2.02), coupe("c", "fin", 2.03, 3)];
    const sortie = ajusterCoupe(serree, "b", { debutSec: 1.5, finSec: 2.5 }, 10);
    expect(sortie).toEqual(serree);
    expect(sortie).not.toBe(serree);
  });

  it("fenêtre libre de exactement la durée minimale : la coupe la remplit", () => {
    const juste = [coupe("a", "debut", 1, 2), coupe("b", "silence", 2.02, 2.03), coupe("c", "fin", 2.04, 3)];
    expect(ajusterCoupe(juste, "b", { debutSec: 0 }, 10)[1]).toEqual(coupe("b", "silence", 2, 2.04));
  });
});

describe("ajusterCoupe · durée minimale", () => {
  it("début demandé après la fin : la coupe dure le minimum, le début est gardé", () => {
    const sortie = ajusterCoupe(liste(), "b", { debutSec: 4.02 }, 10);
    expect(sortie[1]).toEqual(coupe("b", "silence", 4.02, 4.06, "Silence de 1 s"));
    expect(+(4.06 - 4.02).toFixed(3)).toBe(DUREE_COUPE_MIN_SEC);
  });

  it("fin demandée avant le début : la coupe dure le minimum, la fin est gardée", () => {
    expect(ajusterCoupe(liste(), "b", { finSec: 2.98 }, 10)[1]).toEqual(coupe("b", "silence", 2.94, 2.98, "Silence de 1 s"));
  });

  it("les deux contradictoires : le début gagne", () => {
    expect(ajusterCoupe(liste(), "b", { debutSec: 4.5, finSec: 4 }, 10)[1]).toEqual(coupe("b", "silence", 4.5, 4.54, "Silence de 1 s"));
  });

  it("durée minimale et voisine à droite : la coupe recule pour tenir le minimum", () => {
    expect(ajusterCoupe(liste(), "b", { debutSec: 7.99 }, 10)[1]).toEqual(coupe("b", "silence", 7.96, 8, "Silence de 1 s"));
  });

  it("durée minimale et voisine à gauche : la coupe avance pour tenir le minimum", () => {
    expect(ajusterCoupe(liste(), "b", { finSec: 1.52 }, 10)[1]).toEqual(coupe("b", "silence", 1.5, 1.54, "Silence de 1 s"));
  });
});

describe("ajusterCoupe · rien à faire", () => {
  const cas: [string, (l: CoupeFacecam[]) => CoupeFacecam[]][] = [
    ["id inconnu", (l) => ajusterCoupe(l, "zzz", { debutSec: 2, finSec: 5 }, 10)],
    ["début NaN", (l) => ajusterCoupe(l, "b", { debutSec: Number.NaN }, 10)],
    ["fin infinie", (l) => ajusterCoupe(l, "b", { finSec: Number.POSITIVE_INFINITY }, 10)],
    ["durée de la prise NaN", (l) => ajusterCoupe(l, "b", { debutSec: 2, finSec: 5 }, Number.NaN)],
    ["durée de la prise infinie", (l) => ajusterCoupe(l, "b", { debutSec: 2, finSec: 5 }, Number.POSITIVE_INFINITY)],
  ];

  for (const [nom, appel] of cas) {
    it(`${nom} : copie égale à l'entrée, entrée intacte`, () => {
      const entree = liste();
      const copie = structuredClone(entree);
      const sortie = appel(entree);
      expect(sortie).toEqual(entree);
      expect(sortie).not.toBe(entree);
      expect(entree).toEqual(copie);
    });
  }

  it("liste vide : liste vide", () => {
    expect(ajusterCoupe([], "b", { debutSec: 2 }, 10)).toEqual([]);
  });
});

describe("ajusterCoupe · le reste de la liste", () => {
  it("rend une nouvelle liste, mêmes id, ordre, type et libellé", () => {
    const entree = liste();
    const copie = structuredClone(entree);
    const sortie = ajusterCoupe(entree, "b", { debutSec: 2, finSec: 5 }, 10);
    expect(sortie).not.toBe(entree);
    expect(sortie.map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(sortie.map((c) => c.type)).toEqual(["debut", "silence", "fin"]);
    expect(sortie[1].libelle).toBe("Silence de 1 s");
    expect(sortie[0]).toEqual(entree[0]);
    expect(sortie[2]).toEqual(entree[2]);
    expect(entree).toEqual(copie);
  });

  it("le résultat garde la liste triée sans chevauchement", () => {
    for (const bornes of [{ debutSec: 0, finSec: 20 }, { debutSec: 1.5, finSec: 8 }, { debutSec: 7.99, finSec: 1.52 }]) {
      const sortie = ajusterCoupe(liste(), "b", bornes, 10);
      for (let i = 0; i + 1 < sortie.length; i++) expect(sortie[i].finSec).toBeLessThanOrEqual(sortie[i + 1].debutSec);
    }
  });
});

describe("ajusterCoupe · complement", () => {
  it("la coupe élargie aux deux voisines ne laisse aucun intervalle négatif", () => {
    const sortie = ajusterCoupe(liste(), "b", { debutSec: 0, finSec: 20 }, 10);
    const gardes = complement(sortie, 10);
    expect(gardes).toEqual([{ debutSec: 0, finSec: 0.5 }, { debutSec: 9.5, finSec: 10 }]);
    expect(gardes.some((g) => g.finSec < g.debutSec)).toBe(false);
  });

  it("une coupe réduite au minimum ne laisse aucun intervalle négatif", () => {
    for (const bornes of [{ debutSec: 4.02 }, { finSec: 2.98 }, { debutSec: 7.99 }, { finSec: 1.52 }]) {
      const gardes = complement(ajusterCoupe(liste(), "b", bornes, 10), 10);
      expect(gardes.some((g) => g.finSec < g.debutSec)).toBe(false);
      for (const g of gardes) expect(g.finSec).toBeGreaterThanOrEqual(g.debutSec);
    }
  });
});
