/**
 * Fiche 16 du plan des effets V4 : révélation de logo — cube qui tourne, lettres qui arrivent (#7).
 *
 * Le module pur est vérifié au départ, au milieu et à la fin de la rotation, ainsi que sur les lettres,
 * le statut « a-valider », le repli texte et les deux formats 9:16 (1080 × 1920) / 16:9 (1920 × 1080).
 * Le composant n'est que le dessin de l'état pur : aucune horloge Remotion, aucun hasard.
 */
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  CUBE_REVELATION,
  FACE_LOGO_CUBE,
  LETTRES_REVELATION,
  PART_LOGO_MAX,
  REVELATION_LOGO_ACTIF,
  cubeAuTemps,
  faceVersCamera,
  geometrieRevelationLogo,
  lettresAuTemps,
  logoPourRevelation,
} from "../../../src/briques/motion/logos-marques/revelation";

// Toute la base générée est « valide » (validation du 29/11/2026) : on ajoute au catalogue deux entrées fictives,
// sans modifier le fichier, pour prouver les deux chemins « valide ⇒ dessin » et « a-valider ⇒ texte hors aperçu ».
vi.mock("../../../src/briques/motion/logos-marques/donnees", async (importOriginal) => {
  const actuel = await importOriginal<typeof import("../../../src/briques/motion/logos-marques/donnees")>();
  return {
    ...actuel,
    LOGOS_MARQUES: {
      ...actuel.LOGOS_MARQUES,
      "marque-valide": {
        id: "marque-valide",
        nom: "Marque Valide",
        couleur: "#123456",
        vue: [0, 0, 24, 24] as [number, number, number, number],
        d: "M0 0h24v24H0Z",
        statut: "valide" as const,
      },
      "marque-brouillon": { ...actuel.LOGOS_MARQUES["anthropic"]!, id: "marque-brouillon", nom: "Brouillon", statut: "a-valider" as const },
    },
  };
});

type Composant = (props: Record<string, unknown>) => React.ReactElement | null;
let RevelationLogo: Composant;
beforeAll(async () => {
  // Chemin CALCULÉ : le tsc racine exclut studio-rendu, comme les autres tests de composants.
  const base = ["..", "..", "..", "studio-rendu", "compositions", "commune", "logos"];
  const mod = (await import(/* @vite-ignore */ [...base, "RevelationLogo"].join("/"))) as { RevelationLogo: Composant };
  RevelationLogo = mod.RevelationLogo;
});

const rendre = (props: Record<string, unknown>): string =>
  renderToStaticMarkup(React.createElement(RevelationLogo as React.FC<Record<string, unknown>>, props));

/** Texte des lettres rendues (balises retirées) : les blancs comptent, donc le nom doit sortir mot pour mot. */
const texteDesLettres = (html: string): string => {
  const bloc = html.match(/data-lettres-revelation[^>]*>([\s\S]*?)<\/div>/);
  if (!bloc) return "";
  return bloc[1].replace(/<[^>]*>/g, "");
};

/** Attribut `style` de la lettre d'indice `indice` (l'indice suit `Array.from(nom)`). */
const styleLettre = (html: string, indice: number): string => {
  const balise = html.match(new RegExp(`<span[^>]*data-lettre="${indice}"[^>]*>`));
  if (!balise) return "";
  const style = balise[0].match(/style="([^"]*)"/);
  return style ? style[1] : "";
};

const IPS = 25;

