/**
 * FICHE 15 (effets V4) — téléphone 3D : inclinaison, bascule, suite, pile + cadre vertical sombre.
 *
 * Tests de la pièce PURE (aucun React) : chaque mode, bornes de `n`, angles plafonnés, retour à 0° à la fin,
 * zone sûre en 9:16 (1080×1920) et 16:9 (1920×1080), durées courte et longue, déterminisme. Gardes statiques sur
 * les deux compositions neuves, PLUS un rendu réel (remotion simulé, chemin CALCULÉ : le tsc racine ne suit pas
 * `studio-rendu`) pour vérifier ce qui est réellement posé : ratio du cadre, fond `PALETTE.noir` et vidéo muette.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type CSSProperties, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  BASCULE_MAX_DEG,
  DUREE_TELEPHONE_3D_SEC,
  ECART_TELEPHONES_SEC,
  INCLINAISON_MAX_DEG,
  PILE_DECALAGE_PCT,
  TELEPHONE_3D_ACTIF,
  TELEPHONES_MAX,
  TELEPHONES_MIN,
  telephoneAuTemps,
  type EtatTelephone3D,
  type ModeTelephone3D,
  type OptionsTelephone3D,
} from "../../../src/briques/motion/ecrans-couverture/telephone-3d";
import { geometrieCarteVideo, type RatioVideoCarte } from "../../../src/briques/motion/ecrans-couverture/carte-video";
import { geometrieTelephoneRecadre } from "../../../src/briques/motion/ecrans-couverture/ecrans-composes";
import { PALETTE } from "../../../src/briques/charte/axion-2026";

const MODES: ModeTelephone3D[] = ["incline", "bascule", "suite", "pile"];

type R = { x: number; y: number; w: number; h: number };
const CADRES: [number, number][] = [
  [1080, 1920],
  [1920, 1080],
];

/** Zone sûre commune aux pièces de couverture : marges de 6 %. */
const dansZoneSure = (r: R, L: number, H: number): boolean =>
  r.x >= 0.06 * L - 1e-6 && r.y >= 0.06 * H - 1e-6 && r.x + r.w <= 0.94 * L + 1e-6 && r.y + r.h <= 0.94 * H + 1e-6;

/** Plafond attendu, par mode. */
const plafond = (mode: ModeTelephone3D): number => (mode === "bascule" ? BASCULE_MAX_DEG : INCLINAISON_MAX_DEG);

const etatsFinis = (e: EtatTelephone3D): boolean =>
  Number.isFinite(e.rotateX) &&
  Number.isFinite(e.rotateY) &&
  Number.isFinite(e.rotateZ) &&
  Number.isFinite(e.echelle) &&
  Number.isFinite(e.txPct) &&
  Number.isFinite(e.tyPct) &&
  Number.isFinite(e.opacite);

/* ---------------------------------------------------------------------------------------------------------- */
/* Harnais de rendu : remotion simulé, composants chargés par un chemin CALCULÉ (tsc racine ne suit pas      */
/* studio-rendu). Les valeurs posées (style, attributs, props vidéo) sont ainsi exécutées, pas seulement lues. */
/* ---------------------------------------------------------------------------------------------------------- */

type ConfigToile = { image: number; fps: number; width: number; height: number };
let etat: ConfigToile = { image: 0, fps: 30, width: 1080, height: 1920 };

vi.mock("remotion", () => ({
  useCurrentFrame: () => etat.image,
  useVideoConfig: () => ({ fps: etat.fps, width: etat.width, height: etat.height, durationInFrames: 100 }),
  AbsoluteFill: ({ style, children }: { style?: CSSProperties; children?: ReactNode }) =>
    createElement("div", { style }, children),
  OffthreadVideo: ({ src, muted, style }: { src?: string; muted?: boolean; style?: CSSProperties }) =>
    createElement("video", { src, muted, style }),
}));

type ComposantRemotion = (p: Record<string, unknown>) => ReactNode;
let CadreVerticalSombre: ComposantRemotion;
let TelephoneTroisD: ComposantRemotion;
let ratioDuCadre: (largeur: number, hauteur: number) => RatioVideoCarte;

const DOSSIER_COMPOSITIONS = ["..", "..", "..", "studio-rendu", "compositions", "commune", "ecrans-couverture"];

