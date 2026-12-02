/**
 * FICHE 04 — placement des portées (« où poser chaque portée, en 9:16 ET en 16:9 »).
 *
 * Tests directs : les 4 ratios × les 5 portées, la moitié haute hors visage en 9:16, 4:5 et 1:1, la bande latérale
 * du visage en 16:9 (visage décalé à gauche puis à droite), les sous-titres hauts, les deux interdits (jamais de
 * recouvrement du visage ni de la bande des sous-titres), la zone sûre du ratio, les options illisibles (aucune
 * exception), le déterminisme et la pureté du fichier (aucun réseau, aucune horloge, aucun `Math.random`).
 *
 * La bande des sous-titres des attentes est calculée par la source (`bandeSousTitres` du plan de scènes), pas par le
 * module testé : le placement est jugé contre la bande réelle, pas contre son propre calcul.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DIMENSIONS_FACECAM } from "@/briques/formats-facecam/ratios";
import { bandeSousTitres } from "@/briques/plan-scenes-generateurs/dessin-facecam";
import { ZONE_VISAGE, type Rectangle } from "@/briques/plan-scenes/zones";
import type { PorteeEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import {
  bandeSousTitresPct,
  COTE_MIN_PCT,
  MOITIE_HAUTE_PCT,
  placer,
  PORTEES_PLEIN_CADRE,
  PORTEES_SANS_RECTANGLE,
  zoneSurePct,
} from "@/briques/rythme-video/placement";

/* --- Fabriques de test ----------------------------------------------------------------------------------------- */

const RATIOS: readonly RatioEffet[] = ["9:16", "4:5", "1:1", "16:9"];
const PORTEES: readonly PorteeEffet[] = ["coupe", "camera", "calque", "plein-cadre", "enveloppe-video"];
/** Les trois formats verticaux : un calque s'y pose dans la moitié haute. */
const VERTICAUX: readonly RatioEffet[] = ["9:16", "4:5", "1:1"];

/** Recouvrement strict (deux rectangles qui se touchent bord à bord ne se recouvrent pas). */
const seRecouvrent = (a: Rectangle, b: Rectangle): boolean =>
  a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;

/** `a` tient-il entièrement dans `b` ? */
const dedans = (a: Rectangle, b: Rectangle): boolean =>
  a.x >= b.x && a.y >= b.y && a.x + a.largeur <= b.x + b.largeur && a.y + a.hauteur <= b.y + b.hauteur;

/** La bande des sous-titres telle que la source la calcule, en % du cadre (pleine largeur). */
function bande(ratio: RatioEffet, centrePct?: number): Rectangle {
  return bandeSousTitres(ratio, { ...DIMENSIONS_FACECAM[ratio], fps: 25 }, centrePct);
}

/** Un calque posé, ou l'échec du test s'il n'y en a pas. */
function calqueDe(portee: PorteeEffet, ratio: RatioEffet, options?: Parameters<typeof placer>[2]): Rectangle {
  const r = placer(portee, ratio, options);
  expect(r).not.toBeNull();
  return r as Rectangle;
}

/* --- Les 4 ratios × les 5 portées ------------------------------------------------------------------------------ */

describe("les 4 ratios et les 5 portées", () => {
  for (const ratio of RATIOS) {
    for (const portee of PORTEES) {
      it(`${ratio} × ${portee}`, () => {
        const r = placer(portee, ratio);
        if (PORTEES_SANS_RECTANGLE.includes(portee)) {
          expect(r).toBeNull();
          return;
        }
        const zone = zoneSurePct(ratio);
        if (PORTEES_PLEIN_CADRE.includes(portee)) {
          expect(r).toEqual(zone);
          return;
        }
        expect(r).not.toBeNull();
        const calque = r as Rectangle;
        expect(dedans(calque, zone)).toBe(true);
        expect(seRecouvrent(calque, ZONE_VISAGE)).toBe(false);
        expect(seRecouvrent(calque, bande(ratio))).toBe(false);
        expect(calque.largeur).toBeGreaterThanOrEqual(COTE_MIN_PCT);
        expect(calque.hauteur).toBeGreaterThanOrEqual(COTE_MIN_PCT);
      });
    }
  }
});

