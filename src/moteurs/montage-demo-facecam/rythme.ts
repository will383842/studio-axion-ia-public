/**
 * RYTHME DE LA DÉMO FACECAM — fiche 31 du plan des effets V4 : brancher l'interrupteur `rythmeVideo.demo-facecam`.
 *
 * Même schéma que le face caméra (`moteurs/montage-facecam/rythme.ts`) : le réglage est lu par `lireReglageRythme` (seul
 * lecteur des clés en base), INJECTÉ (`deps.lire`) pour que la décision se teste sans dépôt. ÉTEINT (le défaut : `null`),
 * la chaîne de la démo garde exactement ce qu'elle faisait avant la fiche : aucune pose. ALLUMÉ, le cran du dosage de
 * l'animation donne le niveau (`niveauDepuisDosage(c.dosageMotion?.cran, "demo-facecam")`) et les poses viennent du
 * distributeur, limitées à `effetsPermis("demo-facecam", niveau)`.
 *
 * DEUX RÈGLES DE PLACEMENT, portées par le catalogue retenu — jamais par une correction après coup :
 *  - AUCUN effet de famille V (vidéo, illustration) : la démo montre déjà SON écran, une autre image le remplacerait ;
 *  - JAMAIS sur la bulle visage ni sur l'écran filmé : leurs deux rectangles (`miseEnPageDemo`) sont passés en obstacles
 *    au placement (`placer`, la bulle en `visage`), et une boîte qui recouvre l'un ou l'autre est écartée.
 *    Ces deux moitiés COUVRENT tout le cadre (elles ne se chevauchent pas et leur union est l'image entière) : il ne
 *    reste donc que les portées SANS boîte — « coupe », qui vit à la coupe, et « camera », qui vit dans le cadre. C'est
 *    la règle de la composition elle-même (« Moitié facecam : rien ne s'y pose ») : sur la démo, aucun calque, aucun
 *    plein-cadre et aucune enveloppe ne peuvent se poser, et `effetsPlaceablesDemo` le dit pour tout le catalogue.
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard du distributeur vient d'une graine FIXE : deux
 * appels identiques rendent le même résultat. Aucun import de service en dehors de la lecture par défaut.
 */
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { niveauDepuisDosage, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { placer, PORTEES_SANS_RECTANGLE, type Rectangle } from "@/briques/rythme-video/placement";
import { miseEnPageDemo, type RectPx, type RatioDemo } from "@/moteurs/montage-demo-facecam/mise-en-page";
import { lireReglageRythme } from "@/services/rythme-video";

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DependancesRythmeDemoFacecam {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Ce que la chaîne reçoit : les poses du distributeur, toutes hors de la bulle visage et de l'écran filmé. */
export interface ResultatRythmeDemoFacecam {
  poses: PoseEffet[];
}

/** Graine fixe : le distributeur est le seul à s'en servir (choix de l'effet et de sa durée). */
const GRAINE_RYTHME = 2031;

/** Les deux obstacles de la démo, en % du cadre (l'unité du placement) : la bulle visage et l'écran filmé. */
export interface ObstaclesDemo {
  /** La moitié facecam : le visage de Williams, sur lequel rien ne se pose jamais. */
  bulle: Rectangle;
  /** La moitié écran : l'enregistrement réel, qui porte déjà le motion design du plan de scènes. */
  ecran: Rectangle;
}

/** Un rectangle de la mise en page (pixels) ramené en % du cadre, comme `placer`. */
function enPourcent(r: RectPx, cadre: { largeur: number; hauteur: number }): Rectangle {
  return { x: (r.x / cadre.largeur) * 100, y: (r.y / cadre.hauteur) * 100, largeur: (r.largeur / cadre.largeur) * 100, hauteur: (r.hauteur / cadre.hauteur) * 100 };
}

/** Recouvrement STRICT (deux rectangles qui se touchent bord à bord ne se recouvrent pas), comme le placement. */
const seRecouvre = (a: Rectangle, b: Rectangle): boolean => a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;

/** Les deux obstacles d'un format de la démo, en % du cadre. */
export function obstaclesDemo(ratio: RatioDemo): ObstaclesDemo {
  const m = miseEnPageDemo(ratio);
  return { bulle: enPourcent(m.facecam, m), ecran: enPourcent(m.ecran, m) };
}

/**
 * Un effet peut-il se poser sans recouvrir la bulle visage ni l'écran filmé ?
 *
 * Les portées sans boîte (« coupe », « camera ») : oui, toujours — elles ne dessinent aucun rectangle. Les autres : la
 * boîte que `placer` leur donne (la bulle passée en `visage`) doit exister ET ne recouvrir aucun des deux obstacles.
 */
function horsObstacles(descripteur: DescripteurEffet, ratio: RatioEffet, obstacles: ObstaclesDemo): boolean {
  if (PORTEES_SANS_RECTANGLE.includes(descripteur.portee)) return true;
  const boite = placer(descripteur.portee, ratio, { visage: obstacles.bulle });
  if (boite === null) return false;
  return !seRecouvre(boite, obstacles.bulle) && !seRecouvre(boite, obstacles.ecran);
}

/**
 * Les ids du catalogue que la démo peut recevoir : permis par `effetsPermis("demo-facecam", niveau)`, hors famille V, et
 * hors de la bulle visage et de l'écran filmé. Le distributeur écarte ensuite ceux qui ne sont pas `pret` : cette liste
 * dit le PLACEMENT, pas la disponibilité.
 */
export function effetsPlaceablesDemo(ratio: RatioEffet, niveau: NiveauEffectif): string[] {
  const obstacles = obstaclesDemo(ratio);
  const permis = new Set(effetsPermis("demo-facecam", niveau));
  return CATALOGUE_EFFETS_RYTHME.filter((d) => d.famille !== "V" && permis.has(d.id) && horsObstacles(d, ratio, obstacles)).map((d) => d.id);
}

/**
 * Poses du distributeur pour les mots et la durée du montage. `aucun` (comme une durée illisible) ne pose rien : le
 * planificateur n'a pas de niveau à planifier.
 */
function posesDuRythme(mots: readonly MotHorodate[], dureeSec: number, niveau: NiveauEffectif, ratio: RatioEffet): PoseEffet[] {
  if (niveau === "aucun" || !(dureeSec > 0)) return [];
  const dureeMs = Math.round(dureeSec * 1000);
  const motsAppui = mots.map((m) => ({ mot: m.mot, debutMs: Math.round(m.debutSec * 1000) }));
  const plan = planifierRythme({
    dureeMs,
    format: ratio === "16:9" ? "horizontal" : "vertical",
    generateur: "demo-facecam",
    niveau,
    motsMs: motsAppui.map((m) => m.debutMs),
  });
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots: motsAppui,
    dureeMs,
    niveau,
    ratio,
    permis: effetsPlaceablesDemo(ratio, niveau),
    catalogue: CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME,
  });
}

/**
 * Rythme de la démo facecam : réglage éteint, la sortie est celle d'avant la fiche (aucune pose) ; allumé, elle suit le
 * cran du dosage, sans jamais rien poser sur la bulle visage ni sur l'écran filmé.
 * Ne lève jamais d'elle-même : la lecture peut échouer, elle rend alors `null` (éteint) par le service.
 */
export async function rythmeDemoFacecam(
  c: Pick<CommandeFabrication, "dosageMotion">,
  mots: readonly MotHorodate[],
  dureeSec: number,
  ratio: RatioEffet,
  deps: DependancesRythmeDemoFacecam = { lire: lireReglageRythme },
): Promise<ResultatRythmeDemoFacecam> {
  const reglage = await deps.lire("demo-facecam");
  if (reglage === null) return { poses: [] };
  const niveau = niveauDepuisDosage(c.dosageMotion?.cran, "demo-facecam");
  const liste = Array.isArray(mots) ? mots : [];
  const duree = Number.isFinite(dureeSec) ? Math.max(0, dureeSec) : 0;
  return { poses: posesDuRythme(liste, duree, niveau, ratio) };
}