describe("fiche 16 : interrupteur et valeurs figées", () => {
  it("l'interrupteur neuf est ÉTEINT", () => {
    expect(REVELATION_LOGO_ACTIF).toBe(false);
  });

  it("cube à 4 faces, 3 quarts de tour, arrêt en 0,75 s (≤ 0,8 s)", () => {
    expect(CUBE_REVELATION.faces).toBe(4);
    expect(CUBE_REVELATION.quartsDeTour).toBe(3);
    expect(CUBE_REVELATION.angleParQuart).toBe(90);
    expect(CUBE_REVELATION.dureeSec).toBeLessThanOrEqual(0.8);
    expect(CUBE_REVELATION.dureeSec).toBeGreaterThan(0);
    // Trois quarts de tour séparent bien le départ (−270°) de la face logo (0°).
    expect(CUBE_REVELATION.quartsDeTour * CUBE_REVELATION.angleParQuart).toBe(-CUBE_REVELATION.angleDepart);
  });

  it("lettres : une toutes les 2 images, montée de 0,16 s", () => {
    expect(LETTRES_REVELATION.decalageImages).toBe(2);
    expect(LETTRES_REVELATION.entreeSec).toBe(0.16);
    expect(LETTRES_REVELATION.decalageDepartPct).toBe(100);
  });
});

describe("cubeAuTemps : départ, milieu, fin", () => {
  it("départ : face 3 ; avant le début, état identique", () => {
    expect(cubeAuTemps(0, 0)).toEqual({ rotateY: -270, faceVisible: 3 });
    expect(cubeAuTemps(-2, 0)).toEqual({ rotateY: -270, faceVisible: 3 });
    expect(cubeAuTemps(0, 5)).toEqual({ rotateY: -270, faceVisible: 3 });
  });

  it("milieu : un demi-tour est fait, face 2", () => {
    const milieu = cubeAuTemps(CUBE_REVELATION.dureeSec / 2, 0);
    expect(milieu.rotateY).toBeCloseTo(-135, 6);
    expect(milieu.faceVisible).toBe(2);
  });

  it("fin : arrêt net sur la face logo, angle 0, puis totalement immobile", () => {
    const fin = cubeAuTemps(CUBE_REVELATION.dureeSec, 0);
    expect(fin).toEqual({ rotateY: 0, faceVisible: FACE_LOGO_CUBE });
    expect(cubeAuTemps(0.8, 0)).toEqual(fin);
    expect(cubeAuTemps(10, 0)).toEqual(fin);
    // La durée de la fiche est tenue : dès 0,8 s l'état est celui de l'arrivée.
    expect(cubeAuTemps(0.8, 0).rotateY % 90).toBe(0);
  });

  it("rotation lissée : monotone, de −270° à 0°, sans dépassement", () => {
    let precedent = Number.NEGATIVE_INFINITY;
    const facesVues = new Set<number>();
    for (let i = 0; i <= 200; i++) {
      const e = cubeAuTemps((CUBE_REVELATION.dureeSec * i) / 200, 0);
      expect(Number.isFinite(e.rotateY)).toBe(true);
      expect(e.rotateY).toBeGreaterThanOrEqual(-270);
      expect(e.rotateY).toBeLessThanOrEqual(0);
      expect(e.rotateY).toBeGreaterThanOrEqual(precedent);
      expect(Number.isInteger(e.faceVisible)).toBe(true);
      expect(e.faceVisible).toBeGreaterThanOrEqual(0);
      expect(e.faceVisible).toBeLessThanOrEqual(3);
      facesVues.add(e.faceVisible);
      precedent = e.rotateY;
    }
    // Les 4 faces passent bien devant la caméra pendant la rotation.
    expect([...facesVues].sort()).toEqual([0, 1, 2, 3]);
  });

  it("faceVisible : quart le plus proche, même entre deux multiples de 90°", () => {
    expect(faceVersCamera(0)).toBe(0);
    expect(faceVersCamera(-270)).toBe(3);
    expect(faceVersCamera(-135)).toBe(2);
    // −100° est 10° après le quart −90° : face 1 (un arrondi supérieur donnerait 2).
    expect(faceVersCamera(-100)).toBe(1);
    // −200° est 20° après le quart −180° : face 2 (un arrondi supérieur donnerait 3).
    expect(faceVersCamera(-200)).toBe(2);
    expect(faceVersCamera(-260)).toBe(3);
  });

  it("lissage : à 25 % de la durée, l'angle vaut −227,8125° (linéaire : −202,5°)", () => {
    const quart = cubeAuTemps(CUBE_REVELATION.dureeSec * 0.25, 0);
    expect(quart.rotateY).toBeCloseTo(-227.8125, 4);
    // Une interpolation linéaire donnerait −202,5° : l'écart est franc.
    expect(quart.rotateY).not.toBeCloseTo(-202.5, 3);
  });

  it("décalage du début : `debut` déplace la rotation, sans changer sa durée", () => {
    expect(cubeAuTemps(5, 5)).toEqual(cubeAuTemps(0, 0));
    expect(cubeAuTemps(5 + CUBE_REVELATION.dureeSec / 2, 5)).toEqual(cubeAuTemps(CUBE_REVELATION.dureeSec / 2, 0));
    expect(cubeAuTemps(5 + CUBE_REVELATION.dureeSec, 5)).toEqual({ rotateY: 0, faceVisible: 0 });
  });

  it("entrées illisibles : état sûr, jamais NaN", () => {
    for (const [t, debut] of [
      [Number.NaN, 0],
      [0, Number.NaN],
      [Number.POSITIVE_INFINITY, 0],
      [Number.NEGATIVE_INFINITY, 0],
    ] as const) {
      const e = cubeAuTemps(t, debut);
      expect(Number.isFinite(e.rotateY)).toBe(true);
      expect(Number.isFinite(e.faceVisible)).toBe(true);
    }
  });
});