describe("« coupe » et « camera » n'ont pas de rectangle", () => {
  it("les deux portées rendent null, dans les quatre ratios", () => {
    for (const ratio of RATIOS) {
      expect(placer("coupe", ratio)).toBeNull();
      expect(placer("camera", ratio)).toBeNull();
    }
  });

  it("« coupe » et « camera » ne dépendent ni du visage ni des sous-titres", () => {
    const options = { visage: { x: 0, y: 0, largeur: 100, hauteur: 100 }, sousTitresCentrePct: 20 };
    for (const ratio of RATIOS) {
      expect(placer("coupe", ratio, options)).toBeNull();
      expect(placer("camera", ratio, options)).toBeNull();
    }
  });
});

/* --- La zone sûre de chaque ratio ------------------------------------------------------------------------------ */

describe("la zone sûre du ratio", () => {
  it("est celle du face caméra, en % (fractions × 100)", () => {
    expect(zoneSurePct("9:16")).toEqual({ x: 7, y: 14, largeur: 75, hauteur: 56 });
    expect(zoneSurePct("4:5")).toEqual({ x: 6, y: 6, largeur: 88, hauteur: 82 });
    expect(zoneSurePct("1:1")).toEqual({ x: 6, y: 6, largeur: 88, hauteur: 82 });
    expect(zoneSurePct("16:9")).toEqual({ x: 5, y: 6, largeur: 90, hauteur: 82 });
  });

  it("« plein-cadre » et « enveloppe-video » rendent la zone sûre entière, ratio par ratio", () => {
    for (const ratio of RATIOS) {
      expect(placer("plein-cadre", ratio)).toEqual(zoneSurePct(ratio));
      expect(placer("enveloppe-video", ratio)).toEqual(zoneSurePct(ratio));
    }
  });

  it("ces deux portées recouvrent le cadre même quand le visage le remplit : ce ne sont pas des calques", () => {
    const visage = { x: 0, y: 0, largeur: 100, hauteur: 100 };
    expect(placer("plein-cadre", "9:16", { visage })).toEqual(zoneSurePct("9:16"));
    expect(placer("enveloppe-video", "16:9", { visage })).toEqual(zoneSurePct("16:9"));
  });
});

/* --- Les deux formats d'image ---------------------------------------------------------------------------------- */

describe("1080×1920 (9:16) et 1920×1080 (16:9)", () => {
  it("les deux formats sont bien ceux-là", () => {
    expect(DIMENSIONS_FACECAM["9:16"]).toEqual({ largeur: 1080, hauteur: 1920 });
    expect(DIMENSIONS_FACECAM["16:9"]).toEqual({ largeur: 1920, hauteur: 1080 });
  });

  it("le calque, donné en %, tombe dans les pixels du cadre dans les deux formats", () => {
    for (const ratio of ["9:16", "16:9"] as const) {
      const { largeur: W, hauteur: H } = DIMENSIONS_FACECAM[ratio];
      const calque = calqueDe("calque", ratio);
      const px = { x: (calque.x / 100) * W, y: (calque.y / 100) * H, largeur: (calque.largeur / 100) * W, hauteur: (calque.hauteur / 100) * H };
      expect(px.x).toBeGreaterThanOrEqual(0);
      expect(px.y).toBeGreaterThanOrEqual(0);
      expect(px.x + px.largeur).toBeLessThanOrEqual(W);
      expect(px.y + px.hauteur).toBeLessThanOrEqual(H);
      expect(px.largeur).toBeGreaterThan(0);
      expect(px.hauteur).toBeGreaterThan(0);
    }
  });

  it("le même rectangle sert les deux formats : le placement ne dépend que du ratio", () => {
    for (const ratio of RATIOS) {
      expect(placer("calque", ratio)).toEqual(placer("calque", ratio, { visage: undefined, sousTitresCentrePct: undefined }));
    }
  });
});

/* --- Où tombe un calque ---------------------------------------------------------------------------------------- */