beforeAll(async () => {
  const cadre = (await import(/* @vite-ignore */ [...DOSSIER_COMPOSITIONS, "CadreVerticalSombre"].join("/"))) as {
    CadreVerticalSombre: ComposantRemotion;
    ratioDuCadre: (largeur: number, hauteur: number) => RatioVideoCarte;
  };
  CadreVerticalSombre = cadre.CadreVerticalSombre;
  ratioDuCadre = cadre.ratioDuCadre;
  const telephone = (await import(/* @vite-ignore */ [...DOSSIER_COMPOSITIONS, "TelephoneTroisD"].join("/"))) as {
    TelephoneTroisD: ComposantRemotion;
  };
  TelephoneTroisD = telephone.TelephoneTroisD;
});

/** Premier tag `<div>` du rendu : la toile `AbsoluteFill`. */
const premiereBalise = (html: string): string => /^<div[^>]*>/.exec(html)?.[0] ?? "";

/** Tag portant un attribut donné (ordre des attributs indifférent). */
const baliseAvec = (html: string, attribut: string): string =>
  new RegExp(`<div[^>]*\\b${attribut}\\b[^>]*>`).exec(html)?.[0] ?? "";

/** Valeur d'un attribut `style="..."` dans une balise. */
const styleDe = (balise: string): string => /style="([^"]*)"/.exec(balise)?.[1] ?? "";

/** Valeur numérique d'une propriété CSS (px éventuels). */
const nombreCss = (style: string, propriete: string): number => {
  const m = new RegExp(`(?:^|;)${propriete}:(-?[0-9.]+)(?:px)?`).exec(style);
  return m ? Number(m[1]) : Number.NaN;
};

/* ---------------------------------------------------------------------------------------------------------- */
/* Interrupteur et bornes de la fiche                                                                          */
/* ---------------------------------------------------------------------------------------------------------- */

