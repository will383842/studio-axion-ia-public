/**
 * RYTHME DE L'IMAGE → VIDÉO — fiche 36 du plan des effets V4 (« brancher-image-video-v1 »).
 *
 * Même schéma que les fiches 29 à 35 : le réglage `rythmeVideo.image-video` est lu par `lireReglageRythme` (le SEUL
 * lecteur des clés `rythmeVideo.*` en base), INJECTÉ (`deps.lire`) pour que la décision se teste sans dépôt. ÉTEINT (le
 * défaut : `null`, ou une lecture en échec), ce module ne rend AUCUN niveau, AUCUNE pose et AUCUN instant déplacé : la
 * mise en scène rend exactement la ligne de temps d'avant la fiche (le champ `rythme` de la ligne n'existe pas).
 *
 * GÉNÉRATEUR : « image-video » (la ligne de la matrice B.3), et « image-video » aussi côté dosage : la correspondance
 * vient de `DOSAGE_DU_GENERATEUR`, jamais d'une clé recopiée. NIVEAU : `niveauDepuisDosage(cran, "image-video")` — le
 * cran du dosage de la vidéo. L'image → vidéo n'a pas le cran « aucun » (`CRANS_PERMIS` : sobre, equilibre,
 * dynamique) : « sobre », « standard » et « dynamique » sont ouverts.
 *
 * INSTANTS DE CHANGEMENT D'IMAGE : ce sont les débuts de plan de la ligne de temps — l'endroit où l'image change à
 * l'écran. Allumé, ils suivent la COURBE D'ACCROCHE (`densiteA`, fiche 03) : la courbe ne dit pas où poser une coupe,
 * elle dit la DENSITÉ visée à chaque instant (coupes par minute, accroche dense puis rythme régulier). La répartition
 * (`repartirInstantsIV`) est le transport monotone qui amène les instants sur cette densité : là où la courbe demande
 * plus de changements, ils se resserrent ; là où elle en demande moins, ils s'espacent. Elle ne change NI le nombre
 * d'instants (on DÉPLACE les changements, on n'en ajoute pas), NI la durée, NI les bornes : le premier instant reste au
 * début, le dernier à sa place, l'ordre est gardé. C'est ce qui rend l'effet GRATUIT : aucune image de plus, aucun
 * rendu de plus. La courbe a la même FORME à tous les niveaux (seule la cible change) : normalisé par son aire, le
 * transport ne dépend donc pas du niveau — c'est le niveau qui décide des POSES.
 *
 * CE QUI PEUT BOUGER DANS LA LIGNE : le début d'un écran est sur le MOT qui l'ouvre (la voix commande : `debuts` de la
 * mise en scène), et une relance du rythme comble un trou précis — ces bornes-là ne bougent pas. Ne bougent pas non
 * plus les coupes qui portent un changement visible pour le rythme (bascule de fond, changement d'écran ou de scène) :
 * la mesure Q14 les compte, les déplacer ouvrirait ou comblerait un trou sans le vouloir. Seules les coupes
 * INTÉRIEURES d'un écran (`coupe: "sous-plan"`) qui ne portent aucun de ces changements se déplacent, et jamais hors
 * de leur écran (`redistribuerPlansIV`) : une coupe qui sortirait de son écran ferait chevaucher deux blocs de rendu.
 * La répartition est donc bornée par les débuts FIXES qui l'encadrent — c'est la même règle que la fiche 35 (« une
 * pose que la fiche refuse est abandonnée ») : une répartition qui ferait sortir un plan des règles du rythme (5 s au
 * plus, jamais deux de suite de plus de 4 s, « Ensemble » 1,5 s au plus) est ABANDONNÉE, et la ligne garde ses plans.
 *
 * POSES : familles T (texte), P (plein-cadre) et L (lumière) du catalogue, limitées à `effetsPermis("image-video",
 * niveau)` et jamais un effet de portée « coupe » (le rythme de cette fiche DÉPLACE les coupes, il n'en pose pas). Les
 * poses sont distribuées comme aux fiches 34 et 35 (`planifierRythme` + `distribuerEffets`, graine fixe), sur les mots
 * DITS de la ligne (ses sous-titres, à l'heure finale), et voyagent AVEC la ligne (`avecRythmeIV`) : c'est la ligne
 * entière que la fabrication envoie au rendu (`demandeRendu.ligne`), donc les poses arrivent au rendu sans rien
 * recopier. Aujourd'hui le distributeur n'en pose aucune (les effets T, P et L de la liste sont tous `a-venir`) :
 * c'est la conséquence de la règle, pas un oubli — la règle est éprouvée sur TOUT le catalogue par les tests.
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard du distributeur vient d'une graine FIXE :
 * deux appels identiques rendent le même résultat. Le seul accès extérieur est la LECTURE du réglage, injectée.
 * Aucune fonction ne lève jamais : une entrée absurde rend la liste reçue (ou rien).
 */