describe("un calque, ratio par ratio", () => {
  it("9:16 : la bande gauche du visage, dans la moitié haute", () => {
    expect(placer("calque", "9:16")).toEqual({ x: 7, y: 14, largeur: 15, hauteur: 36 });
  });

  it("4:5 : la bande au-dessus du visage, dans la moitié haute", () => {
    expect(placer("calque", "4:5")).toEqual({ x: 6, y: 6, largeur: 88, hauteur: 8 });
  });

  it("1:1 : la bande au-dessus du visage, dans la moitié haute", () => {
    expect(placer("calque", "1:1")).toEqual({ x: 6, y: 6, largeur: 88, hauteur: 8 });
  });

  it("16:9 : la bande gauche du visage, au-dessus des sous-titres", () => {
    expect(placer("calque", "16:9")).toEqual({ x: 5, y: 6, largeur: 17, hauteur: 50.23 });
  });

  it("9:16, 4:5 et 1:1 : le calque ne dépasse jamais la moitié haute", () => {
    for (const ratio of VERTICAUX) {
      const calque = calqueDe("calque", ratio);
      expect(calque.y).toBeGreaterThanOrEqual(0);
      expect(calque.y + calque.hauteur).toBeLessThanOrEqual(MOITIE_HAUTE_PCT);
    }
  });

  it("16:9 : le calque est la bande latérale, pas la moitié haute", () => {
    const calque = calqueDe("calque", "16:9");
    expect(calque.y + calque.hauteur).toBeGreaterThan(MOITIE_HAUTE_PCT);
    expect(calque.x + calque.largeur).toBeLessThanOrEqual(ZONE_VISAGE.x);
  });

  it("le calque est déterministe : deux appels identiques rendent le même rectangle", () => {
    for (const ratio of RATIOS) {
      expect(placer("calque", ratio)).toEqual(placer("calque", ratio));
      expect(placer("calque", ratio, { sousTitresCentrePct: 30 })).toEqual(placer("calque", ratio, { sousTitresCentrePct: 30 }));
    }
  });
});

/* --- 16:9 : la bande la plus large du visage ------------------------------------------------------------------- */

describe("16:9, visage décalé", () => {
  it("visage à gauche : la bande de droite est la plus large, le calque s'y pose", () => {
    const visage = { x: 4, y: 14, largeur: 40, hauteur: 42 };
    const calque = calqueDe("calque", "16:9", { visage });
    expect(calque.x).toBeGreaterThanOrEqual(visage.x + visage.largeur);
    expect(calque.x + calque.largeur).toBeLessThanOrEqual(zoneSurePct("16:9").x + zoneSurePct("16:9").largeur);
    expect(calque.largeur).toBe(51);
  });

  it("visage à droite : la bande de gauche est la plus large, le calque s'y pose", () => {
    const visage = { x: 56, y: 14, largeur: 40, hauteur: 42 };
    const calque = calqueDe("calque", "16:9", { visage });
    expect(calque.x + calque.largeur).toBeLessThanOrEqual(visage.x);
    expect(calque.x).toBeGreaterThanOrEqual(zoneSurePct("16:9").x);
    expect(calque.largeur).toBe(51);
  });

  it("visage au centre : les deux bandes sont égales, la gauche est retenue", () => {
    expect(placer("calque", "16:9", { visage: { x: 22, y: 14, largeur: 56, hauteur: 42 } })).toEqual(placer("calque", "16:9"));
  });

  it("visage large : plus aucune bande, donc aucune place", () => {
    expect(placer("calque", "16:9", { visage: { x: 0, y: 0, largeur: 100, hauteur: 100 } })).toBeNull();
  });
});

/* --- Sous-titres hauts ----------------------------------------------------------------------------------------- */