describe("interrupteur et bornes de la fiche", () => {
  it("le téléphone 3D est ÉTEINT par défaut", () => {
    expect(TELEPHONE_3D_ACTIF).toBe(false);
  });

  it("les plafonds sont ceux de la fiche (bascule 35°, inclinaison 20°, pile 6 %, 1 à 3 téléphones)", () => {
    expect(BASCULE_MAX_DEG).toBe(35);
    expect(INCLINAISON_MAX_DEG).toBe(20);
    expect(PILE_DECALAGE_PCT).toBe(6);
    expect(TELEPHONES_MIN).toBe(1);
    expect(TELEPHONES_MAX).toBe(3);
  });

  it("la durée de l'effet vaut 1,2 s (≤ 2 s) et n'est pas une simple borne ouverte", () => {
    expect(DUREE_TELEPHONE_3D_SEC).toBe(1.2);
    expect(DUREE_TELEPHONE_3D_SEC).toBeLessThanOrEqual(2);
    expect(DUREE_TELEPHONE_3D_SEC).toBeGreaterThan(0);
    // Juste avant la fin l'angle n'est pas encore nul ; exactement à la fin il l'est : la constante est bien lue.
    const debut = 0.5;
    const avant = telephoneAuTemps(debut + DUREE_TELEPHONE_3D_SEC - 0.01, { mode: "incline", n: 1, debut }) as EtatTelephone3D[];
    expect(avant[0].rotateX).toBeGreaterThan(0);
    const fin = telephoneAuTemps(debut + DUREE_TELEPHONE_3D_SEC, { mode: "incline", n: 1, debut }) as EtatTelephone3D[];
    expect(fin[0].rotateX).toBe(0);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Chaque mode, chaque nombre de téléphones                                                                    */
/* ---------------------------------------------------------------------------------------------------------- */

describe("chaque mode, n de 1 à 3", () => {
  for (const mode of MODES) {
    for (const n of [1, 2, 3]) {
      it(`${mode}, n = ${n} : ${n} état(s) fini(s), borné(s) et dessinable(s)`, () => {
        const etats = telephoneAuTemps(0.35, { mode, n, debut: 0 });
        expect(etats).not.toBeNull();
        expect(etats).toHaveLength(n);
        for (const e of etats as EtatTelephone3D[]) {
          expect(etatsFinis(e)).toBe(true);
          expect(e.echelle).toBeGreaterThanOrEqual(0.94 - 1e-9);
          expect(e.echelle).toBeLessThanOrEqual(1 + 1e-9);
          expect(e.opacite).toBeGreaterThanOrEqual(0);
          expect(e.opacite).toBeLessThanOrEqual(1);
          expect(Math.abs(e.rotateX)).toBeLessThanOrEqual(plafond(mode) + 1e-9);
          expect(Math.abs(e.rotateY)).toBeLessThanOrEqual(plafond(mode) + 1e-9);
          expect(Math.abs(e.rotateZ)).toBeLessThanOrEqual(plafond(mode) + 1e-9);
        }
      });
    }
  }
});

/* ---------------------------------------------------------------------------------------------------------- */
/* n hors bornes → null                                                                                        */
/* ---------------------------------------------------------------------------------------------------------- */

describe("n hors bornes", () => {
  it("0, 4, négatif, non entier ou non fini : null", () => {
    for (const n of [0, 4, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const mode of MODES) {
        expect(telephoneAuTemps(0, { mode, n, debut: 0 })).toBeNull();
      }
    }
  });

  it("les trois valeurs permises rendent bien un tableau", () => {
    for (const n of [1, 2, 3]) {
      expect(telephoneAuTemps(0, { mode: "incline", n, debut: 0 })).toHaveLength(n);
    }
  });

  it("un mode inconnu rend null", () => {
    const options = { mode: "inconnu" as unknown as ModeTelephone3D, n: 2, debut: 0 };
    expect(telephoneAuTemps(0, options)).toBeNull();
  });

  it("une option absente, nulle, tableau ou primitive rend null sans lever", () => {
    // Le garde d'entrée est explicite dans la brique : on l'exerce réellement.
    const cas = [null, undefined, [], 0, "incline"] as unknown as OptionsTelephone3D[];
    for (const options of cas) {
      expect(() => telephoneAuTemps(0, options)).not.toThrow();
      expect(telephoneAuTemps(0, options)).toBeNull();
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Avant le début et retour à 0° à la fin                                                                      */
/* ---------------------------------------------------------------------------------------------------------- */

describe("avant le début et fin de l'effet", () => {
  it("avant debut : invisibles, droits, à l'échelle de départ", () => {
    for (const mode of MODES) {
      const etats = telephoneAuTemps(1 - 0.01, { mode, n: 3, debut: 1 }) as EtatTelephone3D[];
      expect(etats).toHaveLength(3);
      for (const e of etats) expect(e).toEqual({ rotateX: 0, rotateY: 0, rotateZ: 0, echelle: 0.94, txPct: 0, tyPct: 0, opacite: 0 });
    }
  });

  it("à debut + durée, tous les angles valent exactement 0° (chaque mode, n = 1 à 3)", () => {
    const fin = 2 + DUREE_TELEPHONE_3D_SEC;
    for (const mode of MODES) {
      for (const n of [1, 2, 3]) {
        const etats = telephoneAuTemps(fin, { mode, n, debut: 2 }) as EtatTelephone3D[];
        expect(etats).toHaveLength(n);
        for (const e of etats) {
          expect(e.rotateX).toBe(0);
          expect(e.rotateY).toBe(0);
          expect(e.rotateZ).toBe(0);
        }
      }
    }
  });

  it("après la fin, l'état ne bouge plus (durée longue)", () => {
    for (const mode of MODES) {
      const a = telephoneAuTemps(2 + DUREE_TELEPHONE_3D_SEC, { mode, n: 3, debut: 2 });
      const b = telephoneAuTemps(90, { mode, n: 3, debut: 2 });
      expect(b).toEqual(a);
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Angles bornés dans le temps                                                                                 */
/* ---------------------------------------------------------------------------------------------------------- */

describe("angles bornés", () => {
  it("inclinaison ≤ 20° et bascule ≤ 35° à tout instant", () => {
    for (const mode of MODES) {
      for (const n of [1, 2, 3]) {
        for (let t = -0.5; t <= 2.5; t += 0.02) {
          const etats = telephoneAuTemps(t, { mode, n, debut: 0.5 }) as EtatTelephone3D[];
          for (const e of etats) {
            expect(Math.abs(e.rotateX)).toBeLessThanOrEqual(plafond(mode) + 1e-9);
            expect(Math.abs(e.rotateY)).toBeLessThanOrEqual(plafond(mode) + 1e-9);
            expect(Math.abs(e.rotateZ)).toBeLessThanOrEqual(plafond(mode) + 1e-9);
          }
        }
      }
    }
  });

  it("inclinaison : part de 20° et redescend à 0° (n = 1)", () => {
    const debut = telephoneAuTemps(0.5, { mode: "incline", n: 1, debut: 0.5 }) as EtatTelephone3D[];
    expect(debut[0].rotateX).toBe(INCLINAISON_MAX_DEG);
    const milieu = telephoneAuTemps(0.5 + DUREE_TELEPHONE_3D_SEC / 2, { mode: "incline", n: 1, debut: 0.5 }) as EtatTelephone3D[];
    expect(milieu[0].rotateX).toBeCloseTo(INCLINAISON_MAX_DEG / 2, 6);
    let prec = Infinity;
    for (let t = 0.5; t <= 0.5 + DUREE_TELEPHONE_3D_SEC + 0.05; t += 0.02) {
      const e = (telephoneAuTemps(t, { mode: "incline", n: 1, debut: 0.5 }) as EtatTelephone3D[])[0];
      expect(e.rotateX).toBeLessThanOrEqual(prec + 1e-9);
      prec = e.rotateX;
    }
  });

  it("inclinaison : amplitudes Y et Z exactes par rang (n = 3), puis décroissance", () => {
    // sensDuRang(0, 3) = −1, (1, 3) = 0, (2, 3) = +1 : les deux axes latéraux se répartissent.
    const debut = telephoneAuTemps(0.5, { mode: "incline", n: 3, debut: 0.5 }) as EtatTelephone3D[];
    expect(debut.map((e) => e.rotateX)).toEqual([20, 20, 20]);
    expect(debut.map((e) => e.rotateY)).toEqual([-12, 0, 12]);
    expect(debut.map((e) => e.rotateZ)).toEqual([-3, 0, 3]);

    const milieu = telephoneAuTemps(0.5 + DUREE_TELEPHONE_3D_SEC / 2, { mode: "incline", n: 3, debut: 0.5 }) as EtatTelephone3D[];
    expect(milieu.map((e) => e.rotateY)).toEqual([-6, 0, 6]);
    expect(milieu.map((e) => e.rotateZ)).toEqual([-1.5, 0, 1.5]);

    let precY = Math.abs(debut[0].rotateY);
    let precZ = Math.abs(debut[0].rotateZ);
    for (let t = 0.5; t <= 0.5 + DUREE_TELEPHONE_3D_SEC + 0.05; t += 0.05) {
      const e = (telephoneAuTemps(t, { mode: "incline", n: 3, debut: 0.5 }) as EtatTelephone3D[])[0];
      expect(Math.abs(e.rotateY)).toBeLessThanOrEqual(precY + 1e-9);
      expect(Math.abs(e.rotateZ)).toBeLessThanOrEqual(precZ + 1e-9);
      precY = Math.abs(e.rotateY);
      precZ = Math.abs(e.rotateZ);
    }
    expect(precY).toBe(0);
    expect(precZ).toBe(0);
  });

  it("bascule : monte jusqu'à 35° puis revient à 0°", () => {
    const debut = 0.5;
    let max = 0;
    for (let t = debut; t <= debut + DUREE_TELEPHONE_3D_SEC; t += 0.01) {
      max = Math.max(max, Math.abs((telephoneAuTemps(t, { mode: "bascule", n: 1, debut }) as EtatTelephone3D[])[0].rotateX));
    }
    expect(max).toBeGreaterThan(30);
    expect(max).toBeLessThanOrEqual(BASCULE_MAX_DEG + 1e-9);
    const fin = (telephoneAuTemps(debut + DUREE_TELEPHONE_3D_SEC, { mode: "bascule", n: 1, debut }) as EtatTelephone3D[])[0];
    expect(fin.rotateX).toBe(0);
  });

  it("bascule : pic exact à +35° / −35° au milieu, puis exactement 0° à la fin (n = 2)", () => {
    const debut = 0.5;
    const pic = telephoneAuTemps(debut + DUREE_TELEPHONE_3D_SEC / 2, { mode: "bascule", n: 2, debut }) as EtatTelephone3D[];
    // La bascule alterne le sens : le premier part vers +35°, le second vers −35°.
    expect(pic[0].rotateX).toBe(BASCULE_MAX_DEG);
    expect(pic[1].rotateX).toBe(-BASCULE_MAX_DEG);
    // L'axe Y suit la même bosse, atténuée et de sens opposé (20 × 0,4 = 8°).
    expect(pic[0].rotateY).toBe(-8);
    expect(pic[1].rotateY).toBe(8);

    const fin = telephoneAuTemps(debut + DUREE_TELEPHONE_3D_SEC, { mode: "bascule", n: 2, debut }) as EtatTelephone3D[];
    expect(fin[0].rotateX).toBe(0);
    expect(fin[0].rotateY).toBe(0);
    expect(fin[1].rotateX).toBe(0);
    expect(fin[1].rotateY).toBe(0);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Suite : le suivant chasse le précédent                                                                       */
/* ---------------------------------------------------------------------------------------------------------- */

describe("suite", () => {
  it("le suivant entre par la droite puis chasse le précédent vers la gauche (n = 2)", () => {
    const debut = 0;
    // Assez tôt : seul le premier est visible, sur la droite (il entre).
    const tot = telephoneAuTemps(0.1, { mode: "suite", n: 2, debut }) as EtatTelephone3D[];
    expect(tot[0].opacite).toBeGreaterThan(0);
    expect(tot[1].opacite).toBe(0);
    expect(tot[0].txPct).toBeGreaterThan(0);
    // Pendant l'entrée du second : le second est plus à droite et plus opaque que le premier.
    const milieu = telephoneAuTemps(0.5, { mode: "suite", n: 2, debut }) as EtatTelephone3D[];
    expect(milieu[1].txPct).toBeGreaterThan(milieu[0].txPct);
    expect(milieu[1].opacite).toBeGreaterThan(milieu[0].opacite);
    // À la fin : le précédent est chassé (opacité 0, à gauche), le dernier est en place.
    const fin = telephoneAuTemps(DUREE_TELEPHONE_3D_SEC, { mode: "suite", n: 2, debut }) as EtatTelephone3D[];
    expect(fin[0].opacite).toBe(0);
    expect(fin[0].txPct).toBe(-100);
    expect(fin[1].opacite).toBe(1);
    expect(fin[1].txPct).toBe(0);
  });

  it("n = 3 : le troisième chasse AUSSI le deuxième (i < n − 1, pas seulement i = 0)", () => {
    const debut = 0;
    const ecart = ECART_TELEPHONES_SEC;

    // Après l'entrée du deuxième : le premier est déjà poussé à gauche, le troisième n'a pas commencé.
    const apresDeux = telephoneAuTemps(2 * ecart, { mode: "suite", n: 3, debut }) as EtatTelephone3D[];
    expect(apresDeux[0].txPct).toBeLessThan(-90);
    expect(apresDeux[0].opacite).toBe(0);
    expect(apresDeux[2].txPct).toBe(100);
    expect(apresDeux[2].opacite).toBe(0);

    // Pendant que le troisième entre, le deuxième est chassé : c'est lui que la mutation i === 0 laisserait en place.
    const chasse = telephoneAuTemps(2 * ecart + ecart / 2, { mode: "suite", n: 3, debut }) as EtatTelephone3D[];
    expect(chasse[0].txPct).toBe(-100);
    expect(chasse[0].opacite).toBe(0);
    expect(chasse[1].txPct).toBeLessThan(-50);
    expect(chasse[1].opacite).toBeLessThan(0.5);
    expect(chasse[2].txPct).toBeGreaterThan(0);
    expect(chasse[2].opacite).toBeGreaterThan(0.5);

    // À la fin : les deux premiers sont à −100 % / opacité 0, le dernier est en place.
    const fin = telephoneAuTemps(DUREE_TELEPHONE_3D_SEC, { mode: "suite", n: 3, debut }) as EtatTelephone3D[];
    expect(fin[0].txPct).toBe(-100);
    expect(fin[0].opacite).toBe(0);
    expect(fin[1].txPct).toBe(-100);
    expect(fin[1].opacite).toBe(0);
    expect(fin[2].txPct).toBe(0);
    expect(fin[2].opacite).toBe(1);
    // Ordre de la chasse : chaque téléphone chassé est à gauche du suivant.
    expect(fin[0].txPct <= fin[1].txPct && fin[1].txPct < fin[2].txPct).toBe(true);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Pile : décalage de 6 %                                                                                       */
/* ---------------------------------------------------------------------------------------------------------- */

describe("pile", () => {
  it("chaque téléphone est décalé de 6 % du précédent, sur les deux axes, et tous restent visibles", () => {
    const fin = telephoneAuTemps(DUREE_TELEPHONE_3D_SEC, { mode: "pile", n: 3, debut: 0 }) as EtatTelephone3D[];
    expect(fin).toHaveLength(3);
    for (let i = 0; i < fin.length; i++) {
      expect(fin[i].txPct).toBe(i * PILE_DECALAGE_PCT);
      expect(fin[i].tyPct).toBe(i * PILE_DECALAGE_PCT);
      expect(fin[i].opacite).toBe(1);
      expect(fin[i].rotateX).toBe(0);
      expect(fin[i].rotateY).toBe(0);
      expect(fin[i].rotateZ).toBe(0);
    }
    for (let i = 1; i < fin.length; i++) {
      expect(fin[i].txPct - fin[i - 1].txPct).toBe(PILE_DECALAGE_PCT);
      expect(fin[i].tyPct - fin[i - 1].tyPct).toBe(PILE_DECALAGE_PCT);
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Toiles 9:16 et 16:9, zone sûre, durées courte et longue                                                     */
/* ---------------------------------------------------------------------------------------------------------- */

describe("zone sûre en 9:16 et 16:9", () => {
  it("le cadre vertical place une carte 4:5 (9:16) ou 9:16 (16:9) dans la zone sûre", () => {
    const attendus: Record<string, RatioVideoCarte> = { "1080x1920": "4:5", "1920x1080": "9:16" };
    for (const [L, H] of CADRES) {
      const ratio = attendus[`${L}x${H}`];
      expect(ratio).toBeDefined();
      const g = geometrieCarteVideo({ largeur: L, hauteur: H, ratioVideo: ratio });
      expect(dansZoneSure(g.carte, L, H)).toBe(true);
      expect(dansZoneSure(g.zoneSousTitres, L, H)).toBe(true);
      expect(g.carte.w / g.carte.h).toBeCloseTo(ratio === "9:16" ? 9 / 16 : 4 / 5, 6);
    }
  });

  it("le téléphone 9:16 tient aussi dans la zone sûre sur les deux toiles", () => {
    for (const [L, H] of CADRES) {
      expect(dansZoneSure(geometrieTelephoneRecadre({ largeur: L, hauteur: H }).cadre, L, H)).toBe(true);
    }
  });

  it("durée courte (0,25 s) et longue (90 s) : états bornés, boîte transformée dans la zone sûre sur les deux toiles", () => {
    for (const [L, H] of CADRES) {
      const g = geometrieTelephoneRecadre({ largeur: L, hauteur: H });
      expect(dansZoneSure(g.cadre, L, H)).toBe(true);
      // Boîte réellement occupée : échelle autour du centre puis translation en % de la taille du téléphone.
      const boite = (e: EtatTelephone3D): R => {
        const w = g.cadre.w * e.echelle;
        const h = g.cadre.h * e.echelle;
        const cx = g.cadre.x + g.cadre.w / 2 + e.echelle * (e.txPct / 100) * g.cadre.w;
        const cy = g.cadre.y + g.cadre.h / 2 + e.echelle * (e.tyPct / 100) * g.cadre.h;
        return { x: cx - w / 2, y: cy - h / 2, w, h };
      };
      for (const mode of MODES) {
        for (const t of [0.25, 90]) {
          const etats = telephoneAuTemps(t, { mode, n: 3, debut: 0 }) as EtatTelephone3D[];
          expect(etats).toHaveLength(3);
          for (const e of etats) {
            expect(etatsFinis(e)).toBe(true);
            expect(Math.abs(e.rotateX)).toBeLessThanOrEqual(plafond(mode) + 1e-9);
            expect(Math.abs(e.rotateY)).toBeLessThanOrEqual(plafond(mode) + 1e-9);
            expect(Math.abs(e.rotateZ)).toBeLessThanOrEqual(plafond(mode) + 1e-9);
          }
          // À 90 s l'effet est stabilisé : les téléphones qui restent en place tiennent dans la zone sûre.
          // En « suite », seuls les précédents sont sortis à gauche ; le dernier reste centré.
          if (t === 90) {
            const enPlace = mode === "suite" ? [etats[2]] : etats;
            for (const e of enPlace) expect(dansZoneSure(boite(e), L, H)).toBe(true);
          }
        }
      }
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Déterminisme et entrées non finies                                                                          */
/* ---------------------------------------------------------------------------------------------------------- */

describe("déterminisme", () => {
  it("mêmes entrées, mêmes sorties", () => {
    for (const mode of MODES) {
      const a = telephoneAuTemps(1.234, { mode, n: 3, debut: 0.5 });
      const b = telephoneAuTemps(1.234, { mode, n: 3, debut: 0.5 });
      expect(b).toEqual(a);
    }
  });

  it("t non fini : neutralisé à 0, état exact (identique à t = 0) pour chaque mode", () => {
    for (const mode of MODES) {
      const attendu = telephoneAuTemps(0, { mode, n: 2, debut: 0 });
      for (const t of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const a = telephoneAuTemps(t, { mode, n: 2, debut: 0 });
        // Sans le garde, −∞ renverrait le cache et +∞ / NaN l'état final : on distingue les valeurs, pas que la finitude.
        expect(a).toEqual(attendu);
        expect(a).toEqual(telephoneAuTemps(t, { mode, n: 2, debut: 0 }));
        for (const e of a as EtatTelephone3D[]) expect(etatsFinis(e)).toBe(true);
      }
    }
  });

  it("debut non fini : neutralisé à 0, sortie finie, déterministe et égale à debut = 0", () => {
    for (const debut of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const mode of MODES) {
        const a = telephoneAuTemps(0.35, { mode, n: 2, debut });
        const attendu = telephoneAuTemps(0.35, { mode, n: 2, debut: 0 });
        expect(a).toEqual(attendu);
        expect(a).toEqual(telephoneAuTemps(0.35, { mode, n: 2, debut }));
        for (const e of a as EtatTelephone3D[]) expect(etatsFinis(e)).toBe(true);
      }
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Rendu réel des deux compositions (remotion simulé)                                                          */
/* ---------------------------------------------------------------------------------------------------------- */

describe("compositions rendues", () => {
  it("ratioDuCadre : 9:16 en paysage, 4:5 en portrait, et le composant consomme ce ratio", () => {
    // Appel DIRECT : inverser le test d'orientation ou coder « 9:16 » en dur est tué ici.
    expect(ratioDuCadre(1920, 1080)).toBe("9:16");
    expect(ratioDuCadre(1080, 1920)).toBe("4:5");
    expect(ratioDuCadre(1920, 1080)).not.toBe(ratioDuCadre(1080, 1920));

    for (const [width, height, attendu] of [
      [1920, 1080, "9:16"],
      [1080, 1920, "4:5"],
    ] as [number, number, RatioVideoCarte][]) {
      etat = { image: 0, fps: 30, width, height };
      const html = renderToStaticMarkup(createElement(CadreVerticalSombre, {}));
      // Le composant rend le ratio issu de ratioDuCadre (data-ratio) et la carte a bien ce format.
      expect(html).toContain(`data-ratio="${attendu}"`);
      const styleCarte = styleDe(baliseAvec(html, "data-cadre-vertical"));
      const w = nombreCss(styleCarte, "width");
      const h = nombreCss(styleCarte, "height");
      expect(w).toBeGreaterThan(0);
      expect(h).toBeGreaterThan(0);
      expect(w / h).toBeCloseTo(attendu === "9:16" ? 9 / 16 : 4 / 5, 6);
    }
  });

  it("le cadre vertical pose réellement PALETTE.noir en fond de toile (pas seulement dans le fichier)", () => {
    etat = { image: 0, fps: 30, width: 1920, height: 1080 };
    const html = renderToStaticMarkup(createElement(CadreVerticalSombre, {}));
    // La PREMIÈRE balise est la toile AbsoluteFill : c'est son fond que la fiche impose.
    const styleToile = styleDe(premiereBalise(html));
    expect(styleToile).toContain(`background:${PALETTE.noir}`);
    // La carte elle-même reste sur le noir de la charte.
    const styleCarte = styleDe(baliseAvec(html, "data-cadre-vertical"));
    expect(styleCarte).toContain(`background:${PALETTE.noir}`);
  });

  it("TelephoneTroisD rend n téléphones avec perspective CSS et une vidéo MUETTE, aux deux toiles", () => {
    for (const [width, height] of CADRES) {
      etat = { image: 15, fps: 30, width, height }; // image 15 à 30 i/s = 0,5 s
      const html = renderToStaticMarkup(
        createElement(TelephoneTroisD, { src: "face-camera.mp4", mode: "suite", n: 3, debut: 0 }),
      );
      expect((html.match(/data-telephone=/g) ?? []).length).toBe(3);
      expect(html).toContain("perspective:");
      // Props réellement rendues : la vidéo est muette (muted absent si false).
      expect(html).toMatch(/<video[^>]*\bmuted\b/);
      expect(html).not.toMatch(/<audio/i);
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Gardes statiques des deux compositions                                                                      */
/* ---------------------------------------------------------------------------------------------------------- */

const RACINE = join(__dirname, "../../..");
const SRC = join(RACINE, "src/briques/motion/ecrans-couverture/telephone-3d.ts");
const DOSSIER = join(RACINE, "studio-rendu/compositions/commune/ecrans-couverture");
const lire = (f: string): string => readFileSync(f, "utf8");

describe("gardes statiques", () => {
  it("la brique est pure : ni React, ni horloge, ni hasard, ni réseau, imports relatifs", () => {
    const src = lire(SRC);
    expect(src).toContain("TELEPHONE_3D_ACTIF = false");
    expect(src).not.toMatch(/from\s+["']react["']/);
    expect(src).not.toMatch(/Math\s*\.\s*random/);
    expect(src).not.toMatch(/\bDate\b/);
    expect(src).not.toMatch(/\bperformance\s*\./);
    expect(src).not.toMatch(/\b(setTimeout|setInterval|requestAnimationFrame)\b/);
    expect(src).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/);
    const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const chemin of imports) expect(chemin.startsWith(".")).toBe(true);
    expect(src).not.toMatch(/from\s+["'](?:@|src\/)/);
    expect(src).not.toMatch(/\brequire\s*\(/);
  });

  it("les deux compositions lisent une vidéo MUETTE (muted={false} rejeté) et n'utilisent aucun moteur 3D", () => {
    const telephone = lire(join(DOSSIER, "TelephoneTroisD.tsx"));
    const cadre = lire(join(DOSSIER, "CadreVerticalSombre.tsx"));
    for (const src of [telephone, cadre]) {
      expect(src).toMatch(/from\s+["']remotion["']/);
      expect(src).not.toMatch(/from\s+["']@\//);
      expect(src).not.toMatch(/from\s+["']src\//);
      expect(src).not.toMatch(/<Audio/);
      // `muted` littéral vrai uniquement : `muted={false}` ne compte pas.
      const nb = (src.match(/<OffthreadVideo\b/g) ?? []).length;
      const muets = (src.match(/<OffthreadVideo\b[^>]*\bmuted(?!\s*=)[\s/>]/g) ?? []).length;
      expect(nb).toBeGreaterThan(0);
      expect(muets).toBe(nb);
      expect(src).not.toMatch(/muted\s*=\s*\{\s*false\s*\}/);
      for (const interdit of ["three", "@react-three", "babylon", "transform-style: preserve-3d"]) {
        expect(src.toLowerCase()).not.toContain(interdit);
      }
    }
  });

  it("le téléphone 3D importe les géométries existantes et le CSS d'inclinaison", () => {
    const src = lire(join(DOSSIER, "TelephoneTroisD.tsx"));
    expect(src).toContain("geometrieTelephoneRecadre");
    expect(src).toContain("styleInclinaison");
    expect(src).toContain("telephoneAuTemps");
    expect(src).toContain("perspective");
  });

  it("le cadre vertical importe geometrieCarteVideo (le fond réel est vérifié par le rendu plus haut)", () => {
    const src = lire(join(DOSSIER, "CadreVerticalSombre.tsx"));
    expect(src).toContain("geometrieCarteVideo");
    expect(src).toContain("ratioDuCadre");
  });
});
