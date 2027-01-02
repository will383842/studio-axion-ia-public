/**
 * FICHE 17 (effets V4) — carte-logo qui tourne avec flou puis éventail ; carrousel entrant par la droite (#10, #12).
 *
 * Tests purs : bornes du carrousel (n hors 2-6 → null), ordre d'entrée (une carte toutes les 4 images), échos
 * HORIZONTAUX pendant l'entrée seulement, arrêt aligné, rangées selon le ratio (16:9 → une rangée ; 9:16 → deux
 * rangées au-delà de 3 cartes), zone sûre en 1080 × 1920 ET 1920 × 1080, rotation 0 → 360° en 0,5 s, éventail
 * réutilisé, règle de statut des logos, déterminisme, durées courte et longue. Puis montage réel du composant
 * (remotion simulé, chemin CALCULÉ comme dans eventail-cartes.test.ts).
 */
import { createElement, type CSSProperties, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RAYON_CARTE, MARGE_CARTE } from "../../../src/briques/motion/ecrans-couverture/carte-video";
import { geometrieEventail } from "../../../src/briques/motion/ecrans-couverture/eventail-cartes";
import { FPS_MOTION, ZONES_SURES } from "../../../src/briques/motion/jetons";
import { LOGOS_MARQUES } from "../../../src/briques/motion/logos-marques/donnees";
import {
  CARTES_LOGO_ACTIF,
  CARTES_MAX,
  CARTES_MIN,
  CARTES_PAR_RANGEE_9_16,
  DECALAGE_CARTES,
  DUREE_ENTREE,
  DUREE_ROTATION,
  ECART_CARTES,
  IMAGES_ENTRE_CARTES,
  RATIO_CARTE,
  TOUR_DEG,
  carteLogoCentree,
  carteLogoTournante,
  carrouselLogos,
  logoDeCarte,
  logoUtilisable,
  type OptionsCarrouselLogos,
  type ResultatCarrouselLogos,
} from "../../../src/briques/motion/logos-marques/cartes-logo";

const SRC = "src/briques/motion/logos-marques/cartes-logo.ts";
const COMPOSANT = "studio-rendu/compositions/commune/logos/CartesLogo.tsx";
const PORTRAIT = { largeur: 1080, hauteur: 1920 };
const PAYSAGE = { largeur: 1920, hauteur: 1080 };
const FORMATS = [PORTRAIT, PAYSAGE];
const NOMBRE = [2, 3, 4, 5, 6];
const DEBUT = 1;

// Toute la base est « valide » (validation du 29/11/2026) : deux entrées « a-valider » fictives prouvent le refus hors aperçu.
vi.mock("../../../src/briques/motion/logos-marques/donnees", async (importOriginal) => {
  const actuel = await importOriginal<typeof import("../../../src/briques/motion/logos-marques/donnees")>();
  const brouillon = (modele: string, id: string, nom: string) => ({ ...actuel.LOGOS_MARQUES[modele]!, id, nom, statut: "a-valider" as const });
  return { ...actuel, LOGOS_MARQUES: { ...actuel.LOGOS_MARQUES, "brouillon-un": brouillon("claude", "brouillon-un", "Brouillon Un"), "brouillon-deux": brouillon("anthropic", "brouillon-deux", "Brouillon Deux") } };
});
/** Instant après toutes les entrées pour un début `DEBUT` (6 cartes : 5 décalages de 4 images + 0,4 s). */
const APRES = DEBUT + DECALAGE_CARTES * (CARTES_MAX - 1) + DUREE_ENTREE + 0.1;

/** Carrousel attendu (lève si la brique renvoie `null`, ce qui rendrait le test muet). */
function carrousel(p: OptionsCarrouselLogos): ResultatCarrouselLogos {
  const g = carrouselLogos(p);
  if (!g) throw new Error(`carrousel attendu (n = ${p.n}, ${p.largeur}×${p.hauteur})`);
  return g;
}

/** Zone sûre stricte (9:16) ou marges de la carte vidéo (16:9). */
function zoneSure(largeur: number, hauteur: number) {
  if (hauteur > largeur) {
    const z = ZONES_SURES["9:16"];
    return { x: largeur * z.gauche, y: hauteur * z.haut, droite: largeur * (1 - z.droite), bas: hauteur * (1 - z.bas) };
  }
  return {
    x: largeur * MARGE_CARTE,
    y: hauteur * MARGE_CARTE,
    droite: largeur * (1 - MARGE_CARTE),
    bas: hauteur * (1 - MARGE_CARTE),
  };
}

/* ---------------------------------------------------------------------------------------------------------- */
/* Interrupteur et bornes                                                                                     */
/* ---------------------------------------------------------------------------------------------------------- */