describe("sous-titres hauts (centre à 20 %)", () => {
  for (const ratio of RATIOS) {
    it(`${ratio} : le calque ne recouvre jamais la bande`, () => {
      const calque = calqueDe("calque", ratio, { sousTitresCentrePct: 20 });
      expect(seRecouvrent(calque, bande(ratio, 20))).toBe(false);
      expect(seRecouvrent(calque, ZONE_VISAGE)).toBe(false);
      expect(dedans(calque, zoneSurePct(ratio))).toBe(true);
    });
  }

  it("16:9 : le calque passe sous la bande, il la descend au lieu de la traverser", () => {
    const calque = calqueDe("calque", "16:9", { sousTitresCentrePct: 20 });
    expect(calque.y).toBeGreaterThanOrEqual(bande("16:9", 20).y + bande("16:9", 20).hauteur);
  });

  it("9:16 : le calque passe sous la bande, dans la moitié haute", () => {
    const calque = calqueDe("calque", "9:16", { sousTitresCentrePct: 20 });
    expect(calque.y).toBeGreaterThanOrEqual(bande("9:16", 20).y + bande("9:16", 20).hauteur);
    expect(calque.y + calque.hauteur).toBeLessThanOrEqual(MOITIE_HAUTE_PCT);
  });

  it("4:5 et 1:1 : la bande haute ne change rien, le calque est au-dessus du visage", () => {
    for (const ratio of ["4:5", "1:1"] as const) {
      expect(placer("calque", ratio, { sousTitresCentrePct: 20 })).toEqual(placer("calque", ratio));
    }
  });

  it("le centre donné est bien celui employé : une bande plus basse déplace le calque 16:9", () => {
    const haut = calqueDe("calque", "16:9", { sousTitresCentrePct: 20 });
    const bas = calqueDe("calque", "16:9", { sousTitresCentrePct: 62 });
    expect(bas.y).toBeLessThan(haut.y);
    expect(bandeSousTitresPct("16:9", 20)).toEqual(bande("16:9", 20));
    expect(bandeSousTitresPct("16:9", 62)).toEqual(bande("16:9", 62));
  });
});

/* --- Aucune place ---------------------------------------------------------------------------------------------- */

describe("aucune place", () => {
  it("un visage qui remplit le cadre ne laisse aucun calque", () => {
    const visage = { x: 0, y: 0, largeur: 100, hauteur: 100 };
    for (const ratio of RATIOS) expect(placer("calque", ratio, { visage })).toBeNull();
  });

  it("un visage qui remplit la moitié haute ne laisse aucun calque en 9:16", () => {
    expect(placer("calque", "9:16", { visage: { x: 0, y: 0, largeur: 100, hauteur: 60 } })).toBeNull();
  });
});

/* --- Jamais d'exception ---------------------------------------------------------------------------------------- */

describe("jamais d'exception", () => {
  it("une portée ou un ratio inconnus rendent null", () => {
    expect(placer("inconnue" as PorteeEffet, "9:16")).toBeNull();
    expect(placer("" as PorteeEffet, "9:16")).toBeNull();
    expect(placer("calque", "3:4" as RatioEffet)).toBeNull();
    expect(placer("calque", "" as RatioEffet)).toBeNull();
    expect(placer(undefined as unknown as PorteeEffet, undefined as unknown as RatioEffet)).toBeNull();
  });

  it("un visage illisible retombe sur la zone du studio", () => {
    const attendu = placer("calque", "9:16");
    const illisibles = [
      { x: Number.NaN, y: 14, largeur: 56, hauteur: 42 },
      { x: 22, y: 14, largeur: 0, hauteur: 42 },
      { x: 22, y: 14, largeur: -56, hauteur: 42 },
      { x: 22, y: 14, largeur: Number.POSITIVE_INFINITY, hauteur: 42 },
      { x: 22, y: 14, largeur: 56, hauteur: Number.NaN },
    ];
    for (const visage of illisibles) expect(placer("calque", "9:16", { visage })).toEqual(attendu);
    expect(placer("calque", "9:16", { visage: undefined })).toEqual(attendu);
  });

  it("un centre de sous-titres illisible retombe sur celui de la recette", () => {
    const attendu = placer("calque", "16:9");
    for (const centre of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(placer("calque", "16:9", { sousTitresCentrePct: centre })).toEqual(attendu);
    }
    expect(placer("calque", "16:9", {})).toEqual(attendu);
    expect(placer("calque", "16:9", undefined)).toEqual(attendu);
  });

  it("un centre hors du cadre ne fait pas sortir le calque de la zone sûre", () => {
    for (const centre of [-50, 0, 100, 150]) {
      const calque = placer("calque", "16:9", { sousTitresCentrePct: centre });
      if (calque) expect(dedans(calque, zoneSurePct("16:9"))).toBe(true);
    }
  });

  it("des options vides ou sans rapport ne changent rien", () => {
    const attendu = placer("calque", "4:5");
    expect(placer("calque", "4:5", {})).toEqual(attendu);
    expect(placer("calque", "4:5", { autre: 12 } as never)).toEqual(attendu);
  });

  it("des options absentes ou nulles ne lèvent rien", () => {
    const attendu = placer("calque", "9:16");
    expect(placer("calque", "9:16", undefined)).toEqual(attendu);
    expect(placer("calque", "9:16", null as never)).toEqual(attendu);
    expect(placer("plein-cadre", "9:16", null as never)).toEqual(zoneSurePct("9:16"));
  });
});

