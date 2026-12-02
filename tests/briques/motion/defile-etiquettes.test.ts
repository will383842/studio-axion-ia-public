/** Fiche 22 (effets V4, #17) — défilé de cartes 9:16 avec étiquettes inclinées (pièce neuve, non branchée). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ANGLE_MAX_DEGRES,
  DEFILE_ETIQUETTES_ACTIF,
  DELAI_ETIQUETTE,
  IMAGES_AVANT_ETIQUETTE,
  MAX_CARTES,
  MIN_CARTES,
  MOTS_MAX_ETIQUETTE,
  defileEtiquettes,
} from "../../../src/briques/motion/ecrans-couverture/defile-etiquettes";
import { FPS_MOTION } from "../../../src/briques/motion/jetons";

const ETIQUETTES = ["Avant", "Après", "Le geste", "En trois mots"];
const CADRES = [
  { nom: "9:16", largeur: 1080, hauteur: 1920, disposition: "colonne" as const },
  { nom: "16:9", largeur: 1920, hauteur: 1080, disposition: "rangee" as const },
];
/** Durées courtes (≤ 2 s) et longues, comme pour tous les effets du plan. */
const INSTANTS = [0, 0.5, 1, 1.5, 2, 8];
/** Ratio imposé d'une carte : 9:16 (largeur / hauteur). */
const RATIO_CARTE_9_16 = 9 / 16;

type Carte = ReturnType<typeof defileEtiquettes>["cartes"][number];
type Etiquette = NonNullable<Carte["etiquette"]>;

const appeler = (cadre: (typeof CADRES)[number], t: number, extra: Partial<Parameters<typeof defileEtiquettes>[0]> = {}) =>
  defileEtiquettes({ largeur: cadre.largeur, hauteur: cadre.hauteur, cartes: ETIQUETTES.length, etiquettes: ETIQUETTES, t, graine: 42, ...extra });

/** Position le long de l'axe de défilement : y pour la colonne, x pour la rangée. */
const position = (r: ReturnType<typeof defileEtiquettes>, i: number) => (r.disposition === "colonne" ? r.cartes[i].y : r.cartes[i].x);
/** Étiquette garantie présente (sinon le test doit échouer explicitement). */
const etiquetteDe = (c: Carte): Etiquette => {
  if (c.etiquette === null) throw new Error("étiquette attendue");
  return c.etiquette;
};
/** Position verticale de l'étiquette relativement à sa carte (mesure de la chute). */
const yRelatif = (c: Carte) => etiquetteDe(c).y - c.y;