import { cibleCoupesParMinute, densiteA } from "@/briques/rythme-video/courbe-accroche";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, FamilleEffet, PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { DOSAGE_DU_GENERATEUR, effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { lireReglageRythme } from "@/services/rythme-video";
import type { LigneDeTempsIV, PlanIV } from "./mise-en-scene";
import { REGLES_SCENE_IV } from "./regles-scene";

/** Le générateur de cette fiche : l'image → vidéo (ligne « image-video » de la matrice B.3). */
export const GENERATEUR_RYTHME_IMAGE_VIDEO = "image-video";

/** Graine FIXE : le distributeur est le seul à s'en servir (choix de l'effet et de sa durée). */
export const GRAINE_RYTHME_IMAGE_VIDEO = 2036;

/** Les trois familles que cette fiche pose : texte (T), plein-cadre (P) et lumière (L). */
export const FAMILLES_POSABLES_IMAGE_VIDEO: readonly FamilleEffet[] = Object.freeze(["T", "P", "L"] as const);

/** Les ids du catalogue de ces trois familles, dans l'ordre du catalogue (la liste de la fiche, familles comprises). */
export const EFFETS_POSABLES_IMAGE_VIDEO: readonly string[] = Object.freeze(
  CATALOGUE_EFFETS_RYTHME.filter((d) => FAMILLES_POSABLES_IMAGE_VIDEO.includes(d.famille)).map((d) => d.id),
);

/** Écart minimal entre deux instants de changement d'image (ms) : deux coupes ne se marchent pas dessus. */
export const ECART_MIN_COUPES_MS = 200;

/** Pas de la grille d'intégration de la densité (ms) : la courbe est lisse, 50 ms suffisent au transport. */
const PAS_GRILLE_MS = 50;
/** Points au plus dans la grille (une très longue vidéo garde un pas plus large, jamais plus de points). */
const POINTS_MAX = 4000;

/** Les quatre ratios du contrat d'effets (une ligne du format en porte un ; `RATIOS_LIGNE` les couvre tous). */
const RATIOS_LIGNE: readonly RatioEffet[] = Object.freeze(["9:16", "4:5", "1:1", "16:9"] as const);
/** Rapport largeur / hauteur de chaque ratio : sert à retrouver celui d'une ligne par ses pixels. */
const RAPPORT_RATIO: Readonly<Record<RatioEffet, number>> = Object.freeze({ "9:16": 1080 / 1920, "4:5": 1080 / 1350, "1:1": 1, "16:9": 1920 / 1080 });

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DepsRythmeImageVideo {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Ce que la ligne porte quand l'interrupteur est allumé : le niveau du rythme et ses poses. */
export interface RythmeLigneIV {
  /** Niveau du rythme (le cran du dosage traduit) ; jamais « aucun » : un niveau « aucun » n'allume rien. */
  niveau: NiveauEffectif;
  /** Poses T / P / L du distributeur, sur les mots dits de la ligne ; vides quand la matrice n'ouvre rien. */
  poses: PoseEffet[];
}

/** Ce que l'interrupteur ouvre : le niveau du rythme, ou `null` quand il est éteint (le défaut). */
export interface ResultatRythmeImageVideo {
  /** Niveau du rythme ; `null` quand l'interrupteur est éteint ou que la lecture échoue. */
  niveau: NiveauEffectif | null;
}

/** Ce que le distributeur reçoit pour poser les effets d'une ligne : ses mots, sa durée, son ratio, son niveau. */
export interface EntreePosesIV {
  /** Mots DITS de la ligne, à l'heure finale (ses sous-titres), avec leur début en ms. */
  mots: readonly MotAppui[];
  dureeMs: number;
  ratio: RatioEffet;
  niveau: NiveauEffectif;
  /** Catalogue lu par le distributeur ; absent : celui du Studio (`CATALOGUE_EFFETS_RYTHME`). */
  catalogue?: readonly DescripteurEffet[];
}

/** Un intervalle de temps (ms) : la fenêtre d'accroche d'une vidéo. */
export interface FenetreIV {
  debutMs: number;
  finMs: number;
}

const arrondiMs = (t: number): number => Math.round(t);
const arrondiSec = (t: number): number => Math.round(t * 1000) / 1000;

/** Le niveau du rythme de l'image → vidéo : le cran du dosage traduit par `niveauDepuisDosage`. Ne lève jamais. */
export function niveauRythmeImageVideo(cran: unknown): NiveauEffectif {
  return niveauDepuisDosage(cran, GENERATEUR_RYTHME_IMAGE_VIDEO);
}

/** Le générateur du DOSAGE qui correspond à l'image → vidéo : la correspondance de `par-generateur.ts`, jamais recopiée. */
export const GENERATEUR_DOSAGE_IMAGE_VIDEO = DOSAGE_DU_GENERATEUR[GENERATEUR_RYTHME_IMAGE_VIDEO];

/**
 * Les ids que le rythme de l'image → vidéo peut poser à ce niveau : les familles T, P et L du catalogue
 * (`EFFETS_POSABLES_IMAGE_VIDEO`) ∩ les effets permis au générateur (`effetsPermis("image-video", niveau)`), dans
 * l'ordre du catalogue, et JAMAIS un effet de portée « coupe » (cette fiche déplace les coupes, elle n'en pose pas).
 * Un niveau hors bornes ou inconnu n'ouvre rien.
 */
export function effetsDuRythmeImageVideo(niveau: unknown): string[] {
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_IMAGE_VIDEO, niveau));
  return CATALOGUE_EFFETS_RYTHME.filter((d) => EFFETS_POSABLES_IMAGE_VIDEO.includes(d.id) && d.portee !== "coupe" && permis.has(d.id)).map((d) => d.id);
}