/* --- Le calque ne recouvre jamais le visage ni les sous-titres, quelles que soient les entrées ------------------ */

describe("les deux interdits, sur une grille d'entrées", () => {
  const visages: Rectangle[] = [
    ZONE_VISAGE,
    { x: 4, y: 14, largeur: 40, hauteur: 42 },
    { x: 56, y: 14, largeur: 40, hauteur: 42 },
    { x: 30, y: 40, largeur: 40, hauteur: 40 },
    { x: 0, y: 0, largeur: 30, hauteur: 30 },
  ];

  it("aucun recouvrement, et toujours dans la zone sûre", () => {
    for (const ratio of RATIOS) {
      for (const visage of visages) {
        for (const centre of [10, 30, 62, 80]) {
          const calque = placer("calque", ratio, { visage, sousTitresCentrePct: centre });
          if (!calque) continue;
          expect(dedans(calque, zoneSurePct(ratio))).toBe(true);
          expect(seRecouvrent(calque, visage)).toBe(false);
          expect(seRecouvrent(calque, bande(ratio, centre))).toBe(false);
          expect(calque.largeur).toBeGreaterThanOrEqual(COTE_MIN_PCT);
          expect(calque.hauteur).toBeGreaterThanOrEqual(COTE_MIN_PCT);
        }
      }
    }
  });
});

/* --- Les deux bornes du module --------------------------------------------------------------------------------- */

describe("les bornes du placement", () => {
  it("la moitié haute vaut 50 % et le côté minimal 5 %", () => {
    expect(MOITIE_HAUTE_PCT).toBe(50);
    expect(COTE_MIN_PCT).toBe(5);
  });

  it("9:16 : une place de 5 % de large est encore une place, la plus petite admise", () => {
    // Le visage laisse un seul morceau : 5 % de large sur 36 % de haut (de 7 à 12 % en x, la moitié haute en y).
    expect(placer("calque", "9:16", { visage: { x: 12, y: 14, largeur: 70, hauteur: 42 } })).toEqual({ x: 7, y: 14, largeur: 5, hauteur: 36 });
  });

  it("9:16 : une place de 4,5 % de large n'en est plus une, donc aucune place", () => {
    expect(placer("calque", "9:16", { visage: { x: 11.5, y: 14, largeur: 70.5, hauteur: 42 } })).toBeNull();
  });
});

/* --- Un morceau qui recouvre les deux obstacles à la fois ------------------------------------------------------ */

describe("un morceau libre qui recouvre le visage ET les sous-titres", () => {
  it("9:16 : la bande haute coupe ce que le visage a laissé, en deux temps", () => {
    // Visage sur toute la hauteur de l'aire (x 7-37) : il ne reste que la bande de droite (x 37-82, y 14-50), que la
    // bande des sous-titres (y 28,17-31,83) recoupe à son tour. Le morceau rendu est celui du bas, le plus grand.
    const calque = calqueDe("calque", "9:16", { visage: { x: 7, y: 14, largeur: 30, hauteur: 36 }, sousTitresCentrePct: 30 });
    expect(calque).toEqual({ x: 37, y: 31.83, largeur: 45, hauteur: 18.17 });
    expect(seRecouvrent(calque, { x: 7, y: 14, largeur: 30, hauteur: 36 })).toBe(false);
    expect(seRecouvrent(calque, bande("9:16", 30))).toBe(false);
  });
});

/* --- Un centre de sous-titres hors du cadre -------------------------------------------------------------------- */

