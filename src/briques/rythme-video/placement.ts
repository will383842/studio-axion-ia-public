/**
 * PLACEMENT DES EFFETS — fiche 04 du plan des effets V4 (Studio Axion IA).
 *
 * « Où poser chaque portée » : `placer` rend le rectangle (en % du cadre) où un effet d'une portée donnée peut vivre,
 * dans un format donné, sans jamais recouvrir le visage ni la bande des sous-titres, et toujours à l'intérieur de la
 * zone sûre du format. `null` quand il n'y a pas de place — ou quand la portée n'a pas de rectangle du tout.
 *
 * Règles de la fiche 04 :
 *  - 9:16, 4:5, 1:1 : un calque se pose dans la MOITIÉ HAUTE du cadre, hors visage (le plus grand rectangle libre) ;
 *  - 16:9 : un calque se pose dans la bande LATÉRALE du visage la plus large (à gauche ou à droite) ;
 *  - « plein-cadre » et « enveloppe-video » : la zone sûre entière — ces portées recouvrent le cadre par nature, le
 *    visage et les sous-titres sont dessinés par-dessus ; la règle « jamais de recouvrement » ne concerne que les calques ;
 *  - « coupe » et « camera » : aucun rectangle (`null`) — l'une vit à la coupe, l'autre dans le cadre, pas dans une boîte.
 *
 * Ce que le placement ne décide pas : la durée, le style, le texte de l'effet. Il ne lit que la géométrie : la zone
 * sûre du format (`briques/formats-facecam/zones`), la zone du visage (`briques/plan-scenes/zones`) et la bande des
 * sous-titres (`briques/plan-scenes-generateurs/dessin-facecam`, la même que le filtre du plan de scènes).
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`, aucune exception. Deux appels identiques rendent le même
 * rectangle. Les rectangles sont en POURCENTAGE du cadre (0-100), origine en haut à gauche, comme `ZONE_VISAGE`.
 */
