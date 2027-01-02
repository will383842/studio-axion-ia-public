/**
 * MOUVEMENT COMMUN v4 (D-02). SEUL endroit, avec `briques-v4.tsx`, où `spring(` et `Easing.` sont permis
 * (`scripts/controle-mouvement.mjs`). Le mode « un seul mouvement » se lit dans les propriétés de la composition
 * (`mouvementUni`), jamais dans un réglage. Éteint : les valeurs d'avant, à l'identique.
 */
import { Easing, getInputProps, interpolate, spring } from "remotion";
import { chargerPoliceManrope, FAMILLE_MANROPE } from "../../../visuels/police-manrope";

/*
 * RECOPIES de `src/briques/charte/` : les plaquettes v4 n'importent aucune valeur de `src/` (essai `lot-i`), comme pour
 * la géométrie du registre. L'égalité avec la source est tenue par `tests/facecam-animee/mouvement-uni.test.ts`.
 */
export const COURBE_UNIE = [0.05, 0.7, 0.1, 1] as const;
export const TAILLE_DEPART = 0.92;
export const COULEURS_2027 = { orangeBrique: "#B23F16", corail: "#EB8560", texteClair: "#F7F3EA", encre: "#14100E", ivoire: "#FAF8F3", contour: "#2A2520" } as const;

/** Bézier cubique CSS (x1, y1, x2, y2) → y pour x dans ]0, 1[, par dichotomie. */
function bezier([x1, y1, x2, y2]: readonly [number, number, number, number]): (x: number) => number {
  const axe = (s: number, a: number, b: number) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
  return (x) => {
    let bas = 0;
    let haut = 1;
    for (let i = 0; i < 40; i++) {
      const s = (bas + haut) / 2;
      if (axe(s, x1, x2) < x) bas = s;
      else haut = s;
    }
    return axe((bas + haut) / 2, y1, y2);
  };
}

/** Lu À L'APPEL : au chargement du module, les propriétés ne sont pas encore fiables. Jamais d'exception. */
export function mouvementUni(): boolean {
  try {
    return (getInputProps() as { mouvementUni?: unknown } | undefined)?.mouvementUni === true;
  } catch {
    return false;
  }
}

const courbeUnie = bezier(COURBE_UNIE);

/** 0 → 1 sur la courbe, en `n` images ; ne dépasse jamais 1. */
export function entrer(k: number, n = 11): number {
  if (k <= 0) return 0;
  return k >= n ? 1 : Math.min(1, courbeUnie(k / n));
}
/** 1 → 0 en `n` images, départ lent puis chute (cube) : la sortie ne finit pas en miettes presque invisibles. */
export function sortir(k: number, n = 6): number {
  return 1 - Math.min(1, Math.max(0, k / n)) ** 3;
}
export const decaler = (rang: number, pas = 2): number => rang * pas;
export const taille = (p: number): number => TAILLE_DEPART + (1 - TAILLE_DEPART) * p;
/** Taille de départ d'une entrée : celle d'avant, ou 0,92 en mode uni. */
export const tailleDepart = (avant: number): number => (mouvementUni() ? TAILLE_DEPART : avant);

export const RESSORTS = {
  POP: { damping: 14, stiffness: 300, mass: 0.6 },
  CHUTE: { damping: 18, stiffness: 320, mass: 0.8 },
  CLAQUE: { damping: 20, stiffness: 500, mass: 0.5 },
  DESCENTE: { damping: 20, stiffness: 300, mass: 0.7 },
  GLISSE: { damping: 28, stiffness: 400, mass: 0.6 },
} as const;
export type NomRessort = keyof typeof RESSORTS;
export const IMAGES_UNI: Record<NomRessort, number> = { CLAQUE: 9, POP: 10, GLISSE: 11, CHUTE: 12, DESCENTE: 14 };

/** Ressort 0 → 1, `k` images après son départ (peut être décimal). Avant : 0. */
export function ressort(nom: NomRessort, k: number): number {
  if (k <= 0) return 0;
  if (mouvementUni()) return entrer(k, IMAGES_UNI[nom]);
  return spring({ frame: k, fps: 30, config: { ...RESSORTS[nom] } });
}

/** Progression 0 → 1 de l'image `i0` à `i0 + n`. */
export function courbe(i: number, i0: number, n: number, easing: (x: number) => number = (x) => x): number {
  return interpolate(i, [i0, i0 + n], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });
}

/* Les courbes d'avant, sous un nom : les communs les importent. */
export const sortieRetrecit = Easing.in(Easing.back(1.6));
export const aspire = Easing.in(Easing.cubic);
export const freinCubique = Easing.out(Easing.cubic);
export const remonteeDouce = Easing.out(Easing.back(1.3));
export const allerRetour = Easing.inOut(Easing.quad);

const IMAGES_SORTIE = 6;
/** Première image d'une sortie écrite « `n` images à partir de `i0` » : en mode uni, 6 images finies à la MÊME image. */
export const debutSortie = (i0: number, n: number): number => (mouvementUni() ? i0 + n - IMAGES_SORTIE : i0);
/** Avancement 0 → 1 de cette sortie. */
export function avancementSortie(i: number, i0: number, n: number, easing: (x: number) => number): number {
  return mouvementUni() ? 1 - sortir(i - debutSortie(i0, n), IMAGES_SORTIE) : courbe(i, i0, n, easing);
}

/** X-47b : la police d'une plaquette, lue à l'appel : la sienne, ou Manrope en mode uni (800 au plus). */
export function police(avant: string): string {
  if (!mouvementUni()) return avant;
  chargerPoliceManrope();
  return FAMILLE_MANROPE;
}