describe("un centre de sous-titres hors du cadre est ramené dans le cadre", () => {
  it("la bande est bornée : 0 en haut, 100 en bas, quelle que soit la demande", () => {
    for (const ratio of RATIOS) {
      const haut = bande(ratio, -50);
      const bas = bande(ratio, 150);
      expect(haut.y).toBeLessThan(0);
      expect(bas.y).toBeGreaterThan(100);
      expect(bandeSousTitresPct(ratio, -50)).toEqual({ x: 0, y: 0, largeur: 100, hauteur: haut.hauteur });
      expect(bandeSousTitresPct(ratio, 150)).toEqual({ x: 0, y: 100, largeur: 100, hauteur: 0 });
    }
  });

  it("16:9 : la bande ramenée en haut rogne le haut du calque au lieu d'être ignorée", () => {
    expect(placer("calque", "16:9", { sousTitresCentrePct: -50 })).toEqual({ x: 5, y: 11.53, largeur: 17, hauteur: 76.47 });
    expect(placer("calque", "16:9", { sousTitresCentrePct: 150 })).toEqual({ x: 5, y: 6, largeur: 17, hauteur: 82 });
  });

  it("1:1 : la bande ramenée en haut rogne le haut du calque au lieu d'être ignorée", () => {
    expect(placer("calque", "1:1", { sousTitresCentrePct: -50 })).toEqual({ x: 6, y: 6.49, largeur: 16, hauteur: 43.51 });
    expect(placer("calque", "1:1", { sousTitresCentrePct: 150 })).toEqual({ x: 6, y: 6, largeur: 88, hauteur: 8 });
  });

  it("9:16 et 4:5 : la bande ramenée en haut reste au-dessus du calque, qui ne bouge pas", () => {
    expect(placer("calque", "9:16", { sousTitresCentrePct: -50 })).toEqual({ x: 7, y: 14, largeur: 15, hauteur: 36 });
    expect(placer("calque", "4:5", { sousTitresCentrePct: -50 })).toEqual({ x: 6, y: 6, largeur: 88, hauteur: 8 });
    expect(placer("calque", "9:16", { sousTitresCentrePct: 150 })).toEqual({ x: 7, y: 14, largeur: 15, hauteur: 36 });
    expect(placer("calque", "4:5", { sousTitresCentrePct: 150 })).toEqual({ x: 6, y: 6, largeur: 88, hauteur: 8 });
  });
});

/* --- Un visage à cheval sur le bord du cadre ------------------------------------------------------------------- */

describe("un visage à cheval sur le bord du cadre", () => {
  const deborde = { x: -20, y: -20, largeur: 140, hauteur: 140 };
  const coin = { x: 90, y: 80, largeur: 40, hauteur: 40 };

  it("un visage qui déborde des quatre côtés ne laisse aucune place, sans lever", () => {
    for (const ratio of RATIOS) expect(placer("calque", ratio, { visage: deborde })).toBeNull();
  });

  it("un visage qui déborde en bas à droite ne gêne pas : le calque reste dans la zone sûre", () => {
    const attendus: Record<RatioEffet, Rectangle> = {
      "9:16": { x: 7, y: 14, largeur: 75, hauteur: 36 },
      "4:5": { x: 6, y: 6, largeur: 88, hauteur: 44 },
      "1:1": { x: 6, y: 6, largeur: 88, hauteur: 44 },
      "16:9": { x: 5, y: 6, largeur: 85, hauteur: 50.23 },
    };
    for (const ratio of RATIOS) {
      const calque = calqueDe("calque", ratio, { visage: coin });
      expect(calque).toEqual(attendus[ratio]);
      expect(dedans(calque, zoneSurePct(ratio))).toBe(true);
      expect(seRecouvrent(calque, coin)).toBe(false);
    }
  });

  it("les deux visages à cheval ne font jamais recouvrir le visage ni sortir de la zone sûre", () => {
    for (const visage of [deborde, coin]) {
      for (const ratio of RATIOS) {
        const calque = placer("calque", ratio, { visage });
        if (!calque) continue;
        expect(dedans(calque, zoneSurePct(ratio))).toBe(true);
        expect(seRecouvrent(calque, visage)).toBe(false);
        expect(calque.largeur).toBeGreaterThanOrEqual(COTE_MIN_PCT);
        expect(calque.hauteur).toBeGreaterThanOrEqual(COTE_MIN_PCT);
      }
    }
  });
});

/* --- Pureté du fichier ----------------------------------------------------------------------------------------- */

describe("pureté du fichier", () => {
  const source = readFileSync(new URL("../../../src/briques/rythme-video/placement.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun Math.random", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("aucun import relatif : les alias `@/` sont seuls employés", () => {
    const imports = source.match(/^import .*$/gm) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const ligne of imports) expect(ligne).not.toMatch(/from "\./);
  });

  it("ne lève jamais : aucun `throw` dans le module", () => {
    expect(source).not.toMatch(/\bthrow\b/);
  });
});