/**
 * Les effets que la matrice ouvre à l'image → vidéo à AU MOINS un niveau : l'union des quatre niveaux (« dynamique »
 * les contient tous : l'escalier ne redescend jamais). C'est la liste que la pose exige — un effet que la matrice ne
 * permet JAMAIS à ce générateur n'est jamais posé.
 */
export const EFFETS_PERMIS_IMAGE_VIDEO: readonly string[] = Object.freeze([
  ...new Set((["aucun", ...NIVEAUX_RYTHME] as const).flatMap((niveau) => effetsDuRythmeImageVideo(niveau))),
]);

/**
 * Ratio de la ligne d'après ses pixels : le plus proche des quatre ratios du contrat (1080 × 1920 → « 9:16 »,
 * 1920 × 1080 → « 16:9 », 1080 × 1350 → « 4:5 »). Des pixels absents ou illisibles rendent « 9:16 », le format de
 * référence de l'image → vidéo. Ne lève jamais.
 */
export function ratioDeLaLigne(ligne: Pick<LigneDeTempsIV, "largeur" | "hauteur"> | undefined): RatioEffet {
  const largeur = ligne?.largeur;
  const hauteur = ligne?.hauteur;
  if (typeof largeur !== "number" || typeof hauteur !== "number" || !Number.isFinite(largeur) || !Number.isFinite(hauteur) || largeur <= 0 || hauteur <= 0) return "9:16";
  const rapport = largeur / hauteur;
  let meilleur: RatioEffet = "9:16";
  for (const ratio of RATIOS_LIGNE) if (Math.abs(RAPPORT_RATIO[ratio] - rapport) < Math.abs(RAPPORT_RATIO[meilleur] - rapport)) meilleur = ratio;
  return meilleur;
}

/**
 * Fenêtre d'ACCROCHE d'une vidéo : les instants où la courbe d'accroche demande PLUS que la cible du niveau (le boost
 * d'accroche, rampes de lissage comprises). Lue sur la courbe elle-même (`densiteA`), jamais recalculée : une durée
 * invalide ou un niveau « aucun » rendent une fenêtre vide. Le balayage se fait au pas de la courbe (100 points), donc
 * la borne est exacte à ce pas près.
 */
