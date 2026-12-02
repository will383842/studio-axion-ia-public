/**
 * LOGOS-ANIMATIONS-v1 — tests du module pur d'animations de logos de marques.
 * Aucun rendu, aucun réseau : uniquement les fonctions de calcul.
 *
 * Les garanties testées sont celles de la fiche : nombres finis à chaque image, opacité nulle
 * hors fenêtre, visibilité réelle au milieu de la fenêtre, au plus 8 logos à la fois (boucle
 * comprise), espacement lisible, et traits de mouvement propres à chaque preset.
 */
import { describe, expect, it } from "vitest";
import {
  IDS_PRESETS,
  dureeTotaleImages,
  dureeTotaleSec,
  etatLogo,
  listerPresets,
  valeurPreset,
  type EtatLogo,
  type OptionsAnimation,
} from "../../src/briques/motion/logos-marques/animations";

const FPS = 30;
const CHAMPS = ["x", "y", "echelle", "rotation", "opacite", "flou"] as const;
const PRESETS_ATTENDUS = [
  "apparition-fondu-zoom",
  "apparition-ressort",
  "disparition-fondu",
  "un-par-un",
  "defilement-bandeau",
  "defilement-vertical",
  "grille-cascade",
  "orbite",
  "pile-cartes",
  "zoom-sur-un",
  "vague",
  "glisse-gauche-droite",
];
/** Largeur de base d'un logo dans `LogosAnimes` (22 % de la vue), pour le seuil d'espacement. */
const TAILLE_BASE = 22;
/**
 * Tolérance d'espacement : deux logos en cours de fondu peuvent se chevaucher un peu sans être
 * illisibles. Le seuil reste proportionnel à la taille et à l'opacité réelles de chacun, donc
 * deux logos pleinement visibles au même endroit (le défaut à éviter) sont toujours détectés.
 */
const TOLERANCE_ESPACEMENT = 0.8;

function verifierFinis(etat: EtatLogo, contexte: string): void {
  for (const champ of CHAMPS) {
    expect(Number.isFinite(etat[champ]), `${contexte} : ${champ} = ${String(etat[champ])}`).toBe(true);
  }
  expect(etat.opacite).toBeGreaterThanOrEqual(0);
  expect(etat.opacite).toBeLessThanOrEqual(1);
  expect(etat.echelle).toBeGreaterThanOrEqual(0);
  expect(etat.flou).toBeGreaterThanOrEqual(0);
}

/** Indices à couvrir : tous pour les petits totaux, sinon les premiers, le milieu et les derniers. */
function indicesCouverts(total: number): number[] {
  if (total <= 20) return Array.from({ length: total }, (_, indice) => indice);
  const candidats = [0, 1, 2, Math.floor(total / 2), total - 3, total - 2, total - 1];
  return [...new Set(candidats)].filter((indice) => indice >= 0 && indice < total);
}

/** Rythme et durée effective de la fenêtre visible d'un logo (déduits de la durée totale). */
function dureeFenetre(preset: string, total: number, options: OptionsAnimation = {}): { cadence: number; duree: number } {
  const definition = valeurPreset(preset);
  const cadence = options.decalage ?? definition.decalageSec;
  const totale = dureeTotaleSec(preset, total, options);
  return { cadence, duree: Math.max(0, totale - (total - 1) * cadence) };
}

interface LogoVisible {
  readonly etat: EtatLogo;
  readonly indice: number;
}

/**
 * Espacement minimal : distance au moins égale aux demi-largeurs cumulées des deux logos,
 * pondérées par leur opacité (un logo presque transparent peut passer près d'un autre).
 */
