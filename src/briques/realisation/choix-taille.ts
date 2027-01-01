/**
 * CHOIX DE LA TAILLE D'UN PLAN (C-11) : large (100), moyen (115) ou serré (130) avec une seule caméra. PUR, sans
 * hasard. Ne sert que quand 130 est permis ; sinon `index.ts` garde son alternance 100 / 115.
 * N'importe `index.ts` que pour ses types (import en rond).
 */
import type { CadreSource, TaillePlan } from "./index";
import { mediane, type EchantillonMain, type EchantillonVisage } from "./piste";

/** Agrandissement réel toléré (même valeur que `CADRAGE_FORMATS.agrandissementMax`). */
export const AGRANDISSEMENT_MAX = 1.16;
/** Au plus un plan serré sur quatre. */
export const SERRE_UN_SUR = 4;

/** Les pixels pairs font bouger le rapport de quelques millièmes. */
const TOLERANCE = 0.005;
const YEUX_SERRE = { min: 0.28, max: 0.4 };
/** Une main est repérée par un point : la paume dépasse autour. Part de la largeur et de la hauteur du cadre. */
const MARGE_MAIN = 0.05;

type Dimensions = { largeur: number; hauteur: number };

/** Pixels de sortie par pixel de la source (1 = taille réelle). */
export function agrandissementReel(taille: TaillePlan, source: Dimensions, sortie: Dimensions): number {
  const ratio = sortie.largeur / sortie.hauteur;
  const base = source.largeur / source.hauteur > ratio ? source.hauteur : source.largeur / ratio;
  return sortie.hauteur / (base / (taille / 100));
}

/**
 * La taille la plus serrée permise. 115 l'est toujours (à 100 seulement, chaque coupe serait une saute) ; 130
 * dépend de la prise.
 */
export function tailleMaxPermise(demandee: TaillePlan, source: Dimensions, sortie: Dimensions): TaillePlan {
  return demandee === 130 && agrandissementReel(130, source, sortie) <= AGRANDISSEMENT_MAX + TOLERANCE ? 130 : 115;
}

/** Le cadre serré garde-t-il le visage entier, les mains levées et les yeux à leur place ? Dans le doute : non. */
export function serrePossible(o: { cadre: CadreSource; source: Dimensions; visage?: EchantillonVisage[]; mains?: EchantillonMain[] }): boolean {
  const vus = (o.visage ?? []).filter((v) => v.confiance > 0);
  if (!vus.length) return false;
  const { x, y, largeur, hauteur } = o.cadre;
  const [gauche, haut, l, h] = [0, 1, 2, 3].map((i) => mediane(vus.map((v) => v.boite[i])));
  if (gauche * o.source.largeur < x || (gauche + l) * o.source.largeur > x + largeur) return false;
  if (haut * o.source.hauteur < y || (haut + h) * o.source.hauteur > y + hauteur) return false;
  const yeux = (mediane(vus.map((v) => v.yeuxY)) * o.source.hauteur - y) / hauteur;
  if (yeux < YEUX_SERRE.min || yeux > YEUX_SERRE.max) return false;
  const [mx, my] = [MARGE_MAIN * largeur, MARGE_MAIN * hauteur];
  return (o.mains ?? []).every((m) => {
    if (m.y >= haut + h) return true; // sous le menton : la main n'est pas levée
    const [px, py] = [m.x * o.source.largeur, m.y * o.source.hauteur];
    return px >= x + mx && px <= x + largeur - mx && py >= y + my && py <= y + hauteur - my;
  });
}

/** Taille du plan suivant. Deux plans voisins diffèrent toujours (tous les écarts font au moins 12 %). */
export function choisirTaille(o: { passees: readonly TaillePlan[]; type: "coupe" | "punch-in"; important: boolean; debutPhrase: boolean; maxi: TaillePlan; serreOk: boolean }): TaillePlan {
  const precedente = o.passees.at(-1);
  if (precedente === undefined) return 100;
  const serreLibre = o.maxi === 130 && o.serreOk && !o.passees.slice(1 - SERRE_UN_SUR).includes(130);
  // Une phrase après une coupe s'ouvre en large ; un mot important monte au serré ; le reste alterne avec le moyen.
  const ouvreLarge = o.type === "coupe" && o.debutPhrase && precedente !== 100;
  let taille: TaillePlan = ouvreLarge ? 100 : precedente === 115 ? 100 : 115;
  if (o.important && serreLibre && !(o.type === "coupe" && o.debutPhrase)) taille = 130;
  // Après A-B-A-B, pas une troisième fois : l'autre taille, si elle est permise.
  const [a, b, c, d] = o.passees.slice(-4);
  if (!ouvreLarge && o.passees.length >= 4 && a === c && b === d && taille === a) {
    const autre = ([100, 115, 130] as const).find((t) => t !== a && t !== b);
    if (autre && (autre !== 130 || serreLibre)) taille = autre;
  }
  return taille;
}