export function fenetreAccrocheIV(dureeMs: number, niveau: NiveauEffectif): FenetreIV {
  const cible = cibleCoupesParMinute(niveau);
  if (!Number.isFinite(dureeMs) || dureeMs <= 0 || cible === 0) return { debutMs: 0, finMs: 0 };
  const pas = Math.max(1, Math.min(PAS_GRILLE_MS, dureeMs / 100));
  let finMs = 0;
  for (let t = 0; t <= dureeMs; t += pas) if (densiteA(t, dureeMs, niveau) > cible + 1e-9) finMs = t;
  return { debutMs: 0, finMs: Math.min(dureeMs, finMs) };
}

/* ------------------------------------------------------------------ */
/* Le transport : les instants suivent la courbe d'accroche              */
/* ------------------------------------------------------------------ */

/** Intégrale de la densité visée, sur une grille régulière : `valeurs[i]` = aire de [0, i × pasMs] (coupes). */
interface GrilleDensite {
  pasMs: number;
  valeurs: number[];
}

/** Grille de l'intégrale de `densiteA` sur [0, dureeMs] : trapèzes, du début à la fin de la vidéo. */
function integraleDensite(dureeMs: number, niveau: NiveauEffectif): GrilleDensite {
  const pasMs = Math.max(1, Math.min(PAS_GRILLE_MS, Math.ceil(dureeMs / POINTS_MAX)));
  const nombre = Math.ceil(dureeMs / pasMs);
  const valeurs: number[] = [0];
  let precedente = densiteA(0, dureeMs, niveau);
  for (let i = 1; i <= nombre; i++) {
    const t = Math.min(dureeMs, i * pasMs);
    const courante = densiteA(t, dureeMs, niveau);
    valeurs.push(valeurs[i - 1]! + ((precedente + courante) / 2) * (t - (i - 1) * pasMs));
    precedente = courante;
  }
  return { pasMs, valeurs };
}

/** Instant dont l'aire cumulée vaut `aire` : recherche binaire dans la grille, interpolation linéaire. */
function instantPourAire(grille: GrilleDensite, aire: number, dureeMs: number): number {
  const valeurs = grille.valeurs;
  const total = valeurs[valeurs.length - 1]!;
  if (!(aire > 0)) return 0;
  if (aire >= total) return dureeMs;
  let bas = 0;
  let haut = valeurs.length - 1;
  while (haut - bas > 1) {
    const milieu = (bas + haut) >> 1;
    if (valeurs[milieu]! <= aire) bas = milieu;
    else haut = milieu;
  }
  const part = valeurs[haut]! > valeurs[bas]! ? (aire - valeurs[bas]!) / (valeurs[haut]! - valeurs[bas]!) : 0;
  return Math.min(dureeMs, (bas + part) * grille.pasMs);
}

/** Écarte les instants d'au moins `ECART_MIN_COUPES_MS`, dans l'ordre ; `null` : impossible sans sortir de la vidéo. */
function ecarter(instants: readonly number[], dureeMs: number): number[] | null {
  const res: number[] = [];
  for (const t of instants) {
    const valeur = res.length ? Math.max(t, res[res.length - 1]! + ECART_MIN_COUPES_MS) : Math.max(0, t);
    if (valeur > dureeMs) return null;
    res.push(valeur);
  }
  return res;
}

/**
 * Les instants de changement d'image RÉPARTIS selon la courbe d'accroche (`densiteA`) : MÊME NOMBRE d'instants, mêmes
 * bornes, même ordre — seuls les instants intérieurs se déplacent. Le transport est `t ↦ F⁻¹(F(duree) × t / duree)`,
 * où `F` est l'intégrale de la densité visée : les instants se resserrent là où la courbe demande plus de changements
 * (l'accroche) et s'espacent là où elle en demande moins (la fin). Aucun instant n'est ajouté ni retiré : le nombre
 * d'images de la vidéo ne change pas, le rendu ne coûte pas plus cher.
 *
 * Rend la liste reçue (copiée) quand il n'y a rien à répartir : moins de trois instants, durée invalide, instant hors
 * de la vidéo ou illisible, niveau « aucun », densité nulle, ou répartition qui ne tiendrait pas l'écart minimal.
 * Ne lève jamais.
 */
