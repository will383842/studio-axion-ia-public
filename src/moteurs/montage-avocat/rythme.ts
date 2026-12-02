/**
 * RYTHME DE L'AVOCAT — fiche 33 du plan des effets V4 : brancher l'interrupteur `rythmeVideo.avocat`.
 *
 * POURQUOI L'INTERRUPTEUR EST LU DANS LA COMMANDE. Le montage de l'avocat est décidé par une fonction SYNCHRONE
 * (`orchestrer`, `index.ts`) : la lecture des réglages en base est asynchrone (`services/rythme-video.ts`, seul lecteur
 * des clés `rythmeVideo.*`), elle ne peut donc pas se faire au moment du montage. L'interrupteur est FIGÉ DANS LA
 * COMMANDE au lancement, comme les autres réglages cachés de l'avocat (`entrees.avocatMotionCommune`,
 * `entrees.bandeauNom`) : `c.entrees[ENTREE_RYTHME_AVOCAT]`. ÉTEINT (le défaut : entrée absente, `false`, `"true"`,
 * `{ actif: false }`, ou toute valeur étrange — R-9), rien ne change : `orchestrerMontage` reçoit `c.intensite.niveau`
 * comme aujourd'hui.
 *
 * ALLUMÉ (seuls `true` exact et `{ actif: true }` allument) :
 *  - le niveau vient du cran du dosage (`niveauDepuisDosage(c.dosageMotion?.cran, "avocat")`) et il est BORNÉ à
 *    sobre|standard : « aucun » remonte à « sobre », « dynamique » redescend à « standard ». L'avocat est un format de
 *    parole : il ne descend pas sous le sobre, et le dynamique ne lui ouvre que des effets que cette fiche n'ouvre pas ;
 *  - le niveau d'intensité passé à `orchestrerMontage` est `versNiveauIntensite(niveau)` : « sobre » → sobre,
 *    « standard » → equilibre, donc JAMAIS « tres-dynamique » ;
 *  - les poses viennent du distributeur (`distribuerEffets`) sur les appuis du planificateur, limitées à
 *    `EFFETS_POSES_AVOCAT` ∩ `effetsPermis("avocat", niveau)`, avec une graine FIXE : deux appels identiques rendent le
 *    même résultat.
 *
 * CE QUE CETTE FICHE NE POSE PAS ENCORE À L'IMAGE. Les poses sont la DÉCISION du rythme ; `orchestrer` n'en consomme
 * que le NIVEAU (ce que le montage sait faire aujourd'hui : accents des sous-titres, zoom lent, bruitages). Le rendu
 * des poses (quelle brique les dessine sur la vidéo de l'avocat) reste à brancher. Trois des quatre poses de la table
 * sont encore « a-venir » au catalogue partagé (`surlignage-groupe`, `liste-construite`, `liste-cascade`) : le
 * distributeur n'ose JAMAIS un effet « a-venir », donc seule `etape-fond-flou` (déjà « pret ») se pose tant que la
 * fiche de rendu des trois autres ne les a pas marquées prêtes. Le catalogue partagé n'est JAMAIS modifié ici : la
 * table est la BORNE haute des poses de l'avocat, pas une promesse de rendu.
 *
 * JAMAIS `noir-blanc-tampon` (famille L, enveloppe-video) NI `nuage-papiers` (famille F, calque) : ni la table des
 * poses ni la matrice B.3 de l'avocat ne les ouvrent.
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`, aucun import de service. Le seul hasard vient de la graine
 * fixe du distributeur. Ne lève jamais : une entrée absurde rend `null` (éteint) ou une liste vide.
 */
import type { NiveauIntensite } from "@/briques/intensite/types";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { niveauDepuisDosage, versNiveauIntensite } from "@/briques/rythme-video/correspondances";
import type { NiveauRythme } from "@/briques/rythme-video/constantes";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";

/** Générateur dont ce module branche le rythme. */
export const GENERATEUR_RYTHME_AVOCAT = "avocat";

/**
 * Clé d'entrée de la commande qui porte l'interrupteur, figé au lancement (`services/avocat-branchements.ts`, comme
 * `avocatMotionCommune` et `bandeauNom`). Absente : éteint, la sortie d'avant la fiche.
 */