describe("lettresAuTemps : une lettre toutes les 2 images", () => {
  const nom = "Anthropic";
  const ENTRÉE = Math.round(LETTRES_REVELATION.entreeSec * IPS); // 4 images à 25 im/s
  const TOTAL = (nom.length - 1) * LETTRES_REVELATION.decalageImages + ENTRÉE;

  it("une entrée par lettre visible (les espaces ne comptent pas)", () => {
    expect(lettresAuTemps(nom, 0, IPS, 0)).toHaveLength(nom.length);
    expect(lettresAuTemps("Hugging Face", 0, IPS, 0)).toHaveLength("HuggingFace".length);
    expect(lettresAuTemps("", 0, IPS, 0)).toEqual([]);
    expect(lettresAuTemps("   ", 0, IPS, 0)).toEqual([]);
  });

  it("nom non textuel : tableau vide, jamais d'exception", () => {
    expect(lettresAuTemps(null as unknown as string, 0, IPS, 0)).toEqual([]);
    expect(lettresAuTemps(undefined as unknown as string, 0, IPS, 0)).toEqual([]);
    expect(lettresAuTemps(42 as unknown as string, 0, IPS, 0)).toEqual([]);
  });

  it("départ : toutes cachées, une hauteur plus bas ; avant le début, identique", () => {
    const cache = { opacite: 0, decalageYPct: 100 };
    expect(lettresAuTemps(nom, 100, IPS, 100).every((e) => e.opacite === 0)).toBe(true);
    for (const e of lettresAuTemps(nom, 100, IPS, 100)) expect(e).toEqual(cache);
    expect(lettresAuTemps(nom, 99, IPS, 100)).toEqual(lettresAuTemps(nom, 100, IPS, 100));
  });

  it("chaque lettre démarre 2 images après la précédente", () => {
    const debut = 100;
    for (let i = 0; i < nom.length; i++) {
      const depart = debut + i * LETTRES_REVELATION.decalageImages;
      // Juste avant SON départ : encore cachée, quelles que soient les précédentes.
      expect(lettresAuTemps(nom, depart - 1, IPS, debut)[i].opacite).toBe(0);
      // À SON départ : encore à l'opacité 0, en position basse.
      expect(lettresAuTemps(nom, depart, IPS, debut)[i]).toEqual({ opacite: 0, decalageYPct: 100 });
      // Une fois sa montée finie : pleinement visible, en place.
      expect(lettresAuTemps(nom, depart + ENTRÉE, IPS, debut)[i]).toEqual({ opacite: 1, decalageYPct: 0 });
    }
  });

  it("milieu : la lettre en cours est à mi-montée, les suivantes attendent", () => {
    const debut = 100;
    const etats = lettresAuTemps(nom, debut + LETTRES_REVELATION.decalageImages, IPS, debut);
    expect(etats[0].opacite).toBeCloseTo(0.5, 6);
    expect(etats[0].decalageYPct).toBeCloseTo(50, 6);
    expect(etats[1]).toEqual({ opacite: 0, decalageYPct: 100 });
    expect(etats[2]).toEqual({ opacite: 0, decalageYPct: 100 });
  });

  it("fin : toutes les lettres sont en place et pleinement visibles", () => {
    const debut = 100;
    const fin = lettresAuTemps(nom, debut + TOTAL, IPS, debut);
    expect(fin.every((e) => e.opacite === 1 && e.decalageYPct === 0)).toBe(true);
    expect(fin).toHaveLength(nom.length);
  });

  it("durée longue : bien après la fin, l'état reste écrêté en place", () => {
    const debut = 100;
    const tresTard = lettresAuTemps(nom, debut + TOTAL + 100, IPS, debut);
    // Sans écrêtage à 1, le lissage polynomial repasserait sous 0 (ou au-dessus de 1).
    for (const e of tresTard) expect(e).toEqual({ opacite: 1, decalageYPct: 0 });
  });

  it("debutImage illisible : repli sur 0", () => {
    const reference = lettresAuTemps(nom, 106, IPS, 0);
    for (const debut of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(lettresAuTemps(nom, 106, IPS, debut)).toEqual(reference);
    }
  });

  it("cadence absurde : repli sur 25 im/s, valeurs finies et lettres en place à la fin", () => {
    const reference = lettresAuTemps(nom, 106, IPS, 100);
    expect(reference).toEqual(lettresAuTemps(nom, 106, IPS, 100));
    for (const ips of [0, -25, Number.NaN, Number.POSITIVE_INFINITY]) {
      // Même résultat qu'à 25 im/s : la cadence de repli est bien appliquée.
      const etats = lettresAuTemps(nom, 106, ips, 100);
      expect(etats).toEqual(reference);
      for (const e of etats) {
        expect(Number.isFinite(e.opacite)).toBe(true);
        expect(Number.isFinite(e.decalageYPct)).toBe(true);
        expect(e.opacite).toBeGreaterThanOrEqual(0);
        expect(e.opacite).toBeLessThanOrEqual(1);
      }
      for (const e of lettresAuTemps(nom, 120, ips, 100)) {
        expect(e).toEqual({ opacite: 1, decalageYPct: 0 });
      }
    }
    for (const image of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const etats = lettresAuTemps(nom, image, IPS, 100);
      for (const e of etats) expect(Number.isFinite(e.opacite) && Number.isFinite(e.decalageYPct)).toBe(true);
    }
  });
});