export function repartirInstantsIV(instants: readonly number[], dureeMs: number, niveau: NiveauEffectif): number[] {
  const liste = Array.isArray(instants) ? [...instants] : [];
  if (liste.length < 3 || !Number.isFinite(dureeMs) || dureeMs <= 0) return liste;
  if (liste.some((t) => !Number.isFinite(t) || t < 0 || t > dureeMs)) return liste;
  if (cibleCoupesParMinute(niveau) === 0) return liste;
  const grille = integraleDensite(dureeMs, niveau);
  const total = grille.valeurs[grille.valeurs.length - 1]!;
  if (!(total > 0)) return liste;
  // Les instants DISTINCTS, dans l'ordre : deux plans au même instant (une coupe franche) le restent.
  const uniques = [...new Set(liste)].sort((a, b) => a - b);
  const transportes = uniques.map((t) => arrondiMs(instantPourAire(grille, (t / dureeMs) * total, dureeMs)));
  const espaces = ecarter(transportes, dureeMs);
  if (!espaces) return liste;
  const correspondance = new Map(uniques.map((t, i) => [t, espaces[i]!]));
  return liste.map((t) => correspondance.get(t)!);
}

/* ------------------------------------------------------------------ */
/* L'écriture dans la ligne : les plans                                  */
/* ------------------------------------------------------------------ */

/** Les durées d'une suite de plans tiennent-elles les règles du rythme (Q14) ? */
function plansDansLesRegles(plans: readonly PlanIV[]): boolean {
  return plans.every((p, i) => {
    const duree = p.fin - p.debut;
    if (!(duree > 0)) return false;
    if (p.sorte === "ensemble" && duree > REGLES_SCENE_IV.ensembleMax + 1e-6) return false;
    if (duree > REGLES_SCENE_IV.planMax + 1e-6) return false;
    const avant = plans[i - 1];
    return !(avant && duree > REGLES_SCENE_IV.planLong + 1e-6 && avant.fin - avant.debut > REGLES_SCENE_IV.planLong + 1e-6);
  });
}

/**
 * Ce début de plan ouvre-t-il un CHANGEMENT VISIBLE pour le rythme (Q14) ? Mêmes conditions que `construireEvenements`
 * (`fond-…`, `scene-…`) : un changement de fond, de sorte, de scène ou d'écran — et une insertion, qui est un
 * changement en soi. Une coupe qui n'ouvre rien de tel ne change pas la mesure du rythme : c'est la seule que le
 * rythme peut DÉPLACER sans risquer d'ouvrir ou de combler un trou (le contrôle Q14 compte ces changements-là).
 */
function ouvreUnChangement(avant: PlanIV | undefined, p: PlanIV): boolean {
  if (!avant) return true;
  if (avant.fond !== p.fond) return true;
  if (avant.sorte !== p.sorte || avant.scene !== p.scene) return true;
  if (p.coupe === "insertion") return true;
  return (p.sorte === "emotion" || p.sorte === "fin") && p.ecran !== avant.ecran;
}

/**
 * Les plans de la ligne avec leurs instants de changement d'image répartis selon la courbe d'accroche.
 *
 * Ce qui BOUGE : le début des plans dont la coupe est INTÉRIEURE à un écran (`coupe: "sous-plan"`) ET ne porte aucun
 * changement visible pour le rythme (`ouvreUnChangement` : ni fond, ni sorte, ni scène, ni écran — mêmes conditions que
 * les événements `fond-…` / `scene-…` de la mise en scène). Ce qui NE BOUGE PAS : le début de la vidéo, la fin, le
 * début d'un écran (`"ecran"`, sur le mot qui l'ouvre), celui d'une insertion ou d'une relance du rythme
 * (`"insertion"`, `"relance"`, qui comblent un trou précis), et toute coupe qui bascule le fond ou change d'écran : la
 * mesure du rythme (Q14) compte ces changements-là, les déplacer ouvrirait ou comblerait un trou sans le vouloir.
 * Chaque coupe déplacée reste dans son écran — entre le début fixe qui la précède et le début fixe qui la suit — avec
 * `ECART_MIN_COUPES_MS` de marge : une coupe qui sortirait de son écran ferait chevaucher deux blocs de rendu.
 *
 * Le nombre de plans, leur ordre, leurs bornes extérieures et la durée de la vidéo ne changent donc jamais : on
 * DÉPLACE les changements, on n'en ajoute pas. Une répartition qui sortirait un plan des règles du rythme, ou qui
 * collerait deux coupes l'une sur l'autre, est ABANDONNÉE : la liste d'origine est rendue telle quelle. Ne lève jamais.
 */
