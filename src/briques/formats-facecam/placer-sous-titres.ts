/**
 * HAUTEUR DES SOUS-TITRES D'APRÈS LE VISAGE (fiche D-04). PUR. La ligne passe sous le menton quand la zone du texte le
 * permet, ne couvre pas la bouche, et ne descend jamais sous les boutons des réseaux. Toutes les hauteurs sont en
 * pourcentages de l'image finale. Les positions d'aujourd'hui (`positionSousTitresFormat`) restent le point de départ.
 * Branché par l'habillage (`montage-facecam`) ; la chaîne reste à brancher (`pilotage/journal/D-04.md`).
 */
import { zoneTexte } from "@/reseaux/zone-texte";
import { CADRAGE_FORMATS, type PlanFormat } from "./cadrage";
import { AIR_JONCTION_PX, dispositionEcranPartage, placementPersonne } from "./ecran-partage";
import { DIMENSIONS_FACECAM, type RatioFacecam } from "./ratios";
import { hauteurLettrePx, positionSousTitresFormat } from "./sous-titres";

/** Air sous le menton, en % de la hauteur. */
export const MARGE_MENTON_PCT = 3;
/** Air minimal sous la bouche quand la ligne doit couvrir un peu le menton. */
const AIR_BOUCHE_PCT = 1;
/** Lettre réduite, pour toute la vidéo ou pour rien. */
const LETTRE_REDUITE = 0.85;
/** Plus petite lettre admise, en px sur 1 080 de large. */
const LETTRE_MIN_PX = 48;

export interface VisageImage {
  bouchePct: number;
  mentonPct: number;
  cheveuxPct: number;
}

export interface Placement {
  centrePct: number;
  echelle: 1 | 0.85;
  tient: boolean;
  raison?: "menton" | "bouche";
}

type Position = "bas" | "milieu";

export interface LigneSousTitres {
  debutSec: number;
  finSec: number;
  centrePct: number;
  tient: boolean;
  /** La même sur toutes les lignes d'une vidéo. */
  echelle: 1 | 0.85;
}

const demiLignePx = (ratio: RatioFacecam, echelle: number): number => 0.6 * hauteurLettrePx(ratio) * echelle;
const enDessous = (x: number): number => Math.floor(x * 10 + 1e-6) / 10;
const auDessus = (x: number): number => Math.ceil(x * 10 - 1e-6) / 10;

/** Placement à une taille de lettre donnée. */
function placer(ratio: RatioFacecam, visage: VisageImage, position: Position, echelle: 1 | 0.85, taille = 1): Placement {
  const demi = (demiLignePx(ratio, echelle * taille) * 100) / DIMENSIONS_FACECAM[ratio].hauteur;
  const zone = zoneTexte(ratio);
  const limite = enDessous(100 - zone.bas - demi);
  const habituel = positionSousTitresFormat(ratio, position === "bas" ? visage.bouchePct : undefined);
  const voulu = Math.max(Math.min(habituel, limite), auDessus(visage.mentonPct + MARGE_MENTON_PCT + demi));
  if (voulu <= limite) return { centrePct: voulu, echelle, tient: true };
  if (limite - demi >= visage.bouchePct + AIR_BOUCHE_PCT) return { centrePct: limite, echelle, tient: false, raison: "menton" };
  const dessus = enDessous(visage.cheveuxPct - demi);
  if (dessus - demi >= zone.haut && dessus <= limite) return { centrePct: dessus, echelle, tient: true };
  return { centrePct: limite, echelle, tient: false, raison: "bouche" };
}

/**
 * Hauteur de la ligne pour une image. Visage introuvable : la position d'aujourd'hui. La lettre à 85 % n'est proposée
 * que si elle fait tenir. `x.animationBas` est réservé : aucune animation n'occupe encore le bas de l'image.
 */
