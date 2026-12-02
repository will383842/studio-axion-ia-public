/**
 * FICHE 08 (effets V4) — flou de mouvement maison par échos.
 *
 * Tests purs : vitesse, bornes, déterminisme, opacités, indépendance vis-à-vis de la toile (9:16 comme 16:9), et
 * montage réel du composant (remotion simulé, chemin CALCULÉ : PIEGE-REMOTION-TSC.md). Aucun branchement, aucun
 * paquet ajouté.
 */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DROT_MAX_DEG,
  ECHOS_DEFAUT,
  ECHOS_MAX,
  FLOU_MAX_PX,
  FLOU_MOUVEMENT_ACTIF,
  OPACITE_SOMME_MAX,
  echosDeMouvement,
  type PositionMouvement,
} from "../../../src/briques/motion/camera-couverture/flou-mouvement";

const SRC = "src/briques/motion/camera-couverture/flou-mouvement.ts";
const COMPOSANT = "studio-rendu/compositions/commune/ecrans-couverture/FlouMouvement.tsx";

/** Position immobile. */
const arret = (): PositionMouvement => ({ x: 12, y: -7, rot: 4 });

/** Mouvement linéaire de vitesses (px/s, px/s, deg/s) dans le temps. */
const ligne =
  (vx: number, vy: number, vrot = 0) =>
  (tS: number): PositionMouvement => ({ x: vx * tS, y: vy * tS, rot: vrot * tS });

const somme = (e: { opacite: number }[]) => e.reduce((s, x) => s + x.opacite, 0);

/* ---------------------------------------------------------------------------------------------------------- */
/* Composant : remotion simulé, chargé par un chemin CALCULÉ (le tsc racine ne suit pas studio-rendu).          */
/* ---------------------------------------------------------------------------------------------------------- */

let etat = { image: 0, fps: 30 };
vi.mock("remotion", () => ({
  useCurrentFrame: () => etat.image,
  useVideoConfig: () => ({ fps: etat.fps, width: 1080, height: 1920, durationInFrames: 100 }),
}));

type Proprietes = {
  position: (tS: number) => PositionMouvement;
  echos?: number;
  flouMaxPx?: number;
  style?: Record<string, unknown>;
  children?: ReactNode;
};
type Composant = (p: Proprietes) => ReactNode;
let FlouMouvement: Composant;

beforeAll(async () => {
  const chemin = ["..", "..", "..", "studio-rendu", "compositions", "commune", "ecrans-couverture", "FlouMouvement"].join("/");
  FlouMouvement = ((await import(/* @vite-ignore */ chemin)) as { FlouMouvement: Composant }).FlouMouvement;
});
beforeEach(() => {
  etat = { image: 0, fps: 30 };
});

const rendre = (position: Proprietes["position"], options: Partial<Proprietes> = {}) =>
  renderToStaticMarkup(createElement(FlouMouvement, { position, ...options }, createElement("span", null, "ENFANT")));

/** Styles des seules copies (l'enveloppe extérieure n'a pas d'opacité). */
const stylesCopies = (html: string) =>
  [...html.matchAll(/<div style="([^"]*)">/g)]
    .map((m) => m[1])
    .filter((s) => s.includes("opacity:"));

const nombre = (style: string, propriete: string) => {
  const m = new RegExp(`(?:^|;)${propriete}:(-?[0-9.]+)`).exec(style);
  return m ? Number(m[1]) : Number.NaN;
};

/* ---------------------------------------------------------------------------------------------------------- */
/* Interrupteur et bornes de la fiche                                                                          */
/* ---------------------------------------------------------------------------------------------------------- */