describe("interrupteur et bornes de la fiche", () => {
  it("l'interrupteur neuf est ÉTEINT", () => {
    expect(CARTES_LOGO_ACTIF).toBe(false);
  });

  it("les constantes sont celles de la fiche", () => {
    expect(CARTES_MIN).toBe(2);
    expect(CARTES_MAX).toBe(6);
    expect(DUREE_ROTATION).toBe(0.5);
    expect(TOUR_DEG).toBe(360);
    expect(IMAGES_ENTRE_CARTES).toBe(4);
    expect(DECALAGE_CARTES).toBeCloseTo(4 / FPS_MOTION, 12);
    expect(FPS_MOTION).toBe(25);
    expect(RATIO_CARTE).toBe(1);
    expect(CARTES_PAR_RANGEE_9_16).toBe(3);
    expect(DUREE_ENTREE).toBeGreaterThan(0);
    expect(ECART_CARTES).toBeGreaterThan(0);
  });

  it("n hors bornes (0, 1, 7, 8, négatif, décimal, non fini) → null, dans les deux formats", () => {
    for (const n of [0, 1, 7, 8, -2, 2.5, 5.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const { largeur, hauteur } of FORMATS) {
        expect(carrouselLogos({ n, t: 0, debut: 0, largeur, hauteur })).toBeNull();
      }
    }
  });

  it("2 à 6 cartes : une carte par logo, dans les deux formats", () => {
    for (const { largeur, hauteur } of FORMATS) {
      for (const n of NOMBRE) {
        const g = carrousel({ n, t: APRES, debut: DEBUT, largeur, hauteur });
        expect(g.cartes).toHaveLength(n);
        expect(g.cartes.map((c) => c.rangee * 100 + c.colonne)).toHaveLength(n);
      }
    }
  });

  it("toile inexploitable → null (jamais d'exception)", () => {
    for (const p of [
      { largeur: 0, hauteur: 1920 },
      { largeur: 1080, hauteur: 0 },
      { largeur: -1080, hauteur: 1920 },
      { largeur: Number.NaN, hauteur: 1920 },
      { largeur: 1080, hauteur: Number.POSITIVE_INFINITY },
      { largeur: undefined as unknown as number, hauteur: 1920 },
    ]) {
      expect(carrouselLogos({ ...p, n: 3, t: 0, debut: 0 })).toBeNull();
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Entrée par la droite : ordre, cadence de 4 images, échos horizontaux                                        */
/* ---------------------------------------------------------------------------------------------------------- */

describe("carrousel : entrée par la droite", () => {
  it("l'ordre d'entrée suit l'ordre des cartes, une toutes les 4 images", () => {
    for (const { largeur, hauteur } of FORMATS) {
      const g = carrousel({ n: 6, t: DEBUT, debut: DEBUT, largeur, hauteur });
      g.cartes.forEach((c, i) => expect(c.entree).toBeCloseTo(DEBUT + i * DECALAGE_CARTES, 12));
      for (let i = 1; i < g.cartes.length; i++) {
        expect(g.cartes[i].entree).toBeGreaterThan(g.cartes[i - 1].entree);
      }
    }
  });

  it("avant son entrée, une carte est hors cadre à droite, invisible et sans écho", () => {
    for (const { largeur, hauteur } of FORMATS) {
      const g = carrousel({ n: 4, t: DEBUT + 0.01, debut: DEBUT, largeur, hauteur });
      expect(g.cartes[0].opacite).toBeGreaterThan(0);
      expect(g.cartes[0].x).toBeLessThan(largeur);
      for (const c of g.cartes.slice(1)) {
        expect(c.opacite).toBe(0);
        expect(c.x).toBe(largeur);
        expect(c.echos).toEqual([]);
      }
    }
  });

  it("la carte suivante démarre exactement 4 images après la précédente", () => {
    const { largeur, hauteur } = PORTRAIT;
    const avant = carrousel({ n: 4, t: DEBUT + DECALAGE_CARTES - 0.001, debut: DEBUT, largeur, hauteur });
    expect(avant.cartes[1].opacite).toBe(0);
    expect(avant.cartes[1].x).toBe(largeur);
    const apres = carrousel({ n: 4, t: DEBUT + DECALAGE_CARTES + 0.001, debut: DEBUT, largeur, hauteur });
    expect(apres.cartes[1].opacite).toBeGreaterThan(0);
    expect(apres.cartes[1].x).toBeLessThan(largeur);
    // La première carte, partie une image plus tôt, est plus avancée que la deuxième.
    expect(apres.cartes[0].opacite).toBeGreaterThan(apres.cartes[1].opacite);
  });

  it("la carte glisse à l'horizontale : y, w et h ne bougent pas, x ne dépasse jamais sa place", () => {
    for (const { largeur, hauteur } of FORMATS) {
      for (const n of NOMBRE) {
        const repos = carrousel({ n, t: APRES, debut: DEBUT, largeur, hauteur });
        for (let t = 0; t <= APRES; t += 0.02) {
          const g = carrousel({ n, t, debut: DEBUT, largeur, hauteur });
          g.cartes.forEach((c, i) => {
            expect(c.y).toBeCloseTo(repos.cartes[i].y, 9);
            expect(c.w).toBeCloseTo(repos.cartes[i].w, 9);
            expect(c.h).toBeCloseTo(repos.cartes[i].h, 9);
            // Jamais au-delà du bord droit, jamais avant sa place : elle vient de la droite.
            expect(c.x).toBeLessThanOrEqual(largeur + 1e-9);
            expect(c.x).toBeGreaterThanOrEqual(repos.cartes[i].x - 1e-9);
          });
        }
      }
    }
  });

  it("pendant l'entrée seulement : échos HORIZONTAUX (dx ≠ 0, dy = 0, drot = 0)", () => {
    const t = DEBUT + 0.05;
    for (const { largeur, hauteur } of FORMATS) {
      const g = carrousel({ n: 3, t, debut: DEBUT, largeur, hauteur });
      const enCours = g.cartes.filter((c) => t > c.entree && t < c.entree + DUREE_ENTREE);
      expect(enCours.length).toBeGreaterThan(0);
      for (const c of enCours) {
        expect(c.echos.length).toBeGreaterThan(1);
        expect(c.echos.some((e) => e.dx !== 0)).toBe(true);
        for (const e of c.echos) {
          expect(e.dy).toBe(0);
          expect(e.drot).toBe(0);
          expect(Number.isFinite(e.dx)).toBe(true);
          expect(Number.isFinite(e.opacite)).toBe(true);
        }
      }
    }
  });

  it("bornes exactes de la fenêtre d'échos : strictement pendant l'entrée", () => {
    const une = 1 / FPS_MOTION;
    for (const { largeur, hauteur } of FORMATS) {
      for (let i = 0; i < 4; i++) {
        const entree = DEBUT + i * DECALAGE_CARTES;
        const a = (t: number) => carrousel({ n: 4, t, debut: DEBUT, largeur, hauteur }).cartes[i];
        expect(a(entree).echos).toEqual([]);
        expect(a(entree + DUREE_ENTREE).echos).toEqual([]);
        expect(a(entree + DUREE_ENTREE + 1e-6).echos).toEqual([]);
        expect(a(entree + une).echos.length).toBeGreaterThan(1);
        expect(a(entree + DUREE_ENTREE - une).echos.length).toBeGreaterThan(1);
      }
    }
  });

  it("à l'arrêt : opacité 1, aucun écho, même taille, grille alignée", () => {
    for (const { largeur, hauteur } of FORMATS) {
      const g = carrousel({ n: 6, t: APRES, debut: DEBUT, largeur, hauteur });
      for (const c of g.cartes) {
        expect(c.opacite).toBe(1);
        expect(c.echos).toEqual([]);
        expect(c.w / c.h).toBeCloseTo(RATIO_CARTE, 9);
        expect(c.rayon).toBeCloseTo(c.w * RAYON_CARTE, 9);
      }
      for (const a of g.cartes) {
        for (const b of g.cartes) {
          if (a.colonne === b.colonne) expect(a.x).toBeCloseTo(b.x, 9);
          if (a.rangee === b.rangee) expect(a.y).toBeCloseTo(b.y, 9);
          if (a.rangee > b.rangee) expect(a.y).toBeGreaterThan(b.y);
        }
      }
      // Dans une rangée, les colonnes s'espacent régulièrement et ne se touchent pas.
      for (let r = 0; r < g.rangees; r++) {
        const rangee = g.cartes.filter((c) => c.rangee === r).sort((a, b) => a.colonne - b.colonne);
        for (let i = 1; i < rangee.length; i++) {
          expect(rangee[i].x - rangee[i - 1].x).toBeCloseTo(rangee[1].x - rangee[0].x, 9);
          expect(rangee[i].x - rangee[i - 1].x).toBeGreaterThanOrEqual(rangee[0].w);
        }
      }
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Rangées selon le ratio                                                                                     */
/* ---------------------------------------------------------------------------------------------------------- */

describe("rangées selon le ratio", () => {
  it("16:9 : une seule rangée, quelles que soient les cartes", () => {
    for (const n of NOMBRE) {
      const g = carrousel({ n, t: APRES, debut: DEBUT, ...PAYSAGE });
      expect(g.rangees).toBe(1);
      expect(g.disposition).toBe("rangee");
      expect(g.colonnes).toBe(n);
      expect(new Set(g.cartes.map((c) => c.y.toFixed(6))).size).toBe(1);
      expect(g.cartes.every((c) => c.rangee === 0)).toBe(true);
    }
  });

  it("9:16 : une rangée jusqu'à 3 cartes, deux rangées au-delà", () => {
    for (const n of [2, 3]) {
      const g = carrousel({ n, t: APRES, debut: DEBUT, ...PORTRAIT });
      expect(g.rangees).toBe(1);
      expect(g.disposition).toBe("rangee");
      expect(g.colonnes).toBe(n);
      expect(new Set(g.cartes.map((c) => c.y.toFixed(6))).size).toBe(1);
    }
    for (const n of [4, 5, 6]) {
      const g = carrousel({ n, t: APRES, debut: DEBUT, ...PORTRAIT });
      expect(g.rangees).toBe(2);
      expect(g.disposition).toBe("grille");
      expect(g.colonnes).toBe(Math.ceil(n / 2));
      expect(new Set(g.cartes.map((c) => c.y.toFixed(6))).size).toBe(2);
      expect(g.cartes.filter((c) => c.rangee === 0)).toHaveLength(Math.ceil(n / 2));
    }
  });

  it("les deux formats donnent bien deux dispositions différentes", () => {
    expect(carrousel({ n: 6, t: APRES, debut: DEBUT, ...PORTRAIT }).rangees).toBe(2);
    expect(carrousel({ n: 6, t: APRES, debut: DEBUT, ...PAYSAGE }).rangees).toBe(1);
    expect(carrousel({ n: 3, t: APRES, debut: DEBUT, ...PORTRAIT }).rangees).toBe(1);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Zone sûre                                                                                                  */
/* ---------------------------------------------------------------------------------------------------------- */

describe("zone sûre et cadrage", () => {
  for (const { largeur, hauteur } of FORMATS) {
    for (const n of NOMBRE) {
      it(`${largeur}×${hauteur}, ${n} cartes : tout est dans la zone sûre à l'arrêt`, () => {
        const z = zoneSure(largeur, hauteur);
        const g = carrousel({ n, t: APRES, debut: DEBUT, largeur, hauteur });
        for (const c of g.cartes) {
          expect(c.x).toBeGreaterThanOrEqual(z.x - 1e-6);
          expect(c.x + c.w).toBeLessThanOrEqual(z.droite + 1e-6);
          expect(c.y).toBeGreaterThanOrEqual(z.y - 1e-6);
          expect(c.y + c.h).toBeLessThanOrEqual(z.bas + 1e-6);
        }
        // La zone annoncée contient réellement toutes les cartes.
        for (const c of g.cartes) {
          expect(c.x).toBeGreaterThanOrEqual(g.zone.x - 1e-6);
          expect(c.x + c.w).toBeLessThanOrEqual(g.zone.x + g.zone.w + 1e-6);
          expect(c.y).toBeGreaterThanOrEqual(g.zone.y - 1e-6);
          expect(c.y + c.h).toBeLessThanOrEqual(g.zone.y + g.zone.h + 1e-6);
        }
      });
    }
  }

  it("les cartes ne se chevauchent jamais à l'arrêt, dans les deux formats", () => {
    for (const { largeur, hauteur } of FORMATS) {
      for (const n of NOMBRE) {
        const g = carrousel({ n, t: APRES, debut: DEBUT, largeur, hauteur });
        for (const a of g.cartes) {
          for (const b of g.cartes) {
            if (a === b) continue;
            const seChevauchent = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
            expect(seChevauchent).toBe(false);
          }
        }
      }
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Carte qui tourne : 0 → 360° en 0,5 s, échos de rotation, puis éventail                                     */
/* ---------------------------------------------------------------------------------------------------------- */

describe("carte qui tourne puis éventail", () => {
  it("un tour complet exactement en 0,5 s, dans les deux formats", () => {
    for (const { largeur, hauteur } of FORMATS) {
      const a = (t: number) => carteLogoTournante(t, DEBUT, { largeur, hauteur, cartes: 3 }).rotateY;
      expect(a(DEBUT - 0.5)).toBe(0);
      expect(a(DEBUT)).toBe(0);
      expect(a(DEBUT + DUREE_ROTATION)).toBe(TOUR_DEG);
      expect(a(DEBUT + DUREE_ROTATION + 10)).toBe(TOUR_DEG);
      const milieu = a(DEBUT + DUREE_ROTATION / 2);
      expect(milieu).toBeGreaterThan(0);
      expect(milieu).toBeLessThan(TOUR_DEG);
    }
  });

  it("la rotation est croissante et ne dépasse jamais 360°", () => {
    let prec = -1;
    for (let t = DEBUT - 0.2; t <= DEBUT + 1; t += 0.01) {
      const r = carteLogoTournante(t, DEBUT, { ...PORTRAIT, cartes: 3 }).rotateY;
      expect(r).toBeGreaterThanOrEqual(prec);
      expect(r).toBeLessThanOrEqual(TOUR_DEG);
      prec = r;
    }
  });

  it("les échos n'existent que pendant la rotation : vides avant et après", () => {
    const a = (t: number) => carteLogoTournante(t, DEBUT, { ...PORTRAIT, cartes: 3 }).echos;
    expect(a(DEBUT - 0.1)).toEqual([]);
    expect(a(DEBUT)).toEqual([]);
    expect(a(DEBUT + DUREE_ROTATION)).toEqual([]);
    expect(a(DEBUT + DUREE_ROTATION + 1e-6)).toEqual([]);
    expect(a(APRES)).toEqual([]);
    for (const t of [DEBUT + 0.04, DEBUT + 0.2, DEBUT + DUREE_ROTATION - 0.04]) {
      const echos = a(t);
      expect(echos.length).toBeGreaterThan(1);
      // Rotation seule : le centre ne bouge pas, seule la rotation varie d'une image.
      expect(echos.some((e) => e.drot !== 0)).toBe(true);
      for (const e of echos) {
        expect(e.dx).toBe(0);
        expect(e.dy).toBe(0);
        expect(Math.abs(e.drot)).toBeLessThanOrEqual(12);
      }
    }
  });

  it("l'éventail réutilisé prend le relais à debut + 0,5 s", () => {
    for (const { largeur, hauteur } of FORMATS) {
      for (const cartes of [2, 3, 4]) {
        const attendu = geometrieEventail({ largeur, hauteur, cartes, t: APRES, debut: DEBUT + DUREE_ROTATION });
        const etat = carteLogoTournante(APRES, DEBUT, { largeur, hauteur, cartes });
        expect(etat.eventail).not.toBeNull();
        expect(JSON.stringify(etat.eventail)).toBe(JSON.stringify(attendu));
      }
    }
  });

  it("hors bornes 2-4, l'éventail est nul ; la rotation reste calculée", () => {
    for (const cartes of [0, 1, 5, 6, 2.5, Number.NaN]) {
      const etat = carteLogoTournante(APRES, DEBUT, { ...PORTRAIT, cartes });
      expect(etat.eventail).toBeNull();
      expect(etat.rotateY).toBe(TOUR_DEG);
    }
    // Sans nombre de cartes, l'éventail de deux cartes est le défaut.
    expect(carteLogoTournante(APRES, DEBUT).eventail).toHaveLength(2);
  });

  it("la carte tourne au centre de la zone sûre, dans les deux formats", () => {
    for (const { largeur, hauteur } of FORMATS) {
      const b = carteLogoCentree({ largeur, hauteur });
      const z = zoneSure(largeur, hauteur);
      expect(b.w).toBe(b.h);
      expect(b.rayon).toBeCloseTo(b.w * RAYON_CARTE, 9);
      expect(b.x + b.w / 2).toBeCloseTo(largeur / 2, 6);
      expect(b.x).toBeGreaterThanOrEqual(z.x - 1e-6);
      expect(b.x + b.w).toBeLessThanOrEqual(z.droite + 1e-6);
      expect(b.y).toBeGreaterThanOrEqual(z.y - 1e-6);
      expect(b.y + b.h).toBeLessThanOrEqual(z.bas + 1e-6);
    }
    // Dimensions illisibles : la carte retombe sur la référence 1080 × 1920, sans exception.
    expect(carteLogoCentree({}).w).toBeCloseTo(carteLogoCentree({ largeur: 1080, hauteur: 1920 }).w, 9);
    expect(Number.isFinite(carteLogoCentree({ largeur: Number.NaN, hauteur: -1 }).w)).toBe(true);
  });

  it("instants non finis neutralisés, aucune valeur NaN dans la sortie", () => {
    for (const t of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const etat = carteLogoTournante(t, Number.NaN, { largeur: Number.NaN, hauteur: Number.POSITIVE_INFINITY, cartes: 3 });
      expect(Number.isFinite(etat.rotateY)).toBe(true);
      expect(etat.echos).toEqual([]);
      expect(etat.eventail).not.toBeNull();
      for (const c of etat.eventail ?? []) {
        for (const v of [c.x, c.y, c.w, c.h, c.rayon, c.angleDeg, c.opacite]) expect(Number.isFinite(v)).toBe(true);
        expect(c.echos).toEqual([]);
      }
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Logos et règle de statut                                                                                   */
/* ---------------------------------------------------------------------------------------------------------- */

describe("logos et règle de statut", () => {
  it("« a-valider » est refusé sauf en aperçu ; « valide » passe toujours", () => {
    expect(logoUtilisable("valide")).toBe(true);
    expect(logoUtilisable("valide", true)).toBe(true);
    expect(logoUtilisable("a-valider")).toBe(false);
    expect(logoUtilisable("a-valider", false)).toBe(false);
    expect(logoUtilisable("a-valider", true)).toBe(true);
    for (const statut of ["interdit", "texte-seul", "", undefined, null, 42]) {
      expect(logoUtilisable(statut, true)).toBe(false);
      expect(logoUtilisable(statut, false)).toBe(false);
    }
  });

  it("la base de logos fournit le tracé, la couleur, la vue et le nom", () => {
    expect(logoDeCarte("claude")).toMatchObject({ statut: "valide", utilisable: true });
    const logo = logoDeCarte("brouillon-un");
    expect(logo).not.toBeNull();
    expect(logo?.id).toBe("brouillon-un");
    expect(logo?.nom).toBe("Brouillon Un");
    expect(logo?.statut).toBe("a-valider");
    expect(logo?.utilisable).toBe(false);
    expect(logoDeCarte("brouillon-un", true)?.utilisable).toBe(true);
    expect(logo?.d.length).toBeGreaterThan(0);
    expect(logo?.vue).toHaveLength(4);
    expect(logo?.couleur).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(logo?.vue[2]).toBeGreaterThan(0);
  });

  it("identifiant inconnu ou absent → aucun logo (carte neutre, jamais d'exception)", () => {
    for (const id of ["inconnu-xyz", "", "   ", 42, null, undefined, {}]) expect(logoDeCarte(id)).toBeNull();
  });

  it("chaque carte du carrousel porte un logo + son nom, dans l'ordre demandé", () => {
    const ids = ["brouillon-un", "brouillon-deux"];
    const g = carrousel({ n: 2, t: APRES, debut: DEBUT, ...PORTRAIT, logos: ids });
    expect(g.cartes.map((c) => c.logo?.id)).toEqual(ids);
    expect(g.cartes.map((c) => c.logo?.nom)).toEqual(["Brouillon Un", "Brouillon Deux"]);
    expect(g.cartes.every((c) => c.logo?.utilisable === false)).toBe(true);
    const apercu = carrousel({ n: 2, t: APRES, debut: DEBUT, ...PORTRAIT, logos: ids, apercu: true });
    expect(apercu.cartes.every((c) => c.logo?.utilisable === true)).toBe(true);
    // Les cartes restent identiques : seul le droit de dessiner le tracé change.
    expect(apercu.cartes.map((c) => [c.x, c.y, c.w, c.h])).toEqual(g.cartes.map((c) => [c.x, c.y, c.w, c.h]));
  });

  it("sans liste fournie, les n premiers logos du catalogue sont pris", () => {
    const g = carrousel({ n: 3, t: APRES, debut: DEBUT, ...PORTRAIT });
    expect(g.cartes.map((c) => c.logo?.id)).toEqual(Object.keys(LOGOS_MARQUES).slice(0, 3));
  });

  it("un identifiant inconnu laisse sa carte neutre, sans erreur", () => {
    const g = carrousel({ n: 2, t: APRES, debut: DEBUT, ...PORTRAIT, logos: ["inconnu-xyz"] });
    expect(g.cartes[0].logo).toBeNull();
    expect(g.cartes[1].logo).toBeNull();
    // La carte existe quand même : la géométrie ne dépend pas du logo.
    expect(Number.isFinite(g.cartes[0].x)).toBe(true);
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Durées courte et longue, déterminisme, pureté                                                              */
/* ---------------------------------------------------------------------------------------------------------- */

describe("durées, déterminisme et pureté", () => {
  it("durée courte (≤ 2 s) et longue : même état au repos, en 9:16 comme en 16:9", () => {
    for (const { largeur, hauteur } of FORMATS) {
      for (const n of NOMBRE) {
        const court = carrousel({ n, t: 1.9, debut: 0, largeur, hauteur });
        const long = carrousel({ n, t: 120, debut: 0, largeur, hauteur });
        expect(JSON.stringify(long)).toBe(JSON.stringify(court));
        for (const c of long.cartes) {
          expect(c.opacite).toBe(1);
          expect(c.echos).toEqual([]);
        }
      }
    }
  });

  it("mêmes entrées, même sortie", () => {
    const p = { n: 5, t: DEBUT + 0.21, debut: DEBUT, ...PAYSAGE, logos: ["claude", "anthropic", "openai"] };
    expect(JSON.stringify(carrousel(p))).toBe(JSON.stringify(carrousel(p)));
    const q = { ...PORTRAIT, cartes: 3 };
    expect(JSON.stringify(carteLogoTournante(0.3, DEBUT, q))).toBe(JSON.stringify(carteLogoTournante(0.3, DEBUT, q)));
  });

  it("la brique est pure : ni React, ni horloge, ni hasard, ni réseau, imports relatifs", () => {
    const src = readFileSync(SRC, "utf8");
    expect(src).not.toMatch(/from\s+["']react["']/);
    expect(src).not.toMatch(/Math\s*\.\s*random/);
    expect(src).not.toMatch(/\bDate\b/);
    expect(src).not.toMatch(/\bperformance\s*\./);
    expect(src).not.toMatch(/\b(setTimeout|setInterval|requestAnimationFrame)\b/);
    expect(src).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/);
    const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const chemin of imports) expect(chemin.startsWith(".")).toBe(true);
    expect(src).not.toMatch(/from\s+["'](?:@|src\/)/);
    expect(src).not.toMatch(/\brequire\s*\(/);
    expect(src).not.toMatch(/\bimport\s*\(\s*["']/);
  });

  it("réutilise l'éventail, le flou de mouvement et la base de logos", () => {
    const src = readFileSync(SRC, "utf8");
    expect(src).toMatch(/from\s+["']\.\.\/ecrans-couverture\/eventail-cartes["']/);
    expect(src).toMatch(/from\s+["']\.\.\/camera-couverture\/flou-mouvement["']/);
    expect(src).toMatch(/from\s+["']\.\/donnees["']/);
    expect(src).toContain("geometrieEventail");
    expect(src).toContain("echosDeMouvement");
    expect(src).toContain("LOGOS_MARQUES");
    expect(src).toContain("carteLogoTournante");
    expect(src).toContain("carrouselLogos");
  });

  it("la brique est neuve et non branchée, le composant existe", () => {
    expect(readFileSync(SRC, "utf8")).toContain("CARTES_LOGO_ACTIF = false");
    expect(readFileSync(COMPOSANT, "utf8")).toContain("CartesLogo");
  });
});

/* ---------------------------------------------------------------------------------------------------------- */
/* Composant : remotion simulé, chargé par un chemin CALCULÉ                                                   */
/* ---------------------------------------------------------------------------------------------------------- */

let etat = { image: 0, fps: 25, width: 1080, height: 1920, duration: 150 };
vi.mock("remotion", () => ({
  AbsoluteFill: (p: { children?: ReactNode; style?: CSSProperties }) => createElement("div", { style: p.style }, p.children),
  useCurrentFrame: () => etat.image,
  useVideoConfig: () => ({ fps: etat.fps, width: etat.width, height: etat.height, durationInFrames: etat.duration }),
}));

type Proprietes = {
  logos?: readonly string[];
  debut?: number;
  mode?: "carrousel" | "tournante";
  apercu?: boolean;
  teinte?: "marque" | "ivoire" | "noir";
  fond?: "ivoire" | "noir";
};
type Composant = (p: Proprietes) => ReactNode;
let CartesLogo: Composant;

beforeAll(async () => {
  const chemin = ["..", "..", "..", "studio-rendu", "compositions", "commune", "logos", "CartesLogo"].join("/");
  CartesLogo = ((await import(/* @vite-ignore */ chemin)) as { CartesLogo: Composant }).CartesLogo;
});
beforeEach(() => {
  etat = { image: 0, fps: 25, width: 1080, height: 1920, duration: 150 };
});

const rendre = (p: Proprietes) => renderToStaticMarkup(createElement(CartesLogo, p));
const LOGOS = ["claude", "anthropic", "mistralai", "deepseek"];

type StyleCarte = { left: number; top: number; width: number; height: number; rayon: number; opacite: number };

/** Styles des conteneurs de cartes rendus (les seuls divs avec un border-radius), dans l'ordre du DOM. */
function stylesCartes(html: string): StyleCarte[] {
  return [...html.matchAll(/<div style="([^"]*)"/g)]
    .map((m) => m[1])
    .filter((s) => s.includes("border-radius"))
    .map((s) => {
      const px = (prop: string) => {
        const m = new RegExp(`(?:^|;)${prop}:(-?[0-9.]+)px`).exec(s);
        if (!m) throw new Error(`propriété ${prop} absente du style : ${s}`);
        return Number(m[1]);
      };
      const o = /(?:^|;)opacity:([0-9.]+)/.exec(s);
      return {
        left: px("left"),
        top: px("top"),
        width: px("width"),
        height: px("height"),
        rayon: px("border-radius"),
        opacite: o ? Number(o[1]) : 1,
      };
    });
}

describe("composant CartesLogo", () => {
  it("carrousel : une carte par logo, à la géométrie de la brique, en 9:16 et en 16:9", () => {
    for (const { largeur, hauteur } of FORMATS) {
      etat = { image: 125, fps: 25, width: largeur, height: hauteur, duration: 150 };
      const rendues = stylesCartes(rendre({ logos: LOGOS, debut: 0 }));
      const attendues = carrousel({ n: 4, t: 5, debut: 0, largeur, hauteur, logos: LOGOS }).cartes;
      expect(rendues).toHaveLength(4);
      rendues.forEach((r, i) => {
        expect(r.left).toBeCloseTo(attendues[i].x, 3);
        expect(r.top).toBeCloseTo(attendues[i].y, 3);
        expect(r.width).toBeCloseTo(attendues[i].w, 3);
        expect(r.height).toBeCloseTo(attendues[i].h, 3);
        expect(r.rayon).toBeCloseTo(attendues[i].rayon, 3);
        expect(r.opacite).toBeCloseTo(attendues[i].opacite, 6);
      });
      // Aucun empilement silencieux : une abscisse distincte par colonne.
      expect(new Set(rendues.map((r) => r.left.toFixed(3))).size).toBe(
        carrousel({ n: 4, t: 5, debut: 0, largeur, hauteur, logos: LOGOS }).colonnes,
      );
    }
  });

  it("chaque carte porte le nom de sa marque ; le tracé n'est dessiné qu'en aperçu", () => {
    etat = { image: 125, fps: 25, width: 1920, height: 1080, duration: 150 };
    expect((rendre({ logos: ["claude", "anthropic"], debut: 0 }).match(/<path\b/g) ?? []).length).toBe(2);
    const sans = rendre({ logos: ["brouillon-un", "brouillon-deux"], debut: 0 });
    expect(sans).toContain("Brouillon Un");
    expect(sans).toContain("Brouillon Deux");
    // « a-valider » hors aperçu : le nom reste, le tracé n'est pas dessiné.
    expect(sans).not.toContain("<path");
    const avec = rendre({ logos: ["claude", "anthropic"], debut: 0, apercu: true });
    expect((avec.match(/<path\b/g) ?? []).length).toBe(2);
    expect(avec).toContain("Claude");
    expect(avec).toContain('fill="#D97757"');
    // La teinte officielle peut être remplacée par un aplat de la charte (marque sombre sur fond noir).
    const duo = ["claude", "anthropic"];
    const ivoire = rendre({ logos: duo, debut: 0, apercu: true, teinte: "ivoire" });
    expect((ivoire.match(/fill="#FAF9F5"/g) ?? []).length).toBe(2);
    expect(ivoire).not.toContain('fill="#191919"');
    const noir = rendre({ logos: duo, debut: 0, apercu: true, teinte: "noir" });
    expect((noir.match(/fill="#141413"/g) ?? []).length).toBe(2);
  });

  it("carrousel : les cartes entrent par la droite, une toutes les 4 images", () => {
    etat = { image: 0, fps: 25, width: 1080, height: 1920, duration: 150 };
    const depart = stylesCartes(rendre({ logos: LOGOS, debut: 0 }));
    expect(depart).toHaveLength(4);
    for (const r of depart) {
      expect(r.left).toBe(1080); // bord droit de la toile : la carte est encore dehors
      expect(r.opacite).toBe(0);
    }
    // À 0,2 s, seule la première carte est en mouvement (la deuxième part à 0,16 s, la troisième à 0,32 s).
    etat = { image: 5, fps: 25, width: 1080, height: 1920, duration: 150 };
    const html = rendre({ logos: LOGOS, debut: 0 });
    const enVol = stylesCartes(html);
    expect(enVol[0].left).toBeLessThan(1080);
    expect(enVol[0].opacite).toBeGreaterThan(0);
    expect(enVol[1].left).toBeLessThan(1080);
    expect(enVol[3].left).toBe(1080);
    expect(enVol[3].opacite).toBe(0);
    expect((html.match(/filter:blur\(/g) ?? []).length).toBe(2);
    // Au repos, plus aucun flou.
    etat = { image: 125, fps: 25, width: 1080, height: 1920, duration: 150 };
    expect(rendre({ logos: LOGOS, debut: 0 })).not.toContain("filter:blur(");
  });

  it("hors bornes : rien n'est rendu, sans erreur", () => {
    etat = { image: 125, fps: 25, width: 1080, height: 1920, duration: 150 };
    for (const n of [0, 1, 7, 8]) {
      const logos = Array.from({ length: n }, (_, i) => LOGOS[i % LOGOS.length]);
      expect(() => rendre({ logos, debut: 0 })).not.toThrow();
      expect(stylesCartes(rendre({ logos, debut: 0 }))).toHaveLength(0);
    }
    expect(() => rendre({ debut: 0 })).not.toThrow();
    expect(stylesCartes(rendre({ debut: 0 }))).toHaveLength(0);
  });

  it("mode tournante : la carte tourne d'un tour complet en 0,5 s, avec le flou de mouvement", () => {
    etat = { image: 0, fps: 25, width: 1080, height: 1920, duration: 150 };
    const debut = rendre({ logos: LOGOS.slice(0, 3), debut: 0, mode: "tournante", apercu: true });
    expect(debut).toContain("perspective(1400px) rotateY(0.000deg)");
    // La carte tournante est la seule visible au départ : l'éventail est encore à opacité nulle.
    expect(stylesCartes(debut).filter((r) => r.opacite > 0)).toHaveLength(1);

    // En pleine rotation (t = 0,2 s) : la carte est tournée ET porte le flou de mouvement.
    etat = { image: 5, fps: 25, width: 1080, height: 1920, duration: 150 };
    const enCours = rendre({ logos: LOGOS.slice(0, 3), debut: 0, mode: "tournante", apercu: true });
    const rotation = /rotateY\((-?[0-9.]+)deg\)/.exec(enCours);
    expect(rotation).not.toBeNull();
    expect(Number(rotation?.[1])).toBeGreaterThan(0);
    expect(Number(rotation?.[1])).toBeLessThan(TOUR_DEG);
    expect(enCours).toContain("filter:blur(");

    // À la fin du tour (t = 0,48 s) : la rotation est achevée, le flou retombe avec elle.
    etat = { image: 12, fps: 25, width: 1080, height: 1920, duration: 150 };
    const fin = rendre({ logos: LOGOS.slice(0, 3), debut: 0, mode: "tournante", apercu: true });
    expect(Number(/rotateY\((-?[0-9.]+)deg\)/.exec(fin)?.[1])).toBeGreaterThan(350);

    // Après la rotation, l'éventail prend le relais : trois cartes inclinées, aucune rotation Y, aucun flou.
    etat = { image: 125, fps: 25, width: 1080, height: 1920, duration: 150 };
    const apres = rendre({ logos: LOGOS.slice(0, 3), debut: 0, mode: "tournante", apercu: true });
    const cartes = stylesCartes(apres);
    expect(cartes).toHaveLength(3);
    expect(cartes.every((r) => r.opacite === 1)).toBe(true);
    expect(apres).not.toContain("rotateY(");
    expect(apres).not.toContain("filter:blur(");
    expect((apres.match(/rotate\(/g) ?? []).length).toBe(3);
    expect((apres.match(/<path\b/g) ?? []).length).toBe(3);
  });

  it("mode tournante : une seule carte tourne au centre, dans les deux formats", () => {
    for (const { largeur, hauteur } of FORMATS) {
      etat = { image: 6, fps: 25, width: largeur, height: hauteur, duration: 150 }; // t = 0,24 s
      const html = rendre({ logos: LOGOS, debut: 0, mode: "tournante" });
      const visibles = stylesCartes(html).filter((r) => r.opacite > 0);
      expect(visibles).toHaveLength(1);
      const b = carteLogoCentree({ largeur, hauteur });
      expect(visibles[0].left).toBeCloseTo(b.x, 3);
      expect(visibles[0].top).toBeCloseTo(b.y, 3);
      expect(visibles[0].width).toBeCloseTo(b.w, 3);
    }
  });

  it("est déterministe et suit l'image simulée", () => {
    etat = { image: 12, fps: 25, width: 1080, height: 1920, duration: 150 };
    const a = rendre({ logos: LOGOS, debut: 0.1 });
    expect(rendre({ logos: LOGOS, debut: 0.1 })).toBe(a);
    etat = { image: 13, fps: 25, width: 1080, height: 1920, duration: 150 };
    expect(rendre({ logos: LOGOS, debut: 0.1 })).not.toBe(a);
  });

  it("le composant lit l'image et la configuration vidéo, en imports relatifs vers la brique", () => {
    const comp = readFileSync(COMPOSANT, "utf8");
    expect(comp).toMatch(/useCurrentFrame\s*\(/);
    expect(comp).toMatch(/useVideoConfig\s*\(/);
    expect(comp).toMatch(/from\s+["']remotion["']/);
    expect(comp).toMatch(/from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/briques\//);
    expect(comp).not.toMatch(/from\s+["']@\//);
    expect(comp).not.toMatch(/from\s+["']src\//);
    expect(comp).toContain("cartes-logo");
  });
});