function verifierEspacement(visibles: readonly LogoVisible[], contexte: string): void {
  for (let a = 0; a < visibles.length; a += 1) {
    for (let b = a + 1; b < visibles.length; b += 1) {
      const etatA = visibles[a].etat;
      const etatB = visibles[b].etat;
      const distance = Math.hypot(etatA.x - etatB.x, etatA.y - etatB.y);
      const demiLargeurs = (etatA.echelle * etatA.opacite + etatB.echelle * etatB.opacite) * (TAILLE_BASE / 2);
      const exigence = TOLERANCE_ESPACEMENT * demiLargeurs;
      expect(
        distance,
        `${contexte} : logos ${visibles[a].indice}/${visibles[b].indice}, distance ${distance.toFixed(2)} < ${exigence.toFixed(2)}`,
      ).toBeGreaterThanOrEqual(exigence - 0.001);
    }
  }
}

function visiblesALImage(preset: string, total: number, image: number, options: OptionsAnimation = {}): LogoVisible[] {
  const visibles: LogoVisible[] = [];
  for (let indice = 0; indice < total; indice += 1) {
    const etat = etatLogo(preset, indice, total, image, FPS, options);
    if (etat.opacite > 0.01) visibles.push({ etat, indice });
  }
  return visibles;
}

describe("catalogue des presets", () => {
  it("au moins 10 presets, ids uniques et attendus", () => {
    const liste = listerPresets();
    expect(liste.length).toBeGreaterThanOrEqual(10);
    const ids = liste.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...PRESETS_ATTENDUS].sort());
    expect([...IDS_PRESETS].sort()).toEqual([...PRESETS_ATTENDUS].sort());
    for (const preset of liste) {
      expect(preset.nom.length).toBeGreaterThan(0);
      expect(preset.dureeSec).toBeGreaterThan(0);
      expect(preset.decalageSec).toBeGreaterThan(0);
      expect(preset.entreeSec).toBeGreaterThan(0);
      expect(preset.sortieSec).toBeGreaterThan(0);
    }
  });

  it("valeurPreset renvoie exactement le preset par défaut pour un id inconnu", () => {
    const defaut = valeurPreset(IDS_PRESETS[0]);
    const inconnu = valeurPreset("preset-inexistant");
    expect(inconnu).toBe(defaut);
    expect(inconnu.id).toBe(defaut.id);
    expect(inconnu.dureeSec).toBeGreaterThan(0);
    expect(inconnu.decalageSec).toBeGreaterThan(0);
  });
});

describe("etatLogo — robustesse", () => {
  it("nombres finis à CHAQUE image et CHAQUE indice (balayage complet d'un preset)", () => {
    const preset = "defilement-bandeau";
    for (const total of [1, 2, 5, 8, 9, 12, 139]) {
      const fin = dureeTotaleImages(preset, total, FPS);
      for (let image = -FPS; image <= fin + FPS; image += 1) {
        for (let indice = 0; indice < total; indice += 1) {
          verifierFinis(etatLogo(preset, indice, total, image, FPS), `${preset}, total ${total}, logo ${indice}, image ${image}`);
        }
      }
    }
  }, 60_000);

  it("nombres finis à chaque image pour tous les presets, derniers indices compris", () => {
    for (const preset of IDS_PRESETS) {
      for (const total of [1, 2, 5, 8, 9, 12, 139]) {
        const fin = dureeTotaleImages(preset, total, FPS);
        const indices = indicesCouverts(total);
        for (let image = -FPS; image <= fin + FPS; image += 1) {
          for (const indice of indices) {
            verifierFinis(etatLogo(preset, indice, total, image, FPS), `${preset}, total ${total}, logo ${indice}, image ${image}`);
          }
        }
      }
    }
  }, 60_000);

  it("ne lève pas et reste fini avec des entrées absurdes", () => {
    const cas: Array<[string | null, number, number, number, number]> = [
      ["inconnu", 0, 3, 0, FPS],
      ["apparition-ressort", Number.NaN, Number.NaN, Number.NaN, 0],
      ["orbite", Number.NEGATIVE_INFINITY, 0, Number.POSITIVE_INFINITY, -30],
      [null, -3, -1, -10, FPS],
    ];
    for (const [preset, indice, total, image, fps] of cas) {
      verifierFinis(etatLogo(preset, indice, total, image, fps), `cas ${String(preset)}`);
    }
  });

  it("un preset inconnu se comporte exactement comme le défaut", () => {
    const defaut = valeurPreset(IDS_PRESETS[0]);
    const image = Math.round(defaut.dureeSec * FPS * 0.5);
    expect(etatLogo("pas-un-preset", 1, 4, image, FPS)).toEqual(etatLogo(defaut, 1, 4, image, FPS));
    expect(etatLogo("pas-un-preset", 1, 4, image, FPS)).toEqual(etatLogo(IDS_PRESETS[0], 1, 4, image, FPS));
  });
});

