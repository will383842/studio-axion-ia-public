/**
 * Fiche C-08b, étapes 1 et 2 : quels passages de la prise retoucher, et où retrouver un instant dans le fichier rendu.
 * Pur : aucune image, aucun son, aucun réseau.
 */
import { describe, expect, it } from "vitest";
import { calculerCoupes } from "@/briques/coupes";
import { dansLeFichier, gainMorceaux, GAIN_MIN, manquants, MARGE_SEC, memePasse, passagesUtiles, TROU_MIN_SEC, type MorceauImage } from "@/moteurs/montage-facecam/passe-morceaux";
import { couper, lireVerites } from "../../outils/banc-coupes/mesurer";

const i = (debutSec: number, finSec: number) => ({ debutSec, finSec });
const morceau = (debutSec: number, finSec: number, departSec: number, fichierCle = "a.mp4"): MorceauImage => ({ debutSec, finSec, departSec, fichierCle });

describe("passagesUtiles", () => {
  it("marge et seuil de la fiche", () => {
    expect([MARGE_SEC, TROU_MIN_SEC, GAIN_MIN]).toEqual([0.5, 2, 0.15]);
  });
  it("élargit de 0,5 s puis arrondit dehors à la seconde", () => {
    expect(passagesUtiles([i(12.347, 20.2)], 60)).toEqual([i(11, 21)]);
    expect(passagesUtiles([i(12.5, 20.5)], 60)).toEqual([i(12, 21)]);
  });
  it("une longue coupe au milieu : la moitié seulement, plus les marges", () => {
    const p = passagesUtiles([i(0, 30), i(90, 120)], 120);
    expect(p).toEqual([i(0, 31), i(89, 120)]);
    expect(gainMorceaux(p, 120)).toBeCloseTo(58 / 120, 9);
  });
  it("trou de moins de 2 s : réunis ; de 2 s : séparés", () => {
    expect(passagesUtiles([i(1, 9.5), i(11.5, 20)], 60)).toEqual([i(0, 21)]);
    expect(passagesUtiles([i(1, 9.5), i(12.5, 20)], 60)).toEqual([i(0, 10), i(12, 21)]);
  });
  it("bornés à la prise ; la fin de la prise reste sa durée exacte", () => {
    expect(passagesUtiles([i(0.2, 59.9)], 60.4)).toEqual([i(0, 60.4)]);
  });
  it("ordre quelconque, recouvrements, intervalles abîmés ou hors prise ignorés", () => {
    expect(passagesUtiles([i(40, 45), i(2, 10), i(8, 12), i(5, 5), i(Number.NaN, 3), i(70, 80)], 60)).toEqual([i(1, 13), i(39, 46)]);
    expect(passagesUtiles([], 60)).toEqual([]);
    expect(passagesUtiles([i(1, 2)], 0)).toEqual([]);
  });
  it("quarante blancs de 0,6 s : aucun gain, la passe entière reste", () => {
    const gardes = Array.from({ length: 41 }, (_, n) => i(n * 3.6, n * 3.6 + 3));
    const duree = 40 * 3.6 + 3;
    const p = passagesUtiles(gardes, duree);
    expect(p).toEqual([i(0, duree)]);
    expect(gainMorceaux(p, duree)).toBe(0);
  });
});

describe("gainMorceaux", () => {
  it("reste entre 0 et 1 ; rien à retoucher ou durée inconnue : 0 (passe entière)", () => {
    expect(gainMorceaux([i(0, 20)], 10)).toBe(0);
    expect(gainMorceaux([], 10)).toBe(0);
    expect(gainMorceaux([i(0, 5)], 0)).toBe(0);
    expect(gainMorceaux([i(0, 5)], 10)).toBeCloseTo(0.5, 9);
  });
});

describe("manquants", () => {
  it("une coupe remise : seul son morceau manque", () => {
    const faits = [morceau(0, 31, 0), morceau(89, 120, 31)];
    expect(manquants([i(0, 31), i(59, 66), i(89, 120)], faits)).toEqual([i(59, 66)]);
  });
  it("couvert par plusieurs fichiers : rien ; couvert en partie : le reste seulement", () => {
    const faits = [morceau(0, 10, 0), morceau(10, 20, 0, "b.mp4"), morceau(30, 40, 10)];
    expect(manquants([i(2, 18), i(30, 40)], faits)).toEqual([]);
    expect(manquants([i(5, 45)], faits)).toEqual([i(20, 30), i(40, 45)]);
    expect(manquants([i(5, 45)], [])).toEqual([i(5, 45)]);
  });
});

describe("dansLeFichier", () => {
  const morceaux = [morceau(0, 31, 0), morceau(89, 120, 31), morceau(59, 66, 0, "b.mp4")];
  it("départ du morceau plus l'écart à son début", () => {
    expect(dansLeFichier(morceaux, 0)).toEqual({ fichierCle: "a.mp4", sec: 0 });
    expect(dansLeFichier(morceaux, 90.48)!.sec).toBeCloseTo(32.48, 9);
    expect(dansLeFichier(morceaux, 90.48)!.fichierCle).toBe("a.mp4");
    expect(dansLeFichier(morceaux, 60)).toEqual({ fichierCle: "b.mp4", sec: 1 });
  });
  it("dans un trou ou à la fin d'un morceau : null", () => {
    expect(dansLeFichier(morceaux, 45)).toBeNull();
    expect(dansLeFichier(morceaux, 31)).toBeNull();
    expect(dansLeFichier(morceaux, 120)).toBeNull();
  });
});

describe("memePasse", () => {
  const passe = { reglages: { teint: 2, mine: true }, bande: { x: 0, largeur: 1080 }, echelle: 1, cadence: 25, version: "1.4" };
  it("mêmes valeurs, quel que soit l'ordre des clés", () => {
    expect(memePasse(passe, { version: "1.4", cadence: 25, echelle: 1, bande: { largeur: 1080, x: 0 }, reglages: { mine: true, teint: 2 } })).toBe(true);
  });
  it.each([
    ["teint", { reglages: { teint: 3, mine: true } }],
    ["échelle", { echelle: 2 }],
    ["bande", { bande: { x: 2, largeur: 1080 } }],
    ["cadence", { cadence: 30 }],
    ["version d'aligneur", { version: "1.5" }],
    ["valeur en plus", { autre: 1 }],
  ])("%s changé : tout est refait", (_nom, change) => {
    expect(memePasse(passe, { ...passe, ...change })).toBe(false);
  });
  it("une description absente n'est jamais « la même »", () => {
    expect(memePasse(undefined, undefined)).toBe(false);
    expect(memePasse(null, passe)).toBe(false);
    expect(memePasse([1], { 0: 1 })).toBe(false);
  });
});

describe("les douze prises du banc", () => {
  it("chaque passage gardé tient entier dans un passage retouché", () => {
    const verites = lireVerites();
    expect(verites).toHaveLength(12);
    for (const v of verites) {
      const plan = calculerCoupes({ mots: v.mots.map((m) => ({ mot: m.texte, debutSec: m.debutSec, finSec: m.finSec })), dureeSec: v.dureeSec });
      expect(plan.coupes).toEqual(couper(v));
      const p = passagesUtiles(plan.gardes, v.dureeSec);
      for (const g of plan.gardes) expect(p.some((x) => x.debutSec <= g.debutSec && x.finSec >= Math.min(g.finSec, v.dureeSec)), v.nom).toBe(true);
    }
  });
});