describe("Fiche 22 · défilé d'étiquettes", () => {
  it("éteint par défaut", () => expect(DEFILE_ETIQUETTES_ACTIF).toBe(false));

  it("deux formats : colonne en 9:16, rangée en 16:9, et cartes au ratio 9:16", () => {
    for (const cadre of CADRES) {
      const r = appeler(cadre, 1);
      expect(r.disposition).toBe(cadre.disposition);
      expect(r.cartes).toHaveLength(ETIQUETTES.length);
      for (const c of r.cartes) {
        expect(c.w).toBeGreaterThan(0);
        expect(c.h).toBeGreaterThan(0);
        // La fiche demande des cartes 9:16 : le ratio doit être exact dans les deux dispositions.
        expect(Math.abs(c.w / c.h - RATIO_CARTE_9_16)).toBeLessThan(1e-6);
        expect(Number.isFinite(c.x) && Number.isFinite(c.y)).toBe(true);
      }
    }
    // Colonne : même abscisse pour toutes les cartes, ordonnées échelonnées.
    const colonne = appeler(CADRES[0], 1);
    expect(new Set(colonne.cartes.map((c) => c.x)).size).toBe(1);
    expect(new Set(colonne.cartes.map((c) => c.y)).size).toBe(colonne.cartes.length);
    // Rangée : même ordonnée pour toutes les cartes, abscisses échelonnées.
    const rangee = appeler(CADRES[1], 1);
    expect(new Set(rangee.cartes.map((c) => c.y)).size).toBe(1);
    expect(new Set(rangee.cartes.map((c) => c.x)).size).toBe(rangee.cartes.length);
  });

  it("zone utile à 6 % et cartes / étiquettes contenues quand la carte est entièrement visible", () => {
    for (const cadre of CADRES) {
      const r0 = appeler(cadre, 0);
      const z = r0.zone;
      expect(z.x).toBeCloseTo(cadre.largeur * 0.06, 9);
      expect(z.y).toBeCloseTo(cadre.hauteur * 0.06, 9);
      expect(z.w).toBeCloseTo(cadre.largeur * 0.88, 9);
      expect(z.h).toBeCloseTo(cadre.hauteur * 0.88, 9);

      // À tout instant, la carte reste dans la zone sur l'axe transversal (l'axe de défilement, lui, sort).
      for (const t of INSTANTS) {
        for (const c of appeler(cadre, t).cartes) {
          if (cadre.disposition === "colonne") {
            expect(c.x).toBeGreaterThanOrEqual(z.x - 1e-6);
            expect(c.x + c.w).toBeLessThanOrEqual(z.x + z.w + 1e-6);
          } else {
            expect(c.y).toBeGreaterThanOrEqual(z.y - 1e-6);
            expect(c.y + c.h).toBeLessThanOrEqual(z.y + z.h + 1e-6);
          }
        }
      }

      // Chaque carte est entièrement dans la zone dans une fenêtre de sa traversée : carte et étiquette incluses.
      const decalagePlein = cadre.disposition === "colonne" ? 1.8 : 1;
      for (let i = 0; i < r0.cartes.length; i++) {
        const c = appeler(cadre, r0.cartes[i].entree + decalagePlein).cartes[i];
        expect(c.x).toBeGreaterThanOrEqual(z.x - 1e-6);
        expect(c.y).toBeGreaterThanOrEqual(z.y - 1e-6);
        expect(c.x + c.w).toBeLessThanOrEqual(z.x + z.w + 1e-6);
        expect(c.y + c.h).toBeLessThanOrEqual(z.y + z.h + 1e-6);
        const e = etiquetteDe(c);
        expect(e.x).toBeGreaterThanOrEqual(c.x - 1e-6);
        expect(e.x + e.w).toBeLessThanOrEqual(c.x + c.w + 1e-6);
        expect(e.y).toBeGreaterThanOrEqual(c.y - 1e-6);
        expect(e.y + e.h).toBeLessThanOrEqual(c.y + c.h + 1e-6);
        expect(e.x).toBeGreaterThanOrEqual(z.x - 1e-6);
        expect(e.x + e.w).toBeLessThanOrEqual(z.x + z.w + 1e-6);
        expect(e.y).toBeGreaterThanOrEqual(z.y - 1e-6);
        expect(e.y + e.h).toBeLessThanOrEqual(z.y + z.h + 1e-6);
      }
    }
  });

  it("vitesse constante : dérivée égale sur toute la durée (courte et longue)", () => {
    for (const cadre of CADRES) {
      for (const instants of [[0, 0.5, 1, 1.5, 2], [2, 5, 8]]) {
        const p = instants.map((t) => appeler(cadre, t));
        for (let i = 0; i < p.length - 1; i++) expect(position(p[i], 0)).toBeGreaterThan(position(p[i + 1], 0));
        for (let i = 1; i < p.length - 1; i++) {
          const d1 = position(p[i - 1], 0) - position(p[i], 0);
          const d2 = position(p[i], 0) - position(p[i + 1], 0);
          expect(d1).toBeCloseTo(d2, 6);
          for (let k = 0; k < p[i].cartes.length; k++) {
            const e1 = position(p[i - 1], k) - position(p[i], k);
            const e2 = position(p[i], k) - position(p[i + 1], k);
            expect(e1).toBeCloseTo(e2, 6);
          }
        }
      }
    }
  });

  it("angles bornés à ±8°, d'amplitude pleine et tirés de la graine", () => {
    expect(ANGLE_MAX_DEGRES).toBe(8);
    for (const graine of [0, 1, 42, 2027, 999_999]) {
      const r = appeler(CADRES[0], 1, { graine });
      for (const c of r.cartes) {
        const angle = etiquetteDe(c).angle;
        expect(angle).toBeGreaterThanOrEqual(-8);
        expect(angle).toBeLessThanOrEqual(8);
      }
    }
    // L'amplitude est réellement utilisée : sur un large échantillon de graines, les deux signes apparaissent et les
    // angles approchent les bornes littérales (si le facteur 2 disparaissait, le maximum tomberait vers 4).
    const angles: number[] = [];
    for (let graine = 0; graine < 400; graine++) {
      for (const c of appeler(CADRES[0], 1, { graine }).cartes) angles.push(etiquetteDe(c).angle);
    }
    expect(Math.max(...angles)).toBeGreaterThan(7.5);
    expect(Math.min(...angles)).toBeLessThan(-7.5);
    // Même graine → mêmes angles ; graines différentes → angles différents.
    const a = appeler(CADRES[0], 1, { graine: 1 });
    const b = appeler(CADRES[0], 1, { graine: 2 });
    expect(a.cartes.map((c) => c.etiquette?.angle)).not.toEqual(b.cartes.map((c) => c.etiquette?.angle));
    expect(appeler(CADRES[0], 1, { graine: 1 })).toEqual(a);
  });

  it("garde des textes : marque, pseudo, mot-dièse, adresse, plus de trois mots, vide → carte sans étiquette", () => {
    const refuses = ["Instagram", "@marie", "#ia", "www.exemple.fr", "sponsorisé", "un deux trois quatre"];
    const r = defileEtiquettes({ largeur: 1080, hauteur: 1920, cartes: refuses.length, etiquettes: refuses, t: 1, graine: 7 });
    expect(r.cartes).toHaveLength(refuses.length);
    for (const c of r.cartes) expect(c.etiquette).toBeNull();
    expect(MOTS_MAX_ETIQUETTE).toBe(3);

    // Chaînes vides, espaces et tabulation : refusées aussi (une étiquette vide ne doit jamais être dessinée).
    const vides = ["", "   ", "\t", "Avant", "un deux", "trois mots"];
    const rv = defileEtiquettes({ largeur: 1080, hauteur: 1920, cartes: vides.length, etiquettes: vides, t: 1, graine: 7 });
    for (const c of rv.cartes.slice(0, 3)) expect(c.etiquette).toBeNull();
    expect(rv.cartes[3].etiquette?.texte).toBe("Avant");
    expect(rv.cartes[4].etiquette?.texte).toBe("un deux");
    expect(rv.cartes[5].etiquette?.texte).toBe("trois mots");

    const ok = defileEtiquettes({ largeur: 1080, hauteur: 1920, cartes: 2, etiquettes: ["un deux trois", "Avant"], t: 1, graine: 7 });
    expect(ok.cartes[0].etiquette?.texte).toBe("un deux trois");
    expect(ok.cartes[1].etiquette?.texte).toBe("Avant");
    // Étiquette absente (moins de textes que de cartes) : carte neutre, sans erreur.
    expect(appeler(CADRES[0], 1, { cartes: 6 }).cartes[5].etiquette).toBeNull();
  });

  it("l'étiquette tombe quatre images après l'entrée réelle de sa carte", () => {
    expect(IMAGES_AVANT_ETIQUETTE).toBe(4);
    expect(DELAI_ETIQUETTE).toBeCloseTo(4 / 25, 12);
    expect(FPS_MOTION).toBe(25);
    for (const cadre of CADRES) {
      const zero = appeler(cadre, 0);
      const bord = cadre.disposition === "colonne" ? zero.zone.y + zero.zone.h : zero.zone.x + zero.zone.w;
      for (let i = 0; i < zero.cartes.length; i++) {
        const carte = zero.cartes[i];
        // L'entrée est le vrai franchissement de la zone : le bord d'attaque touche la limite à `carte.entree`.
        expect(position(appeler(cadre, carte.entree), i)).toBeCloseTo(bord, 6);
        // La carte s'allume à son entrée (entrée visible, pas seulement un champ).
        expect(appeler(cadre, carte.entree - 1e-6).cartes[i].opacite).toBe(0);
        expect(appeler(cadre, carte.entree + 0.05).cartes[i].opacite).toBeGreaterThan(0);

        const e = etiquetteDe(carte);
        expect(e.entree).toBeCloseTo(carte.entree + DELAI_ETIQUETTE, 12);
        // Avant son instant de chute : opacité nulle ; juste après : elle apparaît.
        expect(etiquetteDe(appeler(cadre, e.entree - 1e-6).cartes[i]).opacite).toBe(0);
        expect(etiquetteDe(appeler(cadre, e.entree + 0.05).cartes[i]).opacite).toBeGreaterThan(0);
        // Et elle tombe réellement : sa position relative à la carte descend vers sa position posée.
        expect(yRelatif(appeler(cadre, e.entree + 0.4).cartes[i])).toBeGreaterThan(yRelatif(appeler(cadre, e.entree).cartes[i]));
      }
    }
  });

  it("nombre de cartes borné à 2..6 (bornes littérales)", () => {
    expect(MIN_CARTES).toBe(2);
    expect(MAX_CARTES).toBe(6);
    expect(appeler(CADRES[0], 1, { cartes: 0 }).cartes).toHaveLength(2);
    expect(appeler(CADRES[0], 1, { cartes: 1 }).cartes).toHaveLength(2);
    expect(appeler(CADRES[0], 1, { cartes: 2, etiquettes: ["a", "b"] }).cartes).toHaveLength(2);
    // Fractionnaire : arrondi vers le bas (2,9 → 2 cartes).
    expect(appeler(CADRES[0], 1, { cartes: 2.9, etiquettes: ["a", "b"] }).cartes).toHaveLength(2);
    expect(appeler(CADRES[0], 1, { cartes: 99, etiquettes: ["a", "b", "c", "d", "e", "f"] }).cartes).toHaveLength(6);
    expect(appeler(CADRES[0], 1, { cartes: Number.NaN }).cartes).toHaveLength(2);
  });

  it("valeurs limites des gardes : replis 1080×1920, t = 0, graine = 0, cadre carré", () => {
    const base = { largeur: 1080, hauteur: 1920, cartes: 4, etiquettes: ETIQUETTES, t: 1, graine: 42 };
    const reference = defileEtiquettes(base);
    for (const largeur of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(defileEtiquettes({ ...base, largeur })).toEqual(reference);
    }
    for (const hauteur of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(defileEtiquettes({ ...base, hauteur })).toEqual(reference);
    }
    for (const t of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(defileEtiquettes({ ...base, t })).toEqual(defileEtiquettes({ ...base, t: 0 }));
    }
    for (const graine of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(defileEtiquettes({ ...base, graine })).toEqual(defileEtiquettes({ ...base, graine: 0 }));
    }
    // Seuil du cadre carré : largeur === hauteur → rangée (comparaison ≥), zone à 6 %.
    const carre = defileEtiquettes({ ...base, largeur: 1080, hauteur: 1080 });
    expect(carre.disposition).toBe("rangee");
    expect(carre.zone.x).toBeCloseTo(1080 * 0.06, 9);
    expect(carre.zone.y).toBeCloseTo(1080 * 0.06, 9);
    expect(carre.zone.w).toBeCloseTo(1080 * 0.88, 9);
    expect(carre.zone.h).toBeCloseTo(1080 * 0.88, 9);
  });

  it("déterministe", () => {
    for (const cadre of CADRES) {
      for (const t of INSTANTS) expect(appeler(cadre, t)).toEqual(appeler(cadre, t));
    }
    const a = defileEtiquettes({ largeur: 1080, hauteur: 1920, cartes: 4, etiquettes: ETIQUETTES, t: 1.3, graine: 17 });
    const b = defileEtiquettes({ largeur: 1080, hauteur: 1920, cartes: 4, etiquettes: ETIQUETTES, t: 1.3, graine: 17 });
    expect(a).toEqual(b);
  });

  it("sans vidéo : cartes neutres (aucune source reçue ni choisie)", () => {
    const r = appeler(CADRES[0], 1);
    for (const c of r.cartes) {
      expect(Object.keys(c)).not.toContain("src");
      expect(Object.keys(c)).not.toContain("source");
    }
    const source = readFileSync(join(__dirname, "../../../studio-rendu/compositions/commune/ecrans-couverture/DefileEtiquettes.tsx"), "utf8");
    expect(source).toMatch(/_ACTIVE = false/);
    expect(source).not.toContain("OffthreadVideo");
    expect(source).not.toMatch(/<Audio/);
    expect(source).not.toMatch(/from\s+["']@\//);
  });
});