export const ENTREE_RYTHME_AVOCAT = "rythmeAvocat";

/** Borne BASSE du niveau : le cran « aucun » du dosage y remonte (l'avocat ne descend pas sous le sobre). */
export const NIVEAU_MIN_AVOCAT: NiveauRythme = "sobre";

/** Borne HAUTE du niveau : le cran « dynamique » du dosage y redescend. */
export const NIVEAU_MAX_AVOCAT: NiveauRythme = "standard";

/**
 * Les poses ouvertes à l'avocat, borne haute de ce que cette fiche pose : du texte qui se construit sur la parole et le
 * plein-cadre des étapes. Aucun cadre, aucune caméra, aucun logo, aucune lumière, aucun nuage de formes.
 */
export const EFFETS_POSES_AVOCAT: readonly string[] = Object.freeze([
  "surlignage-groupe",
  "etape-fond-flou",
  "liste-construite",
  "liste-cascade",
]);

/** Effets que l'avocat ne pose JAMAIS : la lumière plein-écran et le nuage de formes (ni table, ni matrice ne les ouvrent). */
export const EFFETS_JAMAIS_POSES_AVOCAT: readonly string[] = Object.freeze(["noir-blanc-tampon", "nuage-papiers"]);

/** Graine fixe du distributeur (la même que les fiches 29, 31 et 32) : le seul hasard du module. */
export const GRAINE_RYTHME_AVOCAT = 2027;

const fini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);

/**
 * L'interrupteur du rythme de l'avocat est-il allumé ? Seuls `true` EXACT et `{ actif: true }` allument (R-9) ; une
 * entrée absente, `false`, `"true"`, un nombre, une liste, `{ actif: false }` ou toute valeur étrange l'éteignent.
 * Fonction totale : ne lève jamais, une commande sans `entrees` rend `false`.
 */
export function rythmeAvocatAllume(c: Pick<CommandeFabrication, "entrees">): boolean {
  const brut = c?.entrees?.[ENTREE_RYTHME_AVOCAT];
  if (brut === true) return true;
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return false;
  return (brut as { actif?: unknown }).actif === true;
}

/**
 * Niveau du rythme de l'avocat pour un cran de dosage, BORNÉ à `NIVEAU_MIN_AVOCAT` | `NIVEAU_MAX_AVOCAT` : « aucun » et
 * « sobre » rendent « sobre », « standard » et « dynamique » rendent « standard ». Un cran absent ou inconnu suit le
 * niveau par défaut de `niveauDepuisDosage` (« standard »). Fonction totale : ne lève jamais.
 */
export function niveauRythmeAvocat(cran: unknown): NiveauRythme {
  switch (niveauDepuisDosage(cran, GENERATEUR_RYTHME_AVOCAT)) {
    case "sobre":
    case "aucun":
      return NIVEAU_MIN_AVOCAT;
    default:
      return NIVEAU_MAX_AVOCAT;
  }
}

/**
 * Niveau d'intensité que `orchestrerMontage` reçoit quand l'interrupteur est ALLUMÉ, ou `null` quand il est ÉTEINT —
 * c'est ce `null` qui laisse `orchestrer` passer `c.intensite.niveau` comme aujourd'hui. Ne lève jamais.
 */
export function niveauIntensiteRythmeAvocat(c: Pick<CommandeFabrication, "entrees" | "dosageMotion">): NiveauIntensite | null {
  if (!rythmeAvocatAllume(c)) return null;
  return versNiveauIntensite(niveauRythmeAvocat(c?.dosageMotion?.cran));
}

/**
 * Les poses que l'avocat s'autorise à ce niveau : `EFFETS_POSES_AVOCAT` ∩ la matrice B.3 (`effetsPermis`), dans l'ordre
 * de la table. Un niveau inconnu ou fermé rend une liste vide (c'est la matrice qui décide, jamais la table seule).
 */
export function effetsPosesAvocat(niveau: NiveauRythme): string[] {
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_AVOCAT, niveau));
  return EFFETS_POSES_AVOCAT.filter((id) => permis.has(id));
}