describe("logoPourRevelation : statut, aperçu et repli", () => {
  it("un logo « a-valider » est refusé hors aperçu et replie sur le texte", () => {
    expect(logoPourRevelation("marque-brouillon")).toEqual({ repli: "texte", nom: "Brouillon" });
    expect(logoPourRevelation("marque-brouillon", { apercu: false })).toEqual({ repli: "texte", nom: "Brouillon" });
    expect(logoPourRevelation("marque-brouillon", null)).toEqual({ repli: "texte", nom: "Brouillon" });
  });

  it("en aperçu, le dessin complet est rendu (statut a-valider conservé)", () => {
    const resolution = logoPourRevelation("marque-brouillon", { apercu: true });
    expect("repli" in resolution).toBe(false);
    if ("repli" in resolution) throw new Error("le repli ne devrait pas être choisi en aperçu");
    expect(resolution.id).toBe("marque-brouillon");
    expect(resolution.nom).toBe("Brouillon");
    expect(resolution.statut).toBe("a-valider");
    expect(resolution.d.length).toBeGreaterThan(0);
    expect(resolution.vue).toHaveLength(4);
    expect(resolution.couleur).toBe("#191919");
  });

  it("statut « valide » : dessin rendu même sans aperçu", () => {
    const resolution = logoPourRevelation("marque-valide");
    expect("repli" in resolution).toBe(false);
    if ("repli" in resolution) throw new Error("un logo valide ne doit pas être remplacé par le texte");
    expect(resolution.id).toBe("marque-valide");
    expect(resolution.nom).toBe("Marque Valide");
    expect(resolution.statut).toBe("valide");
    expect(resolution.d).toBe("M0 0h24v24H0Z");
    expect(resolution.vue).toEqual([0, 0, 24, 24]);
    // Contraste : le même appel sans aperçu refuse bien un logo « a-valider ».
    expect(logoPourRevelation("marque-brouillon")).toEqual({ repli: "texte", nom: "Brouillon" });
  });

  it("la base réelle, validée, est dessinée hors aperçu", () => {
    for (const id of ["anthropic", "claude"]) expect(logoPourRevelation(id)).toMatchObject({ id, statut: "valide" });
  });

  it("identifiant inconnu ou non textuel : repli en texte, jamais d'exception", () => {
    expect(logoPourRevelation("marque-inconnue")).toEqual({ repli: "texte", nom: "marque-inconnue" });
    expect(logoPourRevelation("constructor")).toEqual({ repli: "texte", nom: "constructor" });
    expect(logoPourRevelation("__proto__")).toEqual({ repli: "texte", nom: "__proto__" });
    expect(logoPourRevelation(42)).toEqual({ repli: "texte", nom: "" });
    expect(() => logoPourRevelation(undefined)).not.toThrow();
    expect(logoPourRevelation(undefined)).toEqual({ repli: "texte", nom: "" });
  });

  it("déterministe : deux appels identiques, même résultat", () => {
    expect(logoPourRevelation("claude", { apercu: true })).toEqual(logoPourRevelation("claude", { apercu: true }));
  });
});

