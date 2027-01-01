/**
 * X-17 : LA FIN DE MARQUE du face caméra. PUR.
 * Trois secondes de plus après le montage, couvertes par une carte plein écran : la composition sait déjà tenir la
 * dernière image d'une piste trop courte et compléter le son. La piste montée garde sa durée.
 * La chaîne ne lit que la marque figée au lancement (`entrees.facecamFin`), jamais le réglage.
 */
import { MARQUE, SLOGAN } from "@/briques/charte/slogan";
import { DIMENSIONS_FACECAM, nomRatio } from "@/briques/formats-facecam";
import type { RatioFacecam } from "@/briques/formats-facecam";
import type { EtatHabillage } from "./chaine";
import type { HabillageFacecam, RenduCarte } from "./habillage";

export const DUREE_FIN_SEC = 3;
/** En dessous, la fin pèserait trop lourd dans la vidéo : elle n'est pas posée. */
export const DUREE_MIN_POUR_FIN_SEC = 15;

const BRIQUE = "La fin de marque";

export function finDemandee(entrees: unknown): boolean {
  return (entrees as { facecamFin?: { marque?: unknown } } | undefined)?.facecamFin?.marque === 1;
}

export function estCarteDeFin(cle: string): boolean {
  return /\/fin-\d+x\d+\.mp4$/.test(cle);
}

type EtatBase = EtatHabillage["base"];

export function aLaFin(base: Pick<EtatBase, "supplements">): boolean {
  return !!base.supplements?.cartesPleinEcran?.some((x) => estCarteDeFin(x.carteCle));
}

const avecDernierPlan = <P extends { finSec: number }>(plans: P[], finSec: number): P[] => plans.map((p, i) => (i === plans.length - 1 ? { ...p, finSec } : p));

/** Ajoute la carte et 3 s, en DERNIER : les cartes et les sous-titres sont déjà réglés sur la durée d'avant. */
export function avecFin(h: HabillageFacecam, x: { ratio: RatioFacecam; prefixe: string }): HabillageFacecam {
  const debutSec = h.entree.dureeSec!;
  const finSec = +(debutSec + DUREE_FIN_SEC).toFixed(3);
  const { largeur, hauteur } = DIMENSIONS_FACECAM[x.ratio];
  const id = `fin-${nomRatio(x.ratio)}`;
  const cle = `${x.prefixe}/${id}.mp4`;
  const carte: RenduCarte = {
    id,
    cle,
    parametres: { composition: "CarteFinAxion", proprietes: { largeur, hauteur, dureeSec: DUREE_FIN_SEC, adresse: MARQUE, slogan: SLOGAN } } as unknown as RenduCarte["parametres"],
    repli: false,
    erreurs: [],
  };
  return {
    ...h,
    cartes: [...h.cartes, carte],
    entree: { ...h.entree, dureeSec: finSec, plans: avecDernierPlan(h.entree.plans!, finSec), cartesPleinEcran: [...(h.entree.cartesPleinEcran ?? []), { debutSec, finSec, carteCle: cle }] },
  };
}

/** La fin si la commande la porte ; sinon l'habillage tel quel, et une ligne quand elle était voulue. */
export function finDeChaine(h: HabillageFacecam, entrees: unknown, prefixe: string, sauter: (brique: string, message: string) => void): HabillageFacecam {
  if (!(entrees as { facecamFin?: unknown } | undefined)?.facecamFin) return h;
  if (!finDemandee(entrees)) {
    sauter(BRIQUE, "La fin de marque n'a pas pu être posée.");
    return h;
  }
  if (h.entree.dureeSec! < DUREE_MIN_POUR_FIN_SEC) {
    sauter(BRIQUE, `La fin de marque n'est pas posée sur une vidéo de moins de ${DUREE_MIN_POUR_FIN_SEC} secondes.`);
    return h;
  }
  return avecFin(h, { ratio: "9:16", prefixe });
}

/** La carte a raté : la durée d'avant, sinon la vidéo finirait par 3 s de visage figé. */
export function sansFin<B extends EtatBase>(base: B): B {
  if (!aLaFin(base)) return base;
  const dureeSec = +(base.dureeSec - DUREE_FIN_SEC).toFixed(3);
  return {
    ...base,
    dureeSec,
    plans: avecDernierPlan(base.plans, dureeSec),
    supplements: { ...base.supplements, cartesPleinEcran: base.supplements!.cartesPleinEcran!.filter((x) => !estCarteDeFin(x.carteCle)) },
  };
}