export function placerSousTitres(ratio: RatioFacecam, visage: VisageImage | null, position: Position, x?: { animationBas?: boolean }): Placement {
  void x;
  if (!visage) return { centrePct: positionSousTitresFormat(ratio), echelle: 1, tient: true };
  const pleine = placer(ratio, visage, position, 1);
  if (pleine.tient) return pleine;
  const reduite = placer(ratio, visage, position, LETTRE_REDUITE);
  return reduite.tient ? reduite : pleine;
}

const visageDe = (p: PlanFormat): VisageImage => ({
  bouchePct: (p.yeuxHauteur + CADRAGE_FORMATS.boucheSousYeux * p.visage[3]) * 100,
  mentonPct: (p.yeuxHauteur + CADRAGE_FORMATS.mentonSousYeux * p.visage[3]) * 100,
  // Cheveux compris, comme pour l'écran partagé des déclinaisons.
  cheveuxPct: (p.visage[1] - 0.12 * p.visage[3]) * 100,
});

/**
 * Une hauteur par groupe de mots, d'après le plan qui le recouvre le plus ; les groupes voisins à la même hauteur ne
 * font qu'un passage. La ligne ne bouge donc jamais au milieu d'un groupe. `taille` : multiplicateur de lettre demandé
 * (D-23) ; la réduction n'est pas prise si elle ferait passer la lettre sous 48 px sur 1 080 de large.
 */
export function lignesParPlan(ratio: RatioFacecam, plans: readonly PlanFormat[], groupes: readonly { debutSec: number; finSec: number }[], position: Position, taille = 1): LigneSousTitres[] {
  const places = groupes.flatMap((g) => {
    let choisi: PlanFormat | undefined;
    let plus = 0;
    for (const p of plans) {
      const commun = Math.min(p.finSec, g.finSec) - Math.max(p.debutSec, g.debutSec);
      if (commun > plus) [choisi, plus] = [p, commun];
    }
    return choisi ? [{ g, visage: visageDe(choisi) }] : [];
  });
  const pleins = places.map((x) => placer(ratio, x.visage, position, 1, taille));
  const reduits = places.map((x) => placer(ratio, x.visage, position, LETTRE_REDUITE, taille));
  const lisible = hauteurLettrePx(ratio) * taille * LETTRE_REDUITE >= (LETTRE_MIN_PX * DIMENSIONS_FACECAM[ratio].largeur) / 1080;
  const reduire = lisible && pleins.some((p) => !p.tient) && reduits.every((r) => r.tient);
  const retenus = reduire ? reduits : pleins;
  const lignes: LigneSousTitres[] = [];
  places.forEach(({ g }, i) => {
    const { centrePct, tient, echelle } = retenus[i];
    const avant = lignes[lignes.length - 1];
    if (avant && avant.centrePct === centrePct && avant.tient === tient) avant.finSec = g.finSec;
    else lignes.push({ debutSec: g.debutSec, finSec: g.finSec, centrePct, tient, echelle });
  });
  return lignes;
}

/**
 * Écran partagé vertical : la ligne juste sous la carte, et la personne descendue d'autant. `yeux` et `tete` en pixels
 * de l'image pré-cadrée. `tient: false` : la ligne couvre le haut des cheveux (ni les yeux, ni la bouche).
 */
export function partageVertical(yeux: { yeuxX: number; yeuxY: number }, tete: { haut: number; bas: number }): { sourceY: number; centrePct: number; tient: boolean } {
  const d = dispositionEcranPartage("9:16");
  const carte = d.type === "haut" ? d.hauteurCarte : 0;
  const demi = demiLignePx("9:16", 1);
  const centre = carte + AIR_JONCTION_PX + demi;
  const placement = placementPersonne("9:16", yeux, tete, 2 * demi + AIR_JONCTION_PX);
  const sourceY = "sourceY" in placement ? placement.sourceY : 0;
  const cheveux = carte + tete.haut - sourceY;
  return { sourceY, centrePct: Math.round((centre * 1000) / DIMENSIONS_FACECAM["9:16"].hauteur) / 10, tient: cheveux >= centre + demi };
}