describe("deux formats : 9:16 (1080 × 1920) et 16:9 (1920 × 1080)", () => {
  const FORMATS: readonly (readonly [number, number])[] = [
    [1080, 1920],
    [1920, 1080],
  ];

  it("côté ≤ 40 % de la petite dimension, carré et centré dans les deux formats", () => {
    for (const [largeur, hauteur] of FORMATS) {
      const nom = `${largeur}×${hauteur}`;
      const g = geometrieRevelationLogo(largeur, hauteur);
      expect(g.cote, nom).toBeGreaterThan(0);
      // Comparaison en centièmes : 0,4 × 1080 vaut 432 exactement.
      expect(g.cote * 100, nom).toBeLessThanOrEqual(PART_LOGO_MAX * 100 * Math.min(largeur, hauteur));
      expect(Math.abs(g.x + g.cote / 2 - largeur / 2), nom).toBeLessThanOrEqual(0.5);
      expect(Math.abs(g.y + g.cote / 2 - hauteur / 2), nom).toBeLessThanOrEqual(0.5);
      expect(g.x, nom).toBeGreaterThanOrEqual(0);
      expect(g.y, nom).toBeGreaterThanOrEqual(0);
      expect(g.x + g.cote, nom).toBeLessThanOrEqual(largeur);
      expect(g.y + g.cote, nom).toBeLessThanOrEqual(hauteur);
    }
    // La petite dimension est la largeur en 9:16 et la hauteur en 16:9 : même carré de 432 px.
    expect(geometrieRevelationLogo(1080, 1920).cote).toBe(432);
    expect(geometrieRevelationLogo(1920, 1080).cote).toBe(432);
  });

  it("dimension non multiple : arrondi vers le bas, jamais au-dessus de 40 %", () => {
    // 1001 × 0,4 = 400,4 : le côté doit valoir 400, pas 401.
    for (const [largeur, hauteur] of [[1001, 1920], [1920, 1001], [1001, 1001]] as const) {
      const g = geometrieRevelationLogo(largeur, hauteur);
      const petite = Math.min(largeur, hauteur);
      expect(g.cote).toBe(400);
      expect(g.cote).toBe(Math.floor(petite * PART_LOGO_MAX));
      expect(g.cote).toBeLessThanOrEqual(PART_LOGO_MAX * petite);
    }
  });

  it("dimensions illisibles : carré nul, jamais NaN", () => {
    for (const g of [geometrieRevelationLogo(0, 0), geometrieRevelationLogo(Number.NaN, 1080), geometrieRevelationLogo(1080, -1)]) {
      expect(g).toEqual({ cote: 0, x: 0, y: 0 });
    }
  });

  it("le composant se centre et garde la même taille dans les deux formats", () => {
    const html9 = rendre({ id: "anthropic", apercu: true, image: 60, ips: IPS, largeur: 1080, hauteur: 1920 });
    const html16 = rendre({ id: "anthropic", apercu: true, image: 60, ips: IPS, largeur: 1920, hauteur: 1080 });
    expect(html9).toContain('data-cote="432"');
    expect(html16).toContain('data-cote="432"');
    expect(html9).toContain("left:324px");
    expect(html9).toContain("top:744px");
    expect(html16).toContain("left:744px");
    expect(html16).toContain("top:324px");
  });
});