export function redistribuerPlansIV(plans: readonly PlanIV[], dureeSec: number, niveau: NiveauEffectif): PlanIV[] {
  const liste = Array.isArray(plans) ? [...plans] : [];
  if (liste.length < 2 || !Number.isFinite(dureeSec) || dureeSec <= 0) return liste;
  const dureeMs = arrondiMs(dureeSec * 1000);
  const debuts = liste.map((p) => arrondiMs(p.debut * 1000));
  if (debuts.some((t) => !Number.isFinite(t) || t < 0 || t > dureeMs)) return liste;
  const repartis = repartirInstantsIV(debuts, dureeMs, niveau);
  if (repartis.length !== liste.length || repartis.every((t, i) => t === debuts[i])) return liste;

  // Les débuts FIXES : le premier plan, les coupes qui ne sont pas intérieures à un écran, et celles qui portent un
  // changement visible pour le rythme (fond, scène, écran : la mesure Q14 les compte, on ne les déplace pas).
  const fixes = liste.map((p, i) => i === 0 || p.coupe !== "sous-plan" || ouvreUnChangement(liste[i - 1], p));
  const bornesDe = (i: number): { bas: number; haut: number } => {
    let bas = 0;
    for (let j = i - 1; j >= 0; j--) if (fixes[j]) { bas = debuts[j]!; break; }
    let haut = dureeMs;
    for (let j = i + 1; j < liste.length; j++) if (fixes[j]) { haut = debuts[j]!; break; }
    return { bas, haut };
  };
  const poses = repartis.map((t, i) => {
    if (fixes[i]) return debuts[i]!;
    const { bas, haut } = bornesDe(i);
    return Math.min(haut - ECART_MIN_COUPES_MS, Math.max(bas + ECART_MIN_COUPES_MS, t));
  });
  for (let i = 1; i < poses.length; i++) if (poses[i]! <= poses[i - 1]!) return liste;

  const nouvelles = liste.map((p, i) => {
    const suivant = liste[i + 1];
    const contigu = suivant !== undefined && Math.abs(p.fin - suivant.debut) < 1e-6;
    return { ...p, debut: arrondiSec(poses[i]! / 1000), ...(contigu ? { fin: arrondiSec(poses[i + 1]! / 1000) } : {}) };
  });
  return plansDansLesRegles(nouvelles) ? nouvelles : liste;
}

/* ------------------------------------------------------------------ */
/* Les poses T / P / L de la ligne                                       */
/* ------------------------------------------------------------------ */

/** Le niveau demandé, borné aux quatre niveaux du rythme (même règle que `estNiveauEffectif` de la brique). */
const niveauDemande = (valeur: unknown): NiveauEffectif =>
  valeur === "aucun" || (NIVEAUX_RYTHME as readonly unknown[]).includes(valeur) ? (valeur as NiveauEffectif) : "standard";

/** Les mots DITS de la ligne (ses sous-titres, à l'heure finale) à la forme du distributeur (`MotAppui`). */
function motsAppuis(ligne: LigneDeTempsIV): MotAppui[] {
  const groupes = Array.isArray(ligne?.sousTitres?.groupes) ? ligne.sousTitres.groupes : [];
  const appuis: MotAppui[] = [];
  for (const groupe of groupes) {
    for (const mot of Array.isArray(groupe?.mots) ? groupe.mots : []) {
      if (typeof mot?.mot !== "string" || mot.mot === "") continue;
      const ms = arrondiMs((mot.debutSec ?? Number.NaN) * 1000);
      if (!Number.isFinite(ms) || ms < 0) continue;
      appuis.push({ mot: mot.mot, debutMs: ms });
    }
  }
  return appuis;
}