describe("interrupteur et bornes de la fiche", () => {
  it("le flou de mouvement maison est ÉTEINT par défaut", () => {
    expect(FLOU_MOUVEMENT_ACTIF).toBe(false);
  });

  it("les plafonds sont exactement ceux de la fiche (5 échos, 12 px, somme 1,6, défaut 4)", () => {
    expect(ECHOS_MAX).toBe(5);
    expect(FLOU_MAX_PX).toBe(12);
    expect(DROT_MAX_DEG).toBe(12);
    expect(OPACITE_SOMME_MAX).toBe(1.6);
    expect(ECHOS_DEFAUT).toBe(4);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Vitesse nulle                                                                                               */
/* ---------------------------------------------------------------------------------------------------------- */

describe("vitesse nulle", () => {
  it("rend un seul écho immobile et opaque", () => {
    expect(echosDeMouvement(arret, 0, 30)).toEqual([{ dx: 0, dy: 0, drot: 0, opacite: 1 }]);
    expect(echosDeMouvement(arret, 12.5, 60)).toEqual([{ dx: 0, dy: 0, drot: 0, opacite: 1 }]);
    expect(echosDeMouvement(arret, 1, 0)).toEqual([{ dx: 0, dy: 0, drot: 0, opacite: 1 }]);
  });

  it("une vitesse nulle n'a jamais de copie fantôme", () => {
    for (const echos of [1, 2, 3, 4, 5, 99]) {
      expect(echosDeMouvement(arret, 3, 25, { echos })).toHaveLength(1);
    }
  });

  it("ips = 0 ou négatif avec un vrai mouvement : pas de division, un écho immobile défini", () => {
    const attendu = [{ dx: 0, dy: 0, drot: 0, opacite: 1 }];
    expect(echosDeMouvement(ligne(300, -150, 60), 1, 0)).toEqual(attendu);
    expect(echosDeMouvement(ligne(300, -150, 60), 1, -25)).toEqual(attendu);
    expect(echosDeMouvement(ligne(300, -150, 60), 1, Number.NaN)).toEqual(attendu);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Mouvement                                                                                                   */
/* ---------------------------------------------------------------------------------------------------------- */

describe("mouvement", () => {
  it("produit 4 échos par défaut, l'image courante d'abord, nette et opaque", () => {
    const e = echosDeMouvement(ligne(300, -150, 60), 1, 30);
    expect(e).toHaveLength(4);
    expect(e[0]).toEqual({ dx: 0, dy: 0, drot: 0, opacite: 1 });
  });

  it("la vitesse est bien la différence de position sur UNE image à 30 ips", () => {
    const e = echosDeMouvement(ligne(300, -150, 60), 1, 30);
    // 300 px/s à 30 ips = 10 px par image ; les échos remontent en arrière du mouvement.
    expect(e[3].dx).toBeCloseTo(-10, 10);
    expect(e[3].dy).toBeCloseTo(5, 10);
    expect(e[3].drot).toBeCloseTo(-2, 10);
    // Répartition linéaire : le premier écho décalé est au tiers du déplacement total.
    expect(e[1].dx).toBeCloseTo(-10 / 3, 10);
    expect(e[1].dy).toBeCloseTo(5 / 3, 10);
  });

  it("la vitesse par image suit 1/ips, pas 1/30 (25 ips → 12 px, 60 ips → 5 px)", () => {
    const e25 = echosDeMouvement(ligne(300, 0), 1, 25);
    expect(e25[e25.length - 1].dx).toBeCloseTo(-12, 10);
    const e60 = echosDeMouvement(ligne(300, 0), 1, 60);
    expect(e60[e60.length - 1].dx).toBeCloseTo(-5, 10);
    // Ni l'un ni l'autre ne vaut la valeur figée de 30 ips (10 px) : la cadence est bien lue.
    expect(e25[e25.length - 1].dx).not.toBeCloseTo(-10, 6);
    expect(e60[e60.length - 1].dx).not.toBeCloseTo(-10, 6);
  });

  it("lit la position précédente à tS − 1/ips exactement", () => {
    for (const ips of [25, 30, 60]) {
      const appels: number[] = [];
      echosDeMouvement(
        (t) => {
          appels.push(t);
          return { x: 300 * t, y: -150 * t, rot: 60 * t };
        },
        2.5,
        ips,
      );
      expect(appels).toEqual([2.5, 2.5 - 1 / ips]);
    }
  });

  it("la rotation seule est un mouvement : plusieurs échos, drot non nul et strictement décroissant", () => {
    const e = echosDeMouvement(ligne(0, 0, 60), 1, 30);
    expect(e).toHaveLength(4);
    expect(e[0]).toEqual({ dx: 0, dy: 0, drot: 0, opacite: 1 });
    for (let i = 1; i < e.length; i++) expect(e[i].drot).toBeLessThan(e[i - 1].drot);
    expect(e[e.length - 1].drot).toBeCloseTo(-2, 10);
    for (let i = 1; i < e.length; i++) expect(e[i].opacite).toBeLessThan(e[i - 1].opacite);
  });

  it("les opacités sont strictement décroissantes et leur somme reste sous 1,6 (littéral)", () => {
    for (const n of [2, 3, 4, 5]) {
      const e = echosDeMouvement(ligne(900, 300), 1, 30, { echos: n });
      expect(e).toHaveLength(n);
      expect(e[0].opacite).toBe(1);
      for (let i = 1; i < e.length; i++) expect(e[i].opacite).toBeLessThan(e[i - 1].opacite);
      expect(somme(e)).toBeLessThanOrEqual(1.6);
      expect(somme(e)).toBeGreaterThan(1);
    }
    // Le cas le plus lourd, n = 5, reste très en dessous du plafond.
    const cinq = echosDeMouvement(ligne(900, 300), 1, 30, { echos: 5 });
    expect(somme(cinq)).toBeCloseTo(1 + 1 / 4 + 1 / 9 + 1 / 16 + 1 / 25, 12);
    expect(somme(cinq)).toBeLessThanOrEqual(1.6);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Bornes                                                                                                      */
/* ---------------------------------------------------------------------------------------------------------- */

describe("bornes", () => {
  it("plafonne un mouvement rapide à 12 px (littéral) par défaut", () => {
    const e = echosDeMouvement(ligne(9000, -6000), 1, 30);
    for (const x of e) expect(Math.hypot(x.dx, x.dy)).toBeLessThanOrEqual(12 + 1e-9);
    expect(Math.hypot(e[e.length - 1].dx, e[e.length - 1].dy)).toBeCloseTo(12, 10);
  });

  it("respecte un plafond plus petit et ramène 13 ou 999 à 12 px", () => {
    const petit = echosDeMouvement(ligne(9000), 1, 30, { flouMaxPx: 3 });
    for (const x of petit) expect(Math.abs(x.dx)).toBeLessThanOrEqual(3 + 1e-9);
    expect(Math.abs(petit[petit.length - 1].dx)).toBeCloseTo(3, 10);

    const defaut = echosDeMouvement(ligne(9000), 1, 30);
    for (const plafond of [13, 999]) {
      const e = echosDeMouvement(ligne(9000), 1, 30, { flouMaxPx: plafond });
      expect(e).toEqual(defaut);
      expect(Math.abs(e[e.length - 1].dx)).toBeCloseTo(12, 10);
      for (const x of e) expect(Math.abs(x.dx)).toBeLessThanOrEqual(12 + 1e-9);
    }
  });

  it("flouMaxPx = 0 met les décalages à zéro ; −5 aussi ; NaN reprend le défaut de 12 px", () => {
    const arretDeplacement = echosDeMouvement(ligne(9000, -6000, 120), 1, 30, { flouMaxPx: 0 });
    expect(arretDeplacement).toHaveLength(4);
    for (const x of arretDeplacement) {
      expect(x.dx).toBe(0);
      expect(x.dy).toBe(0);
    }
    // La rotation n'est pas concernée par le plafond en pixels : elle reste bornée mais non nulle.
    expect(arretDeplacement[arretDeplacement.length - 1].drot).toBeLessThan(0);

    for (const plafond of [-5, -0.5]) {
      const e = echosDeMouvement(ligne(9000, -6000), 1, 30, { flouMaxPx: plafond });
      for (const x of e) {
        expect(x.dx).toBe(0);
        expect(x.dy).toBe(0);
      }
    }

    // Non fini (NaN ou ±∞) : la valeur par défaut de 12 px s'applique.
    const defaut = echosDeMouvement(ligne(9000), 1, 30);
    for (const plafond of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(echosDeMouvement(ligne(9000), 1, 30, { flouMaxPx: plafond })).toEqual(defaut);
    }
    expect(Math.abs(defaut[defaut.length - 1].dx)).toBeCloseTo(12, 10);
  });

  it("borne aussi la rotation à 12° (littéral)", () => {
    const e = echosDeMouvement(ligne(0, 0, 100000), 1, 30);
    for (const x of e) expect(Math.abs(x.drot)).toBeLessThanOrEqual(12 + 1e-9);
    expect(e[e.length - 1].drot).toBe(-12);
  });

  it("borne le nombre d'échos entre 1 et 5, avec arrondi par défaut vers le bas", () => {
    expect(ECHOS_MAX).toBe(5);
    expect(echosDeMouvement(ligne(300), 1, 30, { echos: 6 })).toHaveLength(5);
    expect(echosDeMouvement(ligne(300), 1, 30, { echos: 99 })).toHaveLength(5);
    expect(echosDeMouvement(ligne(300), 1, 30, { echos: 5.9 })).toHaveLength(5);
    expect(echosDeMouvement(ligne(300), 1, 30, { echos: 3.7 })).toHaveLength(3);
    expect(echosDeMouvement(ligne(300), 1, 30, { echos: 0 })).toHaveLength(1);
    expect(echosDeMouvement(ligne(300), 1, 30, { echos: -3 })).toHaveLength(1);
    expect(echosDeMouvement(ligne(300), 1, 30, { echos: Number.NaN })).toHaveLength(ECHOS_DEFAUT);
    expect(echosDeMouvement(ligne(300), 1, 30)).toHaveLength(ECHOS_DEFAUT);
  });

  it("toutes les combinaisons restent dans les bornes et finies", () => {
    for (const vitesse of [0.001, 1, 10, 100, 1000, 1e6]) {
      for (const n of [1, 2, 3, 4, 5, 9, Number.NaN]) {
        for (const plafond of [0, 1, 5, 12, 99, Number.NaN]) {
          const e = echosDeMouvement(ligne(vitesse, -vitesse, vitesse), 2, 30, { echos: n, flouMaxPx: plafond });
          expect(e.length).toBeGreaterThanOrEqual(1);
          expect(e.length).toBeLessThanOrEqual(5);
          for (const x of e) {
            expect(Number.isFinite(x.dx) && Number.isFinite(x.dy) && Number.isFinite(x.drot) && Number.isFinite(x.opacite)).toBe(true);
            expect(Math.hypot(x.dx, x.dy)).toBeLessThanOrEqual(12 + 1e-9);
            expect(Math.abs(x.drot)).toBeLessThanOrEqual(12 + 1e-9);
          }
          expect(somme(e)).toBeLessThanOrEqual(1.6);
        }
      }
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Entrées non finies : les gardes fini() tiennent                                                            */
/* ---------------------------------------------------------------------------------------------------------- */

describe("entrées non finies", () => {
  const positionsBizarres: ((tS: number) => PositionMouvement)[] = [
    () => ({ x: Number.NaN, y: 0, rot: 0 }),
    () => ({ x: Number.POSITIVE_INFINITY, y: Number.NEGATIVE_INFINITY, rot: Number.NaN }),
    (t) => ({ x: t, y: Number.NaN, rot: Number.POSITIVE_INFINITY }),
  ];

  it("tS NaN ou infini : sortie finie, bornée et déterministe", () => {
    for (const position of positionsBizarres) {
      for (const t of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const a = echosDeMouvement(position, t, 30);
        expect(a).toEqual(echosDeMouvement(position, t, 30));
        expect(a.length).toBeGreaterThanOrEqual(1);
        expect(a.length).toBeLessThanOrEqual(5);
        for (const x of a) {
          expect(Number.isFinite(x.dx) && Number.isFinite(x.dy) && Number.isFinite(x.drot) && Number.isFinite(x.opacite)).toBe(true);
          expect(Math.hypot(x.dx, x.dy)).toBeLessThanOrEqual(12 + 1e-9);
          expect(Math.abs(x.drot)).toBeLessThanOrEqual(12 + 1e-9);
          expect(x.opacite).toBeGreaterThan(0);
          expect(x.opacite).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("tS non fini est neutralisé en 0 : positions lues en 0 et −1/ips", () => {
    for (const t of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const appels: number[] = [];
      echosDeMouvement(
        (x) => {
          appels.push(x);
          return { x: 300 * x, y: 0, rot: 0 };
        },
        t,
        30,
      );
      expect(appels).toEqual([0, -1 / 30]);
    }
  });

  it("les composantes non finies d'une position sont nulles, sans NaN dans la sortie", () => {
    const e = echosDeMouvement(() => ({ x: Number.NaN, y: Number.POSITIVE_INFINITY, rot: Number.NaN }), 1, 30);
    // Après neutralisation, la position est constante : vitesse nulle, un écho net.
    expect(e).toEqual([{ dx: 0, dy: 0, drot: 0, opacite: 1 }]);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Déterminisme                                                                                                */
/* ---------------------------------------------------------------------------------------------------------- */

describe("déterminisme", () => {
  it("mêmes entrées, même sortie", () => {
    const f = ligne(517, -233, 41);
    const a = echosDeMouvement(f, 2.5, 25, { echos: 5, flouMaxPx: 7 });
    const b = echosDeMouvement(f, 2.5, 25, { echos: 5, flouMaxPx: 7 });
    expect(b).toEqual(a);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Toiles 1080×1920 (9:16) et 1920×1080 (16:9), durées courte, borne 2 s et longue                             */
/* ---------------------------------------------------------------------------------------------------------- */

describe("toiles 1080×1920 (9:16) et 1920×1080 (16:9)", () => {
  const mouvement = (largeur: number, hauteur: number) => (tS: number): PositionMouvement => ({
    x: largeur * 0.04 * tS,
    y: hauteur * 0.03 * tS,
    rot: 5 * tS,
  });

  for (const [largeur, hauteur] of [
    [1080, 1920],
    [1920, 1080],
  ]) {
    it(`${largeur}×${hauteur} : courte (0,25 s), borne 2 s et longue (90 s) donnent le même flou`, () => {
      const reference = echosDeMouvement(mouvement(largeur, hauteur), 0.25, 30);
      for (const t of [1, 2, 90]) {
        const e = echosDeMouvement(mouvement(largeur, hauteur), t, 30);
        expect(e).toHaveLength(reference.length);
        for (let i = 0; i < e.length; i++) {
          expect(e[i].dx).toBeCloseTo(reference[i].dx, 6);
          expect(e[i].dy).toBeCloseTo(reference[i].dy, 6);
          expect(e[i].drot).toBeCloseTo(reference[i].drot, 6);
          expect(e[i].opacite).toBe(reference[i].opacite);
        }
      }
    });
  }

  it("mêmes proportions relatives, à la taille de la toile près (t = 1, 2 et 90 s)", () => {
    for (const t of [1, 2, 90]) {
      const portrait = echosDeMouvement(mouvement(1080, 1920), t, 30);
      const paysage = echosDeMouvement(mouvement(1920, 1080), t, 30);
      expect(portrait).toHaveLength(4);
      expect(portrait).toHaveLength(paysage.length);
      for (let i = 0; i < portrait.length; i++) {
        // Le décalage relatif à la dimension est identique : 0,04 / 30 et 0,03 / 30 de la toile par image.
        expect(Math.abs(portrait[i].dx) / 1080).toBeCloseTo(Math.abs(paysage[i].dx) / 1920, 9);
        expect(Math.abs(portrait[i].dy) / 1920).toBeCloseTo(Math.abs(paysage[i].dy) / 1080, 9);
        expect(portrait[i].drot).toBeCloseTo(paysage[i].drot, 9);
        expect(portrait[i].opacite).toBe(paysage[i].opacite);
      }
    }
  });

  it("les valeurs par image sont celles de la toile : 9:16 → 1,44 / 1,92 px ; 16:9 → 2,56 / 1,08 px", () => {
    const portrait = echosDeMouvement(mouvement(1080, 1920), 1, 30);
    const paysage = echosDeMouvement(mouvement(1920, 1080), 1, 30);
    expect(portrait[portrait.length - 1].dx).toBeCloseTo(-1.44, 9);
    expect(portrait[portrait.length - 1].dy).toBeCloseTo(-1.92, 9);
    expect(paysage[paysage.length - 1].dx).toBeCloseTo(-2.56, 9);
    expect(paysage[paysage.length - 1].dy).toBeCloseTo(-1.08, 9);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Composant : montage réel                                                                                    */
/* ---------------------------------------------------------------------------------------------------------- */

describe("composant FlouMouvement", () => {
  it("répète les enfants une fois par écho, en position absolue, opacité et transformation", () => {
    etat = { image: 45, fps: 25 };
    const position = ligne(300, -150, 60);
    const attendus = echosDeMouvement(position, 45 / 25, 25);
    const html = rendre(position);

    expect(attendus).toHaveLength(4);
    expect((html.match(/ENFANT/g) ?? []).length).toBe(attendus.length);
    const styles = stylesCopies(html);
    expect(styles).toHaveLength(attendus.length);
    for (let i = 0; i < styles.length; i++) {
      expect(styles[i]).toContain("position:absolute");
      expect(styles[i]).toContain("top:0");
      expect(styles[i]).toContain("left:0");
      expect(styles[i]).toContain("width:100%");
      expect(styles[i]).toContain("height:100%");
      expect(nombre(styles[i], "opacity")).toBeCloseTo(attendus[i].opacite, 12);
      expect(styles[i]).toContain(
        `transform:translate(${attendus[i].dx.toFixed(3)}px, ${attendus[i].dy.toFixed(3)}px) rotate(${attendus[i].drot.toFixed(3)}deg)`,
      );
    }
  });

  it("convertit image/fps en secondes et transmet fps comme ips", () => {
    const appels: number[] = [];
    const position = (t: number): PositionMouvement => {
      appels.push(t);
      return { x: 300 * t, y: 0, rot: 0 };
    };
    etat = { image: 45, fps: 25 };
    rendre(position);
    expect(appels).toEqual([1.8, 1.8 - 1 / 25]);

    appels.length = 0;
    etat = { image: 90, fps: 60 };
    rendre(position);
    expect(appels).toEqual([1.5, 1.5 - 1 / 60]);
  });

  it("à l'arrêt, une seule copie nette et opaque, sans décalage", () => {
    etat = { image: 30, fps: 30 };
    const html = rendre(arret);
    expect((html.match(/ENFANT/g) ?? []).length).toBe(1);
    const styles = stylesCopies(html);
    expect(styles).toHaveLength(1);
    expect(nombre(styles[0], "opacity")).toBe(1);
    expect(styles[0]).toContain("transform:translate(0.000px, 0.000px) rotate(0.000deg)");
  });

  it("transmet echos et flouMaxPx à la brique (2 copies, déplacement borné à 3 px)", () => {
    etat = { image: 30, fps: 30 };
    const html = rendre(ligne(9000, 0), { echos: 2, flouMaxPx: 3 });
    expect((html.match(/ENFANT/g) ?? []).length).toBe(2);
    const styles = stylesCopies(html);
    expect(styles).toHaveLength(2);
    const attendus = echosDeMouvement(ligne(9000, 0), 1, 30, { echos: 2, flouMaxPx: 3 });
    for (let i = 0; i < styles.length; i++) {
      expect(styles[i]).toContain(`translate(${attendus[i].dx.toFixed(3)}px, ${attendus[i].dy.toFixed(3)}px)`);
    }
    const dernier = /translate\((-?[0-9.]+)px/.exec(styles[1])?.[1];
    expect(Number(dernier)).toBeCloseTo(-3, 6);
  });

  it("est déterministe et suit l'image simulée (mouvement non linéaire)", () => {
    // Mouvement non linéaire : la vitesse change d'une image à l'autre, donc le rendu doit changer.
    const f = (t: number): PositionMouvement => ({ x: 100 * t * t, y: 0, rot: 0 });
    etat = { image: 12, fps: 24 };
    const a = rendre(f);
    expect(rendre(f)).toBe(a);
    etat = { image: 13, fps: 24 };
    expect(rendre(f)).not.toBe(a);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Gardes statiques                                                                                            */
/* ---------------------------------------------------------------------------------------------------------- */

describe("gardes statiques", () => {
  it("la brique est pure : ni React, ni horloge, ni hasard, ni réseau, imports relatifs", () => {
    const src = readFileSync(SRC, "utf8");
    expect(src).not.toMatch(/from\s+["']react["']/);
    expect(src).not.toMatch(/Math\s*\.\s*random/);
    expect(src).not.toMatch(/\bDate\b/);
    expect(src).not.toMatch(/\bperformance\s*\./);
    expect(src).not.toMatch(/\b(setTimeout|setInterval|requestAnimationFrame)\b/);
    expect(src).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/);
    // Tous les imports éventuels sont relatifs ; aucun paquet nu, aucun alias absolu, aucun require.
    const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const chemin of imports) expect(chemin.startsWith(".")).toBe(true);
    expect(src).not.toMatch(/from\s+["'](?:@|src\/)/);
    expect(src).not.toMatch(/\brequire\s*\(/);
    expect(src).not.toMatch(/\bimport\s*\(\s*["']/);
  });

  it("aucun paquet de flou ajouté, aucun import de flou de Remotion", () => {
    const src = readFileSync(SRC, "utf8");
    const comp = readFileSync(COMPOSANT, "utf8");
    const interdit = "@remotion/" + "motion-blur";
    for (const texte of [src, comp]) {
      expect(texte).not.toContain(interdit);
      expect(texte).not.toMatch(new RegExp(`from\\s+["'][^"']*motion-blur`));
      expect(texte).not.toMatch(/require\(\s*["'][^"']*motion-blur/);
    }
    // Le paquet n'est déclaré dans aucun manifeste ni verrou du dépôt.
    for (const manifeste of ["package.json", "studio-rendu/package.json", "pnpm-lock.yaml", "studio-rendu/package-lock.json"]) {
      expect(readFileSync(manifeste, "utf8"), manifeste).not.toContain(interdit);
    }
  });

  it("le composant lit l'image et la configuration vidéo, en imports relatifs vers la brique", () => {
    const comp = readFileSync(COMPOSANT, "utf8");
    expect(comp).toMatch(/useCurrentFrame\s*\(/);
    expect(comp).toMatch(/useVideoConfig\s*\(/);
    expect(comp).toMatch(/from\s+["']remotion["']/);
    expect(comp).toMatch(/from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/briques\//);
    expect(comp).not.toMatch(/from\s+["']@\//);
    expect(comp).not.toMatch(/from\s+["']src\//);
    // Le composant reste non branché : l'interrupteur de la brique gouverne.
    expect(readFileSync(SRC, "utf8")).toContain("FLOU_MOUVEMENT_ACTIF = false");
  });
});