describe("composant : dessin pur de l'état (cube et lettres)", () => {
  const apres = CUBE_REVELATION.dureeSec * IPS + ("Anthropic".length - 1) * LETTRES_REVELATION.decalageImages + Math.round(LETTRES_REVELATION.entreeSec * IPS) + 2;

  it("quatre faces, la face logo arrêtée net à l'angle 0, le nom découpé en lettres", () => {
    const html = rendre({ id: "anthropic", apercu: true, image: apres, ips: IPS, largeur: 1080, hauteur: 1920 });
    expect(html).toContain("data-revelation-logo");
    expect(html.match(/data-cube-face="/g)).toHaveLength(4);
    expect(html).toContain("data-face-logo");
    expect(html).toContain('data-cube-angle="0.000"');
    expect(html).toContain('data-face-visible="0"');
    expect(html.match(/data-lettre="/g)).toHaveLength("Anthropic".length);
    expect(html).toContain("<path");
  });

  it("le nom affiché est mot pour mot celui du logo, pas son identifiant", () => {
    const anthropic = rendre({ id: "anthropic", apercu: true, image: 120, ips: IPS, largeur: 1080, hauteur: 1920 });
    expect(anthropic).toContain('aria-label="Anthropic"');
    expect(texteDesLettres(anthropic)).toBe("Anthropic");
    expect(anthropic.match(/data-lettre="/g)).toHaveLength(9);

    // « huggingface » (identifiant, 11 caractères) ≠ « Hugging Face » (nom, 11 lettres + un espace).
    const hugging = rendre({ id: "huggingface", apercu: true, image: 120, ips: IPS, largeur: 1080, hauteur: 1920 });
    expect(hugging).toContain('aria-label="Hugging Face"');
    expect(texteDesLettres(hugging)).toBe("Hugging Face");
    expect(hugging.match(/data-lettre="/g)).toHaveLength(11);
    expect(texteDesLettres(hugging)).not.toBe("huggingface");
  });

  it("hors aperçu : le dessin « a-valider » est remplacé par le texte seul", () => {
    const html = rendre({ id: "marque-brouillon", image: apres, ips: IPS, largeur: 1080, hauteur: 1920 });
    expect(html).not.toContain("<path");
    expect(html.match(/data-lettre="/g)).toHaveLength("Brouillon".length);
  });

  it("au départ : cube sur la face 3 et lettres cachées, une hauteur plus bas", () => {
    const html = rendre({ id: "anthropic", apercu: true, image: 0, ips: IPS, largeur: 1080, hauteur: 1920 });
    expect(html).toContain("data-cube-angle=\"-270.000\"");
    expect(html).toContain("data-face-visible=\"3\"");
    expect(html).toContain("opacity:0");
    expect(html).toContain("translateY(100%)");
  });

  it("déterministe : même entrée, même balisage", () => {
    const props = { id: "claude", apercu: true, image: 25, ips: IPS, largeur: 1920, hauteur: 1080 };
    expect(rendre(props)).toBe(rendre(props));
  });

  it("les lettres démarrent après l'arrêt du cube", () => {
    const arret = Math.ceil(CUBE_REVELATION.dureeSec * IPS);
    const auDepart = rendre({ id: "claude", apercu: true, image: arret, ips: IPS, largeur: 1080, hauteur: 1920 });
    // À l'image d'arrêt, la première lettre commence tout juste : encore invisible.
    expect(auDepart).toContain("data-cube-angle=\"0.000\"");
    expect(auDepart).toContain("opacity:0");
  });

  it("la première lettre démarre exactement à l'image 19 (0,75 s × 25 im/s arrondi au-dessus)", () => {
    // Image 19 : rien n'a encore bougé pour la lettre 0 (un arrondi vers le bas la ferait démarrer à 18).
    const image19 = rendre({ id: "anthropic", apercu: true, image: 19, ips: IPS });
    // « opacity:0; » exactement : « opacity:0.1563 » ne doit pas satisfaire l'assertion.
    expect(styleLettre(image19, 0)).toContain("opacity:0;");
    expect(styleLettre(image19, 0)).toContain("translateY(100%)");
    // Image 20 : elle a une image de montée, soit 25 % de 4 images → 0,1563 d'opacité.
    const image20 = rendre({ id: "anthropic", apercu: true, image: 20, ips: IPS });
    expect(styleLettre(image20, 0)).toContain("opacity:0.1563");
    expect(styleLettre(image20, 0)).toContain("translateY(84.375%)");
  });

  it("durée longue (image 60 = 2,4 s) : toutes les lettres sont en place, opacité 1", () => {
    const html = rendre({ id: "anthropic", apercu: true, image: 60, ips: IPS });
    for (let indice = 0; indice < "Anthropic".length; indice++) {
      expect(styleLettre(html, indice)).toContain("opacity:1");
      expect(styleLettre(html, indice)).toContain("translateY(0%)");
    }
  });
});

describe("gardes statiques de la fiche", () => {
  it("le module pur : imports relatifs, ni React, ni Remotion, ni horloge, ni hasard, ni réseau", () => {
    const source = readFileSync("src/briques/motion/logos-marques/revelation.ts", "utf8");
    expect(source).not.toMatch(/from\s+["']@\//);
    expect(source).not.toMatch(/from\s+["'](react|remotion)/);
    expect(source).not.toMatch(/Date\.now|Math\.random|performance\.now|new Date|fetch\(/);
    expect(source).toMatch(/from\s+["']\.\/donnees["']/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("le composant : aucun alias @/, aucune horloge Remotion, aucune couleur en dur", () => {
    const source = readFileSync("studio-rendu/compositions/commune/logos/RevelationLogo.tsx", "utf8");
    expect(source).not.toMatch(/from\s+["']@\//);
    expect(source).not.toMatch(/useCurrentFrame|useVideoConfig|Date\.now|Math\.random|performance\.now|new Date|fetch\(/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    expect(source).toContain("src/briques/motion/logos-marques/revelation");
  });
});