/**
 * Poses du distributeur pour une ligne : les appuis du chef d'orchestre (`planifierRythme`, calés sur les mots DITS de
 * la ligne) deviennent des poses par `distribuerEffets`, parmi les seuls effets T / P / L permis à l'image → vidéo
 * (`effetsDuRythmeImageVideo`). Le distributeur écarte lui-même les descripteurs `a-venir` : seuls les effets `pret`
 * de la liste sortent aujourd'hui. Une ligne sans mot, sans durée ou illisible ne pose rien ; ne lève jamais.
 */
export function posesDuRythmeIV(entree: EntreePosesIV): PoseEffet[] {
  const demande = (entree ?? {}) as Partial<EntreePosesIV>;
  const permis = effetsDuRythmeImageVideo(demande.niveau);
  if (!permis.length) return [];
  const niveau = niveauDemande(demande.niveau);
  const mots = Array.isArray(demande.mots) ? [...demande.mots] : [];
  const dureeMs = arrondiMs(demande.dureeMs ?? Number.NaN);
  if (!(dureeMs > 0) || !mots.length) return [];
  const ratio: RatioEffet = RATIOS_LIGNE.find((r) => r === demande.ratio) ?? "9:16";
  const plan = planifierRythme({
    dureeMs,
    format: ratio === "16:9" ? "horizontal" : "vertical",
    generateur: GENERATEUR_RYTHME_IMAGE_VIDEO,
    ...(niveau !== "aucun" ? { niveau } : {}),
    motsMs: mots.map((m) => m.debutMs),
  });
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots,
    dureeMs,
    niveau,
    ratio,
    permis,
    catalogue: Array.isArray(demande.catalogue) ? demande.catalogue : CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME_IMAGE_VIDEO,
  });
}

/**
 * La ligne de temps avec son rythme : le niveau du dosage et les poses T / P / L, calculées sur ses propres mots et sa
 * propre durée. La ligne n'est PAS recopiée en profondeur (ses plans, ses blocs et ses événements sont les mêmes
 * objets) : seul le champ `rythme` s'ajoute, et il voyage avec elle jusqu'au rendu. Ne lève jamais.
 */
export function avecRythmeIV(ligne: LigneDeTempsIV, niveau: NiveauEffectif): LigneDeTempsIV {
  const mots = motsAppuis(ligne);
  const dureeMs = arrondiMs((ligne?.dureeSec ?? Number.NaN) * 1000);
  const poses = posesDuRythmeIV({ mots, dureeMs, ratio: ratioDeLaLigne(ligne), niveau });
  return { ...ligne, rythme: { niveau, poses } };
}

/**
 * Les instants de changement d'image d'une ligne : le début de chaque plan, dans l'ordre — le premier (0) est le début
 * de la vidéo, les suivants sont les changements. Sert à mesurer ce que le rythme déplace (mêmes nombre et bornes).
 */
export function instantsDeChangementIV(plans: readonly PlanIV[]): number[] {
  return (Array.isArray(plans) ? plans : []).map((p) => arrondiMs(p.debut * 1000)).filter((t) => Number.isFinite(t));
}

/**
 * Rythme de l'image → vidéo quand l'interrupteur `rythmeVideo.image-video` est allumé : le niveau vient du cran du
 * dosage (`niveauRythmeImageVideo`). `niveau: null` quand l'interrupteur est éteint (le défaut) ou quand la lecture
 * échoue : la ligne est alors exactement celle d'avant la fiche. Les instants de changement d'image et les poses se
 * calculent DANS la ligne (`redistribuerPlansIV`, `avecRythmeIV`) : le seul fait à connaître en amont est le niveau.
 * Fonction totale : la lecture injectée peut lever, elle rend `null`.
 */
export async function rythmeImageVideo(
  cran: unknown,
  deps: DepsRythmeImageVideo = { lire: lireReglageRythme },
): Promise<ResultatRythmeImageVideo> {
  let reglage: { niveau?: string } | null | undefined;
  try {
    reglage = await deps.lire(GENERATEUR_RYTHME_IMAGE_VIDEO);
  } catch {
    reglage = null;
  }
  // Éteint (le défaut) ou lecture en échec : jamais allumé sur une panne.
  if (!reglage) return { niveau: null };
  return { niveau: niveauRythmeImageVideo(cran) };
}