describe("entrée et sortie propres", () => {
  it("opacité nulle avant l'entrée et après la sortie de chaque logo", () => {
    for (const preset of IDS_PRESETS) {
      for (const total of [8, 12]) {
        const { cadence, duree: fenetre } = dureeFenetre(preset, total);
        for (let indice = 0; indice < total; indice += 1) {
          const avant = Math.floor(indice * cadence * FPS) - 1;
          expect(etatLogo(preset, indice, total, avant, FPS).opacite, `${preset} logo ${indice} avant entrée`).toBe(0);

          const apres = Math.ceil((indice * cadence + fenetre) * FPS) + 1;
          expect(etatLogo(preset, indice, total, apres, FPS).opacite, `${preset} logo ${indice} après sortie`).toBe(0);
        }
      }
    }
  });

  it("chaque logo est réellement visible (opacité > 0.9, échelle > 0) au milieu de sa fenêtre", () => {
    for (const preset of IDS_PRESETS) {
      for (const total of [8, 12]) {
        const { cadence, duree } = dureeFenetre(preset, total);
        for (let indice = 0; indice < total; indice += 1) {
          const image = Math.round((indice * cadence + duree / 2) * FPS);
          const etat = etatLogo(preset, indice, total, image, FPS);
          expect(etat.opacite, `${preset}, logo ${indice}, milieu de fenêtre`).toBeGreaterThan(0.9);
          expect(etat.echelle, `${preset}, logo ${indice}, milieu de fenêtre`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("un-par-un : jamais deux logos visibles, et un vrai trou entre deux logos (rythme variable)", () => {
    // Sous-échantillonnage fin : un simple contact de fenêtres au bord d'une image ne suffit pas,
    // il faut au moins deux instants consécutifs où les deux logos sont totalement absents.
    const PAS_IMAGE = 0.25;
    for (const decalage of [0.2, 0.9, 1.15, 5]) {
      const options: OptionsAnimation = { decalage };
      const total = 12;
      const fin = dureeTotaleImages("un-par-un", total, FPS, options) + 1;
      const premier: number[] = new Array<number>(total).fill(Number.POSITIVE_INFINITY);
      const dernier: number[] = new Array<number>(total).fill(Number.NEGATIVE_INFINITY);
      const opaciteMax: number[] = new Array<number>(total).fill(0);
      for (let pas = 0; pas * PAS_IMAGE <= fin; pas += 1) {
        const image = pas * PAS_IMAGE;
        let visibles = 0;
        for (let indice = 0; indice < total; indice += 1) {
          const { opacite } = etatLogo("un-par-un", indice, total, image, FPS, options);
          if (opacite > 0.0001) {
            visibles += 1;
            premier[indice] = Math.min(premier[indice], image);
            dernier[indice] = Math.max(dernier[indice], image);
          }
          opaciteMax[indice] = Math.max(opaciteMax[indice], opacite);
        }
        expect(visibles, `décalage ${decalage}, image ${image} : ${visibles} logos visibles`).toBeLessThanOrEqual(1);
      }
      for (let indice = 0; indice < total; indice += 1) {
        expect(opaciteMax[indice], `décalage ${decalage} : logo ${indice} jamais nettement visible`).toBeGreaterThan(0.9);
      }
      for (let indice = 0; indice < total - 1; indice += 1) {
        let trou = 0;
        const debutPas = Math.floor(dernier[indice] / PAS_IMAGE) + 1;
        const finPas = Math.ceil(premier[indice + 1] / PAS_IMAGE) - 1;
        for (let pas = debutPas; pas <= finPas; pas += 1) {
          const image = pas * PAS_IMAGE;
          if (!(image > dernier[indice]) || !(image < premier[indice + 1])) continue;
          const a = etatLogo("un-par-un", indice, total, image, FPS, options).opacite;
          const b = etatLogo("un-par-un", indice + 1, total, image, FPS, options).opacite;
          if (a === 0 && b === 0) trou += 1;
        }
        expect(trou, `décalage ${decalage} : trou trop court entre les logos ${indice} et ${indice + 1}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe("lisibilité de la composition", () => {
  it("au plus 8 logos visibles à la fois (totaux 9, 10, 12, 20, 139 ; boucle comprise)", () => {
    for (const preset of IDS_PRESETS) {
      const definition = valeurPreset(preset);
      const modes: boolean[] = definition.boucle === true ? [false, true] : [false];
      for (const total of [9, 10, 12, 20, 139]) {
        for (const boucle of modes) {
          const options: OptionsAnimation = { boucle };
          const fin = dureeTotaleImages(preset, total, FPS, options);
          const limite = boucle ? fin * 2 : fin;
          const pas = total >= 100 ? 5 : 2;
          for (let image = 0; image <= limite; image += pas) {
            const visibles = visiblesALImage(preset, total, image, options);
            expect(visibles.length, `${preset}, total ${total}, boucle ${boucle}, image ${image}`).toBeLessThanOrEqual(8);
          }
        }
      }
    }
  });

  it("espacement minimal garanti entre tous les logos visibles (totaux 9, 12, 20)", () => {
    for (const preset of IDS_PRESETS) {
      for (const total of [9, 12, 20]) {
        const fin = dureeTotaleImages(preset, total, FPS);
        for (let image = 0; image <= fin; image += 3) {
          verifierEspacement(visiblesALImage(preset, total, image), `${preset}, total ${total}, image ${image}`);
        }
      }
    }
  });

  it("la boucle des défilements reste bornée à 8 logos, espacée, et montre chaque logo", () => {
    for (const preset of ["defilement-bandeau", "defilement-vertical"] as const) {
      for (const total of [20, 139]) {
        const options: OptionsAnimation = { boucle: true };
        const fin = dureeTotaleImages(preset, total, FPS, options);
        // Le cycle bouclé dure moins de deux passages : 2× la durée totale le couvre entièrement.
        const pleins = new Array<boolean>(total).fill(false);
        for (let image = 0; image <= fin * 2; image += 1) {
          const visibles = visiblesALImage(preset, total, image, options);
          expect(visibles.length, `${preset} boucle, total ${total}, image ${image}`).toBeLessThanOrEqual(8);
          verifierEspacement(visibles, `${preset} boucle, total ${total}, image ${image}`);
          for (const { etat, indice } of visibles) {
            verifierFinis(etat, `${preset} boucle, total ${total}, logo ${indice}, image ${image}`);
            if (etat.opacite > 0.9) pleins[indice] = true;
          }
        }
        expect(pleins.every(Boolean), `${preset} boucle : certains logos ne deviennent jamais visibles`).toBe(true);
      }
    }
  });

  it("la boucle optionnelle reste déterministe", () => {
    for (const preset of ["defilement-bandeau", "defilement-vertical"] as const) {
      const cycle = dureeTotaleImages(preset, 30, FPS);
      for (const image of [0, 17, cycle, cycle * 4 + 11]) {
        const etat = etatLogo(preset, 3, 30, image, FPS, { boucle: true });
        verifierFinis(etat, `${preset} boucle, image ${image}`);
        expect(etat).toEqual(etatLogo(preset, 3, 30, image, FPS, { boucle: true }));
      }
    }
  });
});

describe("traits de mouvement propres à chaque preset", () => {
  const total = 8;

  it("bandeau : le logo progresse d'un bord à l'autre", () => {
    const { duree } = dureeFenetre("defilement-bandeau", total);
    const debut = etatLogo("defilement-bandeau", 0, total, Math.round(0.15 * duree * FPS), FPS);
    const fin = etatLogo("defilement-bandeau", 0, total, Math.round(0.85 * duree * FPS), FPS);
    expect(debut.x).toBeGreaterThan(fin.x);
    expect(debut.y).toBe(50);
    expect(fin.y).toBe(50);
  });

  it("glisse-gauche-droite : entrée par la gauche puis sortie par la droite", () => {
    const { duree } = dureeFenetre("glisse-gauche-droite", total);
    const debut = etatLogo("glisse-gauche-droite", 0, total, Math.round(0.1 * duree * FPS), FPS);
    const fin = etatLogo("glisse-gauche-droite", 0, total, Math.round(0.9 * duree * FPS), FPS);
    expect(fin.x).toBeGreaterThan(debut.x);
  });

  it("orbite : l'angle tourne au fil du temps", () => {
    const { duree } = dureeFenetre("orbite", total);
    const debut = etatLogo("orbite", 0, total, Math.round(0.3 * duree * FPS), FPS);
    const fin = etatLogo("orbite", 0, total, Math.round(0.6 * duree * FPS), FPS);
    expect(Math.abs(fin.rotation - debut.rotation)).toBeGreaterThan(1);
    expect(debut.rotation).not.toBe(fin.rotation);
  });

  it("zoom-sur-un : le logo central grossit au centre, les autres restent périphériques", () => {
    const { duree } = dureeFenetre("zoom-sur-un", total);
    const entree = etatLogo("zoom-sur-un", 0, total, Math.round(0.05 * duree * FPS), FPS);
    const centre = etatLogo("zoom-sur-un", 0, total, Math.round(0.35 * duree * FPS), FPS);
    const sortie = etatLogo("zoom-sur-un", 0, total, Math.round(0.95 * duree * FPS), FPS);
    expect(centre.x).toBeCloseTo(50, 5);
    expect(centre.y).toBeCloseTo(50, 5);
    expect(centre.echelle).toBeGreaterThan(0.9);
    expect(centre.echelle).toBeGreaterThan(entree.echelle);
    expect(centre.echelle).toBeGreaterThan(sortie.echelle);
  });

  it("vague : l'oscillation verticale est réelle et l'abscisse reste stable", () => {
    const { duree } = dureeFenetre("vague", total);
    const haut = etatLogo("vague", 0, total, Math.round(0.4 * duree * FPS), FPS);
    const bas = etatLogo("vague", 0, total, Math.round(0.6 * duree * FPS), FPS);
    expect(Math.abs(haut.y - bas.y)).toBeGreaterThan(1);
    expect(haut.x).toBeCloseTo(bas.x, 5);
  });

  it("apparition-ressort : dépassement doux et borné (pas de rebond brusque)", () => {
    const fin = dureeTotaleImages("apparition-ressort", total, FPS);
    let echelleMax = 0;
    for (let image = 0; image <= fin; image += 1) {
      echelleMax = Math.max(echelleMax, etatLogo("apparition-ressort", 0, total, image, FPS).echelle);
    }
    // La cible est 0.5 : un léger dépassement est attendu, mais il reste faible.
    expect(echelleMax).toBeGreaterThan(0.5);
    expect(echelleMax).toBeLessThan(0.53);
  });
});
