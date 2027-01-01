/**
 * D-02 : un seul mouvement pour les animations v4. Éteint, rien ne bouge ; allumé (`mouvementUni` dans les propriétés),
 * entrées sur une seule courbe sans dépassement, sorties plus longues finies à la même image, vie permanente coupée.
 * AUCUN rendu. Remotion est simulé (il n'est pas installé à la racine) ; les valeurs photographiées des ressorts ne sont
 * comparées que si `studio-rendu` a ses dépendances.
 */
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHARTE_2027 } from "@/briques/charte/charte-2027";
import { MOUVEMENT_2027, enImages } from "@/briques/charte/mouvement-2027";
import { bezier } from "@/briques/motion/courbes";
import { schemaPlanFacecamAnimee, type ElementV4Plan } from "@/domaine/facecam-animee/plan";

/** Photographie prise AVANT la fiche : ressorts aux images 0 à 40, et `POP` aux images 1,5 à 30 (sous-titres). */
const PHOTO = {
  POP: [0, 0.208476, 0.596129, 0.923154, 1.101734, 1.146265, 1.112788, 1.055817, 1.009061, 0.984239, 0.978647, 0.983952, 0.992307, 0.998982, 1.002424, 1.003112, 1.00228, 1.001057, 1.000106, 0.999629, 0.999547, 0.999677, 0.999855, 0.999991, 1.000056, 1.000066, 1.000046, 1.00002, 1.000001, 0.999991, 0.99999, 0.999994, 0.999997, 1, 1.000001, 1.000001, 1.000001, 1, 1, 1, 1],
  CHUTE: [0, 0.16962, 0.499992, 0.806734, 1.009872, 1.102853, 1.115778, 1.086991, 1.047177, 1.014153, 0.994288, 0.986626, 0.987037, 0.991138, 0.995746, 0.999204, 1.001078, 1.001638, 1.001409, 1.000876, 1.00036, 1.000008, 0.999839, 0.999808, 0.999851, 0.999916, 0.999972, 1.000007, 1.000021, 1.000022, 1.000015, 1.000008, 1.000002, 0.999998, 0.999997, 0.999998, 0.999998, 0.999999, 1, 1, 1],
  CLAQUE: [0, 0.342928, 0.801574, 1.033678, 1.075986, 1.044552, 1.011297, 0.9962, 0.99435, 0.997029, 0.9994, 1.000361, 1.000412, 1.000195, 1.000028, 0.999969, 0.99997, 0.999988, 0.999999, 1.000003, 1.000002, 1.000001, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  DESCENTE: [0, 0.171086, 0.481849, 0.754743, 0.932449, 1.020957, 1.048918, 1.045261, 1.030486, 1.015784, 1.005451, 0.999855, 0.997739, 0.99759, 0.998244, 0.999015, 0.999603, 0.999947, 1.000096, 1.000125, 1.000099, 1.00006, 1.000027, 1.000006, 0.999997, 0.999994, 0.999995, 0.999996, 0.999998, 0.999999, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  GLISSE: [0, 0.22212, 0.544302, 0.773581, 0.902107, 0.963881, 0.989702, 0.998797, 1.001142, 1.001233, 1.000816, 1.000439, 1.000204, 1.000082, 1.000027, 1.000006, 0.999999, 0.999998, 0.999999, 0.999999, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  POP_demi: [0.398763, 0.923154, 1.137604, 1.112788, 1.029983, 0.984239, 0.980485, 0.992307, 1.001109, 1.003112, 1.001664, 1.000106, 0.99955, 0.999677, 0.999931, 1.000056, 1.000058, 1.00002, 0.999995, 0.99999],
};

const etat = vi.hoisted(() => ({ props: {} as Record<string, unknown>, leve: false, image: 0, appels: [] as unknown[] }));

const reel = (() => {
  try {
    return (createRequire(join(process.cwd(), "studio-rendu/package.json"))("remotion") as { spring: (o: unknown) => number }).spring;
  } catch {
    return null;
  }
})();

const faux = vi.hoisted(() => () => {
  const rien = () => null;
  type F = (x: number) => number;
  const Easing = {
    linear: (x: number) => x, quad: (x: number) => x * x, cubic: (x: number) => x * x * x,
    back: (s = 1.70158) => (x: number) => x * x * ((s + 1) * x - s),
    in: (f: F) => f, out: (f: F) => (x: number) => 1 - f(1 - x),
    inOut: (f: F) => (x: number) => (x < 0.5 ? f(x * 2) / 2 : 1 - f((1 - x) * 2) / 2),
  };
  const interpolate = (v: number, [a, b]: number[], [c, d]: number[], o: { easing?: F } = {}) =>
    c + (d - c) * (o.easing ?? ((x: number) => x))(Math.min(1, Math.max(0, (v - a) / (b - a))));
  return {
    Easing, interpolate,
    getInputProps: () => { if (etat.leve) throw new Error("illisible"); return etat.props; },
    useCurrentFrame: () => etat.image,
    useVideoConfig: () => ({ fps: 30, durationInFrames: 300, width: 1080, height: 1920 }),
    spring: (o: { frame: number }) => { etat.appels.push(o); return 1 - Math.exp(-o.frame / 3); },
    AbsoluteFill: rien, Audio: rien, OffthreadVideo: rien, Sequence: rien, Img: rien,
    delayRender: () => 0, continueRender: () => {}, cancelRender: () => {}, staticFile: (c: string) => c,
  };
});
vi.mock("remotion", () => faux());
// Avec les dépendances de `studio-rendu` installées, les compositions résolvent leur propre Remotion : simulé aussi.
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());

const V4 = join(process.cwd(), "studio-rendu/compositions/interface-claire/motion-v4");
const charger = async () => ({
  m: await import("../../studio-rendu/compositions/interface-claire/motion-v4/communs/mouvement"),
  b: await import("../../studio-rendu/compositions/interface-claire/motion-v4/communs/briques-v4"),
  l1: await import("../../studio-rendu/compositions/interface-claire/motion-v4/lot1/commun-lot1"),
  l2: await import("../../studio-rendu/compositions/interface-claire/motion-v4/lot2/commun-lot2"),
  l3: await import("../../studio-rendu/compositions/interface-claire/motion-v4/lot3/commun-lot3"),
  l4: await import("../../studio-rendu/compositions/interface-claire/motion-v4/lot4/commun-lot4"),
});
const NOMS = ["POP", "CHUTE", "CLAQUE", "DESCENTE", "GLISSE"] as const;
const allumer = () => { etat.props = { mouvementUni: true }; };

beforeEach(() => { etat.props = {}; etat.leve = false; etat.image = 0; etat.appels = []; });

describe("D-02 · éteint : rien ne bouge", () => {
  it.skipIf(!reel)("les ressorts réels valent les valeurs photographiées avant la fiche", () => {
    const config = { POP: [14, 300, 0.6], CHUTE: [18, 320, 0.8], CLAQUE: [20, 500, 0.5], DESCENTE: [20, 300, 0.7], GLISSE: [28, 400, 0.6] };
    for (const nom of NOMS) {
      const [damping, stiffness, mass] = config[nom];
      const vaut = (frame: number) => reel!({ frame, fps: 30, config: { damping, stiffness, mass } });
      PHOTO[nom].forEach((v, k) => expect(k ? vaut(k) : 0).toBeCloseTo(v, 6));
      if (nom === "POP") PHOTO.POP_demi.forEach((v, k) => expect(vaut(1.5 * (k + 1))).toBeCloseTo(v, 6));
    }
  });

  it("chaque commun appelle le même ressort qu'avant : même image, 30 i/s, mêmes réglages", async () => {
    const { m, b, l1, l2, l3, l4 } = await charger();
    for (const ressort of [m.ressort, b.ressort, l1.ressort, l2.ressort, l3.ressort]) {
      etat.appels = [];
      ressort("POP", 4.5);
      expect(etat.appels).toEqual([{ frame: 4.5, fps: 30, config: { damping: 14, stiffness: 300, mass: 0.6 } }]);
      expect(ressort("POP", 0)).toBe(0);
    }
    etat.appels = [];
    l4.ress("GLISSE", 10, 4);
    expect(etat.appels).toEqual([{ frame: 6, fps: 30, config: { damping: 28, stiffness: 400, mass: 0.6 } }]);
  });

  it("tailles de départ, sorties, vie et couleurs d'avant", async () => {
    const { b, l1, l2, l4 } = await charger();
    expect(l1.entreePop(0).scale).toBe(0.3);
    expect(l2.entreePop(0, 0).scale).toBe(0.3);
    expect(l1.facteurSortie(20, 20)).toBe(1);
    expect(l4.retrecit(20, 20)).toBe(1);
    expect(l4.retrecit(23, 20)).toBeNull();
    expect(b.tick(11, 8)).toBeGreaterThan(1);
    expect(l2.pulsation(13, [10])).toBeGreaterThan(1);
    expect(b.accents()).toEqual({ ACCENT_1: "#B23F16", ACCENT_CLAIR: "#B23F16", ACCENT_SOMBRE: "#D97757", ACCENT_2: "#FFFFFF" });
  });

  it("propriétés illisibles : éteint, jamais d'exception", async () => {
    const { m } = await charger();
    etat.props = { mouvementUni: "oui" };
    expect(m.mouvementUni()).toBe(false);
    etat.leve = true;
    expect(m.mouvementUni()).toBe(false);
  });
});

describe("D-02 · allumé", () => {
  it("entrer : croissante, de 0 à 1 sans jamais dépasser (aucun rebond, opacité comprise)", async () => {
    const { m } = await charger();
    let avant = 0;
    for (let k = 0; k <= 60; k++) {
      const v = m.entrer(k);
      expect(v).toBeGreaterThanOrEqual(avant);
      expect(v).toBeLessThanOrEqual(1);
      avant = v;
    }
    expect(m.entrer(0)).toBe(0);
    expect(m.entrer(11)).toBe(1);
    expect([m.sortir(0), m.sortir(6)]).toEqual([1, 0]);
    expect([m.decaler(3), m.decaler(2, 3)]).toEqual([6, 6]);
    expect([m.taille(0), m.taille(1)]).toEqual([0.92, 1]);
  });

  it("les ressorts deviennent la courbe, en 9 à 14 images, sans appel à spring", async () => {
    const { m, b } = await charger();
    allumer();
    for (const nom of NOMS) {
      expect(m.IMAGES_UNI[nom]).toBeGreaterThanOrEqual(MOUVEMENT_2027.entree.min);
      expect(m.IMAGES_UNI[nom]).toBeLessThanOrEqual(MOUVEMENT_2027.entree.max);
      for (const k of [0, 1, 4.5, 20]) expect(b.ressort(nom, k)).toBe(m.entrer(k, m.IMAGES_UNI[nom]));
    }
    expect(etat.appels).toEqual([]);
  });

  it("les tailles partent de 0,92", async () => {
    const { l1, l2 } = await charger();
    allumer();
    expect(l1.entreePop(0).scale).toBeCloseTo(0.92, 12);
    expect(l1.entreePop(0, { depart: 0.2 }).scale).toBeCloseTo(0.92, 12);
    expect(l2.entreePop(0, 0).scale).toBeCloseTo(0.92, 12);
  });

  it("la sortie dure 6 images et finit à la même image qu'éteint", async () => {
    const { l1, l4 } = await charger();
    allumer();
    expect(l1.facteurSortie(17, 20)).toBe(1);
    expect(l1.facteurSortie(19, 20)).toBeLessThan(1);
    expect(l1.facteurSortie(22, 20)).toBeGreaterThan(0);
    expect(l1.facteurSortie(23, 20)).toBe(0);
    expect(l4.retrecit(19, 20)).toBeLessThan(1);
    expect(l4.retrecit(22, 20)).toBeGreaterThan(0);
    expect(l4.retrecit(23, 20)).toBeNull();
  });

  it("plus de pulsation : tick, pulsation et Vie valent 1 à toute image", async () => {
    const { b, l1, l2, l3 } = await charger();
    allumer();
    for (let i = 0; i < 60; i++) {
      expect(b.tick(i, 8)).toBe(1);
      expect(l2.pulsation(i, [2, 10, 30])).toBe(1);
      expect(l3.pulsation(i, { debut: 0 })).toBe(1);
      etat.image = i;
      const vie = l1.Vie({ gestes: [0, 12, 24], children: null }) as unknown as { props: { style: { transform: string } } };
      expect(vie.props.style.transform).toBe("scale(1.0000)");
    }
    expect(l3.secousse(1, 10)).not.toBe(0); // la réponse à un choc reste
  });

  it("la personne et les sous-titres descendent ensemble", async () => {
    const { b } = await charger();
    const reg = await import("../../studio-rendu/compositions/interface-claire/motion-v4/registre-v4");
    const zone = await import("../../studio-rendu/compositions/interface-claire/motion-v4/communs/zone-sure-v4");
    allumer();
    const elements: ElementV4Plan[] = [{ id: "EtiquetteTete", debut: 1, fin: 3, mots: ["DEVIS"] }];
    const cles = reg.clesDescenteV4(elements);
    expect(cles.length).toBeGreaterThan(0);
    for (let f = 0; f < 90; f++) {
      const d = b.descenteA(f, cles);
      expect(reg.positionSousTitresV4(elements, cles, f)).toBe(zone.placerDansZoneSure(0.66 + d, d));
    }
    expect(etat.appels).toEqual([]);
  });

  it("les nombres recopiés sont ceux de la charte, et la courbe est la même que celle de la brique motion", async () => {
    const { m } = await charger();
    expect(m.COURBE_UNIE).toEqual(MOUVEMENT_2027.courbe);
    expect(m.TAILLE_DEPART).toBe(MOUVEMENT_2027.tailleDepart);
    const reference = bezier(...MOUVEMENT_2027.courbe);
    for (let k = 1; k < 11; k++) expect(m.entrer(k)).toBeCloseTo(reference(k / 11), 5);
    for (const [nom, hex] of Object.entries(m.COULEURS_2027)) expect(hex).toBe(CHARTE_2027.couleurs[nom as keyof typeof m.COULEURS_2027]);
  });

  it("les couleurs sont celles de la charte 2027, écrites en un seul endroit de motion-v4", async () => {
    const { b } = await charger();
    allumer();
    const c = CHARTE_2027.couleurs;
    expect(b.accents()).toEqual({ ACCENT_1: c.orangeBrique, ACCENT_CLAIR: c.orangeBrique, ACCENT_SOMBRE: c.corail, ACCENT_2: c.texteClair });
    // `orangeBrique` est déjà la terre cuite 2026 : seules les couleurs propres à 2027 sont cherchées.
    const propres = [c.encre, c.ivoire, c.texteClair, c.contour, c.corail].map((h) => h.toLowerCase());
    for (const f of readdirSync(V4, { recursive: true, encoding: "utf8" }).filter((n) => /\.tsx?$/.test(n))) {
      if (f.replaceAll("\\", "/") === "communs/mouvement.ts") continue;
      const src = readFileSync(join(V4, f), "utf8").toLowerCase();
      expect(propres.filter((h) => src.includes(h)), f).toEqual([]);
    }
  });
});

describe("D-02 · suite : sortie et contrastes, allumé", () => {
  const luminance = (hex: string) => {
    const [r, v, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * v + 0.0722 * b;
  };
  const contraste = (a: string, b: string) => {
    const [haut, bas] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (haut + 0.05) / (bas + 0.05);
  };

  it("la sortie part lentement et ne traîne aucune miette", async () => {
    const { m, l1 } = await charger();
    const reste = [0, 1, 2, 3, 4, 5, 6].map((k) => m.sortir(k));
    expect(reste[0]).toBe(1);
    expect(reste[1]).toBeGreaterThan(0.98); // 1re image : presque rien n'a bougé
    for (let k = 1; k < 7; k++) {
      expect(reste[k]).toBeLessThan(reste[k - 1]);
      // la chute s'accélère : plus de longue queue presque invisible
      if (k > 1) expect(reste[k - 1] - reste[k]).toBeGreaterThan(reste[k - 2] - reste[k - 1]);
    }
    expect(reste[5]).toBeGreaterThan(0.25); // dernière image dessinée : encore franche
    expect(reste[6]).toBe(0);
    allumer();
    expect(l1.facteurSortie(18, 20)).toBeGreaterThan(0.98);
  });

  /** Couleurs des mots (hors plaques) des sous-titres de la planche du lot 3, le dernier étant le mot dit. */
  const couleursSousTitres = async (image: number) => {
    const { SousTitresV4 } = await import("../../studio-rendu/compositions/interface-claire/motion-v4/lot3/commun-lot3");
    etat.image = image;
    const html = renderToStaticMarkup(
      createElement(SousTitresV4, {
        mots: [{ mot: "CHAQUE", debut: 0, fin: 0.2 }, { mot: "SEMAINE", debut: 0.2, fin: 2 }],
        palette: "B", cles: [{ i: 0, y: 0.82 }], prise: [], items: [{ nom: "EclatChiffre", debut: 30, duree: 42, props: {} }],
      }),
    );
    return [...html.matchAll(/[;"]color:(#[0-9A-Fa-f]{6})/g)].map((c) => c[1]);
  };

  it("sur l'aplat d'EclatChiffre, le mot dit des sous-titres se lit (4,5 au moins) ; ailleurs, corail", async () => {
    const { b } = await charger();
    allumer();
    const aplat = b.accents().ACCENT_1;
    const pendant = await couleursSousTitres(45);
    expect(pendant).toHaveLength(2);
    for (const couleur of pendant) expect(contraste(couleur, aplat)).toBeGreaterThanOrEqual(4.5);
    expect(await couleursSousTitres(20)).toContain(b.accents().ACCENT_SOMBRE);
    etat.props = {};
    expect(await couleursSousTitres(45)).toContain(b.accents().ACCENT_SOMBRE); // éteint : rien ne change
  });

  it("chiffre d'EclatChiffre (4,5), coches et flèches sur terracotta (3)", async () => {
    const { b } = await charger();
    allumer();
    const { ENCRE, BLANC } = b.COULEURS;
    expect(contraste(BLANC, b.accents().ACCENT_1)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(ENCRE, b.accents().ACCENT_1)).toBeGreaterThanOrEqual(3);
  });
});

describe("D-02 · durées et plan", () => {
  it("25 et 30 images par seconde : la même durée à une image près", () => {
    expect([enImages(367, 25), enImages(367, 30)]).toEqual([9, 11]);
    expect(Math.abs(9 / 25 - 11 / 30)).toBeLessThanOrEqual(1 / 25);
    expect(enImages(1, 30)).toBe(1);
  });

  it("le plan porte `mouvementUni`, facultatif", () => {
    const champ = schemaPlanFacecamAnimee.shape.mouvementUni;
    expect(champ.safeParse(undefined).success).toBe(true);
    expect(champ.safeParse(true).success).toBe(true);
    expect(champ.safeParse("oui").success).toBe(false);
  });
});

describe("D-02 · suite : aucun geste de vie sur les plaquettes en mode uni", () => {
  /** La transformation du calque posé par `rendreElementV4` autour de la plaquette, image par image. */
  const gestes = async () => {
    const reg = await import("../../studio-rendu/compositions/interface-claire/motion-v4/registre-v4");
    const sequence = reg.rendreElementV4({ id: "EtiquetteTete", debut: 0, fin: 4, mots: ["DEVIS"] }, {} as never) as unknown as {
      props: { durationInFrames: number; children: { type: (p: unknown) => { props: { style: { transform?: string } } }; props: unknown } };
    };
    const calque = sequence.props.children;
    return Array.from({ length: sequence.props.durationInFrames }, (_, i) => {
      etat.image = i;
      return calque.type(calque.props).props.style.transform;
    }).filter(Boolean);
  };

  it("allumé : aucun ; éteint : le geste d'avant", async () => {
    expect((await gestes()).length).toBeGreaterThan(0);
    allumer();
    expect(await gestes()).toEqual([]);
  });
});