import { DIMENSIONS_FACECAM, estRatioFacecam, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { zoneSure } from "@/briques/formats-facecam/zones";
import type { FormatPlan } from "@/briques/plan-scenes/schema";
import { bandeSousTitres } from "@/briques/plan-scenes-generateurs/dessin-facecam";
import { ZONE_VISAGE, type Rectangle } from "@/briques/plan-scenes/zones";
import type { PorteeEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";

export type { Rectangle };

/** Moitié haute du cadre : en 9:16, 4:5 et 1:1, un calque s'y pose (en % de la hauteur). */
export const MOITIE_HAUTE_PCT = 50;

/** Côté minimal d'une place (en % du cadre) : en dessous, ce n'est plus une place et `placer` rend `null`. */
export const COTE_MIN_PCT = 5;

/** Portées sans rectangle : elles vivent à la coupe ou dans le cadre, jamais dans une boîte. */
export const PORTEES_SANS_RECTANGLE: readonly PorteeEffet[] = ["coupe", "camera"];

/** Portées qui recouvrent le cadre : leur rectangle est la zone sûre entière. */
export const PORTEES_PLEIN_CADRE: readonly PorteeEffet[] = ["plein-cadre", "enveloppe-video"];

/** Ce que l'appelant peut préciser ; tout est facultatif (défauts : le visage du studio, les sous-titres de la recette). */
export interface OptionsPlacement {
  /** Zone du visage à ne jamais recouvrir, en % du cadre ; par défaut `ZONE_VISAGE`. */
  visage?: Rectangle;
  /** Centre de la bande des sous-titres, en % de la hauteur ; par défaut celui de la recette du face caméra. */
  sousTitresCentrePct?: number;
}

/* --- Outils internes (aucun n'est exporté : le contrat de la fiche 04 est `placer`) ----------------------------- */

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Arrondi au centième de pourcent. */
const centieme = (v: number): number => Math.round(v * 100) / 100;

/** Au centième au-dessus (le bord gauche ou haut d'un rectangle qu'on rétrécit). */
const centiemeAuDessus = (v: number): number => Math.ceil(v * 100 - 1e-6) / 100;

/** Au centième en dessous (le bord droit ou bas d'un rectangle qu'on rétrécit, ou qu'on élargit). */
const centiemeEnDessous = (v: number): number => Math.floor(v * 100 + 1e-6) / 100;

const bordDroit = (r: Rectangle): number => r.x + r.largeur;
const bordBas = (r: Rectangle): number => r.y + r.hauteur;

/** Un rectangle utilisable : quatre nombres finis et deux côtés strictement positifs. */
const utilisable = (r: Rectangle | undefined | null): r is Rectangle =>
  !!r && fini(r.x) && fini(r.y) && fini(r.largeur) && fini(r.hauteur) && r.largeur > 0 && r.hauteur > 0;

/** Recouvrement STRICT (en %) : deux rectangles qui se touchent bord à bord ne se recouvrent pas. */
const seRecouvrentPct = (a: Rectangle, b: Rectangle): boolean =>
  a.x < bordDroit(b) && b.x < bordDroit(a) && a.y < bordBas(b) && b.y < bordBas(a);

/** Arrondi vers l'intérieur : le rectangle rendu tient dans celui calculé (donc dans la zone sûre, hors obstacles). */
function arrondiInterieur(r: Rectangle): Rectangle {
  const x = centiemeAuDessus(r.x);
  const y = centiemeAuDessus(r.y);
  const droite = centiemeEnDessous(bordDroit(r));
  const bas = centiemeEnDessous(bordBas(r));
  return { x, y, largeur: centieme(droite - x), hauteur: centieme(bas - y) };
}

/* --- Géométrie du cadre ----------------------------------------------------------------------------------------- */

/** Zone sûre d'un format, en % du cadre (l'union des réseaux qui le publient et du plancher, lue en fraction). */
export function zoneSurePct(ratio: RatioFacecam): Rectangle {
  const z = zoneSure(ratio);
  const gauche = centiemeAuDessus(z.gauche * 100);
  const haut = centiemeAuDessus(z.haut * 100);
  const droite = centiemeEnDessous(100 - centiemeAuDessus(z.droite * 100));
  const bas = centiemeEnDessous(100 - centiemeAuDessus(z.bas * 100));
  return { x: gauche, y: haut, largeur: centieme(droite - gauche), hauteur: centieme(bas - haut) };
}

/** Bande des sous-titres d'un format, en % du cadre : même calcul que le filtre du plan de scènes (pleine largeur). */
export function bandeSousTitresPct(ratio: RatioFacecam, centrePct?: number): Rectangle {
  const format: FormatPlan = { ...DIMENSIONS_FACECAM[ratio], fps: 25 };
  const bande = bandeSousTitres(ratio, format, fini(centrePct) ? centrePct : undefined);
  const y = Math.min(100, Math.max(0, fini(bande?.y) ? bande.y : 0));
  const hauteur = Math.min(100 - y, Math.max(0, fini(bande?.hauteur) ? bande.hauteur : 0));
  return { x: 0, y, largeur: 100, hauteur };
}

/** La bande élargie au centième : l'obstacle que `placer` retire, pour qu'un calque arrondi ne la touche jamais. */
const bandeObstacle = (bande: Rectangle): Rectangle => {
  const y = centiemeEnDessous(bande.y);
  const bas = centiemeAuDessus(bordBas(bande));
  return { x: 0, y, largeur: 100, hauteur: centieme(bas - y) };
};

/** Zone du visage retenue : celle donnée si elle est utilisable, sinon celle du studio (`ZONE_VISAGE`). */
function visageRetenu(visage: Rectangle | undefined): Rectangle {
  return utilisable(visage) ? { x: visage.x, y: visage.y, largeur: visage.largeur, hauteur: visage.hauteur } : { ...ZONE_VISAGE };
}

/**
 * Aire de recherche d'un calque : la bande latérale la plus large du visage en 16:9 (la gauche à égalité, pour que
 * le résultat ne dépende que des entrées), la moitié haute du cadre partout ailleurs.
 */
function aireCalque(ratio: RatioFacecam, zone: Rectangle, visage: Rectangle): Rectangle {
  if (ratio === "16:9") {
    const bordVisage = bordDroit(visage);
    const debutDroite = Math.max(zone.x, bordVisage);
    const gauche: Rectangle = { x: zone.x, y: zone.y, largeur: Math.max(0, Math.min(bordDroit(zone), visage.x) - zone.x), hauteur: zone.hauteur };
    const droite: Rectangle = { x: debutDroite, y: zone.y, largeur: Math.max(0, bordDroit(zone) - debutDroite), hauteur: zone.hauteur };
    return droite.largeur > gauche.largeur ? droite : gauche;
  }
  // La moitié haute, et jamais plus bas que le bas de la zone sûre. Cette borne n'est jamais atteinte aujourd'hui (le
  // bas de la zone sûre vaut 70 % en 9:16 et 88 % ailleurs, donc toujours au-dessus de 50 %), mais elle garde la règle
  // « un calque se pose dans la moitié haute » si un registre de réseau descendait un jour le plancher de la zone sûre.
  const bas = Math.min(bordBas(zone), MOITIE_HAUTE_PCT);
  return { x: zone.x, y: zone.y, largeur: zone.largeur, hauteur: Math.max(0, bas - zone.y) };
}

/** Les quatre morceaux d'un rectangle une fois retiré ce qu'un obstacle en recouvre (coupe en guillotine). */
function couper(c: Rectangle, o: Rectangle): Rectangle[] {
  const haut = Math.min(bordBas(c), o.y);
  const bas = Math.max(c.y, bordBas(o));
  const gauche = Math.min(bordDroit(c), o.x);
  const droite = Math.max(c.x, bordDroit(o));
  return [
    { x: c.x, y: c.y, largeur: c.largeur, hauteur: haut - c.y },
    { x: c.x, y: bas, largeur: c.largeur, hauteur: bordBas(c) - bas },
    { x: c.x, y: c.y, largeur: gauche - c.x, hauteur: c.hauteur },
    { x: droite, y: c.y, largeur: bordDroit(c) - droite, hauteur: c.hauteur },
  ];
}

/**
 * Morceaux libres d'une aire : on y retire, obstacle par obstacle, ce que chacun recouvre (quatre morceaux à chaque
 * coupe). Une coupe retire TOUT ce que l'obstacle recouvre : un tour suffit donc par obstacle, plus un tour pour
 * constater qu'il ne reste plus rien — la boucle est bornée par le nombre d'obstacles, jamais par un nombre en dur.
 * La fonction rend toujours, même sur une entrée biscornue.
 */
function morceauxLibres(aire: Rectangle, obstacles: readonly Rectangle[]): Rectangle[] {
  let candidats: Rectangle[] = [aire];
  for (let tour = 0; tour <= obstacles.length; tour += 1) {
    const recouvert = (c: Rectangle): Rectangle | undefined => obstacles.find((o) => seRecouvrentPct(c, o));
    if (!candidats.some(recouvert)) break;
    candidats = candidats.flatMap((c) => {
      const o = recouvert(c);
      return o ? couper(c, o) : [c];
    }).filter((c) => c.largeur > 0 && c.hauteur > 0);
  }
  // Postcondition : aucun morceau rendu ne recouvre un obstacle. Elle est vraie par construction (la boucle ne sort
  // qu'une fois tous les morceaux libres) ; elle est gardée pour que « jamais de recouvrement » tienne même si la
  // borne de tours était atteinte un jour.
  return candidats.filter((c) => !obstacles.some((o) => seRecouvrentPct(c, o)));
}

/** La plus grande place utilisable d'une liste (à aire égale, la première : le résultat ne dépend que des entrées). */
function plusGrandePlace(morceaux: readonly Rectangle[]): Rectangle | null {
  let meilleure: Rectangle | null = null;
  for (const morceau of morceaux) {
    if (morceau.largeur < COTE_MIN_PCT || morceau.hauteur < COTE_MIN_PCT) continue;
    if (!meilleure || morceau.largeur * morceau.hauteur > meilleure.largeur * meilleure.hauteur) meilleure = morceau;
  }
  return meilleure;
}

/** Les cinq portées du contrat (la liste sert de garde : une portée inconnue rend `null`, jamais une exception). */
const PORTEES_CONNUES: readonly string[] = [...PORTEES_SANS_RECTANGLE, ...PORTEES_PLEIN_CADRE, "calque"];

const estPortee = (valeur: unknown): valeur is PorteeEffet => typeof valeur === "string" && PORTEES_CONNUES.includes(valeur);

/* --- Le contrat de la fiche 04 ---------------------------------------------------------------------------------- */

/**
 * Où poser un effet de portée `portee` dans un cadre de ratio `ratio` : un rectangle en % du cadre, ou `null`.
 *
 * `null` pour « coupe » et « camera » (aucun rectangle), pour un ratio ou une portée inconnus, et quand le visage et
 * les sous-titres ne laissent aucune place utilisable. Ne lève jamais : une option illisible est ignorée, jamais une
 * exception (le visage retombe sur `ZONE_VISAGE`, le centre des sous-titres sur celui de la recette).
 */
export function placer(portee: PorteeEffet, ratio: RatioEffet, options: OptionsPlacement = {}): Rectangle | null {
  if (!estPortee(portee) || !estRatioFacecam(ratio)) return null;
  const zone = zoneSurePct(ratio);
  if (PORTEES_PLEIN_CADRE.includes(portee)) return zone;
  if (PORTEES_SANS_RECTANGLE.includes(portee)) return null;

  const visage = visageRetenu(options?.visage);
  const bande = bandeObstacle(bandeSousTitresPct(ratio, options?.sousTitresCentrePct));
  // Une aire d'un côté nul (16:9 avec un visage qui remplit le cadre) ne rend aucun morceau utilisable : le `null`
  // vient de `plusGrandePlace`, qui écarte tout morceau plus petit que `COTE_MIN_PCT`. Aucun cas particulier ici.
  const aire = aireCalque(ratio, zone, visage);

  const obstacles = [visage, bande].filter((o) => utilisable(o) && seRecouvrentPct(o, aire));
  // L'arrondi se fait avant le choix : la place rendue est celle qui a été mesurée, jamais une place rétrécie après coup.
  return plusGrandePlace(morceauxLibres(aire, obstacles).map(arrondiInterieur));
}