/** Demande de poses : les mots de la vidéo montée, sa durée, son ratio et le niveau retenu. */
export interface DemandePosesAvocat {
  /** Mots de la vidéo montée (temps du montage, secondes), tels quels dans la commande (`motsAffiches`). */
  mots: readonly MotHorodate[];
  /** Durée de la vidéo montée, en secondes. */
  dureeSec: number;
  /** Ratio de sortie : 1080 × 1920 (9:16) ou 1920 × 1080 (16:9) — les deux ratios validés par le catalogue. */
  ratio: RatioEffet;
  /** Niveau retenu, borné par `niveauRythmeAvocat`. */
  niveau: NiveauRythme;
}

/**
 * Mots du montage en appuis du distributeur (millisecondes). La liste garde sa LONGUEUR et son ORDRE : une entrée
 * illisible devient un mot vide sans horaire, que ni l'ancrage ni les bornes ne retiennent — les index des poses
 * restent donc ceux de la commande. PUR.
 */
function appuisDesMots(mots: readonly MotHorodate[] | undefined): MotAppui[] {
  const liste: readonly MotHorodate[] = Array.isArray(mots) ? (mots as readonly MotHorodate[]) : [];
  return liste.map((m) => ({ mot: m && typeof m.mot === "string" ? m.mot : "", debutMs: m && fini(m.debutSec) && m.debutSec >= 0 ? Math.round(m.debutSec * 1000) : Number.NaN }));
}

/**
 * Poses du rythme de l'avocat : les appuis du planificateur (`planifierRythme`, générateur « avocat »), distribués par
 * `distribuerEffets` sur les poses permises à ce niveau, avec la graine fixe du module. `[]` quand la durée est
 * illisible ou nulle, quand aucun mot n'est lisible, ou quand la matrice n'ouvre aucune pose de la table.
 *
 * Le distributeur n'ose jamais un effet « a-venir » du catalogue partagé : seules les poses déjà « pret » sortent (voir
 * l'en-tête). PUR et TOTAL : ne lève jamais.
 */
export function posesRythmeAvocat(d: DemandePosesAvocat): PoseEffet[] {
  if (!d) return [];
  const dureeMs = fini(d.dureeSec) ? Math.round(Math.max(0, d.dureeSec) * 1000) : 0;
  if (!(dureeMs > 0)) return [];
  const appuis = appuisDesMots(d.mots);
  if (!appuis.length) return [];
  const permis = effetsPosesAvocat(d.niveau);
  if (!permis.length) return [];
  const plan = planifierRythme({
    dureeMs,
    format: d.ratio === "16:9" ? "horizontal" : "vertical",
    generateur: GENERATEUR_RYTHME_AVOCAT,
    niveau: d.niveau,
    motsMs: appuis.map((m) => m.debutMs).filter(fini),
  });
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots: appuis,
    dureeMs,
    niveau: d.niveau,
    ratio: d.ratio,
    permis,
    catalogue: CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME_AVOCAT,
  });
}

/** Ce que la fiche décide quand l'interrupteur est allumé : le niveau, l'intensité qui en découle et les poses. */
export interface ResultatRythmeAvocat {
  /** Niveau borné à sobre|standard. */
  niveau: NiveauRythme;
  /** Niveau d'intensité passé à `orchestrerMontage` (`versNiveauIntensite(niveau)`). */
  niveauIntensite: NiveauIntensite;
  /** Poses du distributeur, bornées par la table des poses de l'avocat. */
  poses: PoseEffet[];
}

/**
 * Rythme de l'avocat : `null` quand l'interrupteur est ÉTEINT (la sortie d'avant la fiche, à l'identique) ; allumé, le
 * niveau borné du dosage, l'intensité qui en découle et les poses. Ne lève jamais.
 */
export function rythmeAvocat(
  c: Pick<CommandeFabrication, "entrees" | "dosageMotion">,
  mots: readonly MotHorodate[],
  dureeSec: number,
  ratio: RatioEffet,
): ResultatRythmeAvocat | null {
  if (!rythmeAvocatAllume(c)) return null;
  const niveau = niveauRythmeAvocat(c?.dosageMotion?.cran);
  return { niveau, niveauIntensite: versNiveauIntensite(niveau), poses: posesRythmeAvocat({ mots, dureeSec, ratio, niveau }) };
}
