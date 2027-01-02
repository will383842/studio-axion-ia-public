/** D-15 : les mesures du code, sans aucune image. */
import { describe, expect, it } from "vitest";
import type { ControleFormat } from "@/briques/formats-facecam/controle";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { controleVertical, LECTURE_SEC_PAR_MOT, mesurer } from "@/moteurs/montage-facecam/mesures-relecture";
import type { ElementRelu } from "@/moteurs/montage-facecam/relecture-deux-passes";

const carte = (id: string, debutSec: number, finSec: number, textes: string[] = ["Trois idées"]): ElementRelu => ({ id, sorte: "carte", debutSec, finSec, textes, pleinEcran: true });
const format = (...defauts: ControleFormat["defauts"]): ControleFormat => ({ ratio: "9:16", ok: false, defauts, alertes: [] });

describe("D-15 · mesures", () => {
  it("rien à dire sur une vidéo saine", () => {
    expect(mesurer({ elements: [carte("a", 2, 6)], visageCache: [], format: null })).toEqual([]);
  });

  it("visage couvert : relu dans l'état, une fois par élément", () => {
    expect(mesurer({ elements: [carte("a", 2, 6)], visageCache: [{ elementId: "a" }, { elementId: "a" }], format: null })).toEqual([{ elementId: "a", defaut: "visage-couvert", instantSec: 4 }]);
  });

  it("lecture trop courte : sous 0,3 s par mot affiché", () => {
    const dix = "un deux trois quatre cinq six sept huit neuf dix";
    expect(LECTURE_SEC_PAR_MOT).toBe(0.3);
    expect(mesurer({ elements: [carte("a", 2, 3, [dix])], visageCache: [], format: null })).toEqual([{ elementId: "a", defaut: "lecture-trop-courte", instantSec: 2.5 }]);
    expect(mesurer({ elements: [carte("a", 2, 5, [dix])], visageCache: [], format: null })).toEqual([]);
  });

  it("contrôle de format relu : sous-titres sur le visage, hors cadre, carte sur le visage", () => {
    const r = mesurer({
      elements: [carte("a", 2, 6)],
      visageCache: [],
      format: format(
        { type: "sous-titres-sur-visage", debutSec: 10, finSec: 12, message: "" },
        { type: "carte-hors-image", debutSec: 3, finSec: 5, message: "" },
        { type: "carte-sur-visage", debutSec: 3, finSec: 5, message: "" },
        { type: "yeux-hors-bande", debutSec: 0, finSec: 1, message: "" },
      ),
    });
    expect(r.map((x) => [x.elementId, x.defaut])).toEqual([
      [null, "sous-titres-sur-visage"],
      ["a", "hors-cadre"],
      ["a", "visage-couvert"],
    ]);
  });
});

describe("D-15 · les cartes posées du 9:16 sont mesurées", () => {
  it("une carte d'écran partagé qui couvre le visage : c'est elle qui est visée, pas la carte d'avant", () => {
    const etat = {
      plans: [{ debutSec: 0, finSec: 20, priseDebutSec: 0, priseFinSec: 20, cadre: { x: 0, y: 0, largeur: 2160, hauteur: 3840 }, yeuxHauteur: 0.34, taille: 1 }],
      habillage: {
        base: {
          supplements: {
            cartesPleinEcran: [{ debutSec: 2, finSec: 5, carteCle: "a" }],
            // Visage placé trop haut : sa tête passe sous la carte du haut.
            ecransPartages: [{ debutSec: 10, finSec: 14, carteCle: "b", sourceY: 900, ligne: { centrePct: 80 } }],
          },
        },
      },
    } as unknown as EtatChaine;
    const echantillons = Array.from({ length: 100 }, (_, i) => ({ t: i / 5, yeuxX: 0.5, yeuxY: 0.34, boite: [0.35, 0.27, 0.3, 0.2], confiance: 1 }));
    const format = controleVertical(etat, { largeurSource: 2160, hauteurSource: 3840, echantillons } as never, { sousTitres: true });
    const r = mesurer({ elements: [carte("a", 2, 5), { ...carte("b", 10, 14), pleinEcran: false }], visageCache: [], format });
    expect(r.filter((x) => x.defaut === "visage-couvert").map((x) => x.elementId)).toEqual(["b"]);
    expect(controleVertical(etat, null, { sousTitres: true })).toBeNull();
  });

  it("la marge des cheveux seule sous la carte : le visage n'est pas couvert", () => {
    const etat = (sourceY: number) =>
      ({
        plans: [{ debutSec: 0, finSec: 20, priseDebutSec: 0, priseFinSec: 20, cadre: { x: 0, y: 0, largeur: 2160, hauteur: 3840 }, yeuxHauteur: 0.34, taille: 1 }],
        habillage: { base: { supplements: { ecransPartages: [{ debutSec: 10, finSec: 14, carteCle: "b", sourceY, ligne: { centrePct: 80 } }] } } },
      }) as unknown as EtatChaine;
    const echantillons = Array.from({ length: 100 }, (_, i) => ({ t: i / 5, yeuxX: 0.5, yeuxY: 0.34, boite: [0.35, 0.27, 0.3, 0.2], confiance: 1 }));
    const piste = { largeurSource: 2160, hauteurSource: 3840, echantillons } as never;
    const surVisage = (sourceY: number) => controleVertical(etat(sourceY), piste, { sousTitres: false })!.defauts.filter((d) => d.type === "carte-sur-visage").length;
    // Front à 18 px sous la carte, marge des cheveux à 28 px dessus.
    expect(surVisage(500)).toBe(0);
    expect(surVisage(560)).toBe(1);
  });
});

describe("D-15 · étape 4 : les animations parmi les éléments", () => {
  it("un défaut de carte du format ne vise jamais une animation qui se chevauche", () => {
    const animation: ElementRelu = { ...carte("anim:p1", 2, 6), sorte: "animation" };
    const d = { type: "carte-hors-image" as const, debutSec: 2, finSec: 6 };
    const r = mesurer({ elements: [animation, carte("a", 3, 6)], visageCache: [], format: format(d as ControleFormat["defauts"][number]) });
    expect(r.map((x) => x.elementId)).toEqual(["a"]);
  });
});
