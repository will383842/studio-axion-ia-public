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
 * FICHE br-verre-etape-v1 : LE VERRE ET LA PRISE FLOUTÉE DE L'ÉTAPE. Deux ajouts, tous deux dans la TABLE (la borne
 * haute), jamais dans le catalogue partagé :
 *  - `verre` (carte en verre dépoli, famille F, « pret » au catalogue) entre dans `EFFETS_POSES_AVOCAT`. La table ne
 *    décide rien : la matrice B.3 décide, et elle FERME le verre à l'avocat (comme le nuage de papiers : l'avocat n'a
 *    ni nuage ni éventail) — d'où `EFFETS_FERMES_PAR_MATRICE_AVOCAT`. Le distributeur ne l'oserait pas non plus
 *    (`motsMax: 0` : il ne couvre aucun mot), d'où `EFFETS_SANS_MOT_AVOCAT`. Rien de neuf ne sort donc aujourd'hui ;
 *    le jour où la matrice l'ouvrira, il se posera sans toucher à ce module ;
 *  - `etape-fond-flou` (l'étape numérotée) était déjà dans la table : ce que cette fiche ajoute, c'est SA PRISE
 *    FLOUTÉE (C11-C2). `fenetresEtapesAvocat` convertit chaque pose de l'étape en fenêtre de flou du DÉCOR par la
 *    pièce PURE `fondFlouSousEtape` (`briques/motion/titres-couverture/fond-etape.ts`), et `rythmeAvocat` la rend avec
 *    ses poses. La durée de la fenêtre (2,5 s) et ses valeurs viennent de la pièce : la pose ne dit que l'INSTANT de
 *    départ, exactement comme la planche C11-T6b-c. Le flou vise le décor (`cible: "decor"`), jamais la personne.
 * ÉTEINT, rien de tout cela ne change la sortie : `rythmeAvocat` rend toujours `null`.
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`, aucun import de service. Le seul hasard vient de la graine
 * fixe du distributeur. Ne lève jamais : une entrée absurde rend `null` (éteint) ou une liste vide.
 */
import type { FenetreFondFlou, OptionsFondFlouCarte } from "@/briques/motion/habillage-commun/fond-flou-carte";
import { fondFlouSousEtape } from "@/briques/motion/titres-couverture/fond-etape";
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
 * Les poses ouvertes à l'avocat, borne haute de ce que cette fiche pose : du texte qui se construit sur la parole, le
 * plein-cadre des étapes et la carte en verre. Aucun cadre, aucune caméra, aucun logo, aucune lumière.
 *
 * `verre` est ajouté EN FIN de table par la fiche br-verre-etape-v1, comme le catalogue ajoute ses quatre descripteurs
 * en fin de liste : l'ordre d'origine ne bouge pas d'un rang.
 */
export const EFFETS_POSES_AVOCAT: readonly string[] = Object.freeze([
  "surlignage-groupe",
  "etape-fond-flou",
  "liste-construite",
  "liste-cascade",
  "verre",
]);

/** L'effet de l'étape numérotée : « Étape N » sur décor flouté, dont la prise floutée vient de `fond-etape.ts` (C11-C2). */
export const EFFET_ETAPE_AVOCAT = "etape-fond-flou";

/**
 * Effets de la table que la matrice B.3 FERME à l'avocat, à tous les niveaux : le verre y est traité comme le nuage de
 * papiers (l'avocat n'a ni nuage ni éventail). Ils restent dans la table, jamais dans les poses.
 */
export const EFFETS_FERMES_PAR_MATRICE_AVOCAT: readonly string[] = Object.freeze(["verre"]);

/** Effets de la table que le distributeur ne pose JAMAIS : `motsMax: 0`, ils ne couvrent aucun mot dit. */
export const EFFETS_SANS_MOT_AVOCAT: readonly string[] = Object.freeze(["verre"]);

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

/** Les options de la prise floutée, réduites à un objet lisible : une valeur absurde rend les défauts de la pièce. */
function optionsFondFlou(options: OptionsFondFlouCarte | undefined): OptionsFondFlouCarte {
  return options && typeof options === "object" && !Array.isArray(options) ? options : {};
}

/**
 * Fenêtres de flou du DÉCOR sous les poses de l'étape numérotée (C11-C2) : une fenêtre par pose de `EFFET_ETAPE_AVOCAT`,
 * dans l'ordre du temps, calculée par la pièce PURE `fondFlouSousEtape`.
 *
 * La durée (2,5 s : entrée 0,3 + tenue 2 + sortie 0,2) et les valeurs viennent de la pièce : la POSE ne dit que
 * l'INSTANT de départ de l'étape, exactement comme la planche C11-T6b-c. Chaque fenêtre porte `cible: "decor"` : le
 * flou ne peut atteindre que le décor, jamais la personne. Une pose d'un autre effet ne donne aucune fenêtre.
 *
 * `[]` quand aucune pose n'est une étape. PUR et TOTAL : ne lève jamais, une entrée illisible est ignorée.
 */
export function fenetresEtapesAvocat(poses: readonly PoseEffet[], options: OptionsFondFlouCarte = {}): FenetreFondFlou[] {
  const liste: readonly PoseEffet[] = Array.isArray(poses) ? (poses as readonly PoseEffet[]) : [];
  const debutsMs = liste
    .filter((p) => !!p && p.effetId === EFFET_ETAPE_AVOCAT && fini(p.debutMs) && p.debutMs >= 0)
    .map((p) => p.debutMs)
    .sort((a, b) => a - b);
  const reglages = optionsFondFlou(options);
  const fenetres: FenetreFondFlou[] = [];
  for (const debutMs of debutsMs) fenetres.push(...fondFlouSousEtape(debutMs / 1000, reglages));
  return fenetres;
}

/** Ce que la fiche décide quand l'interrupteur est allumé : le niveau, l'intensité qui en découle, les poses et les étapes. */
export interface ResultatRythmeAvocat {
  /** Niveau borné à sobre|standard. */
  niveau: NiveauRythme;
  /** Niveau d'intensité passé à `orchestrerMontage` (`versNiveauIntensite(niveau)`). */
  niveauIntensite: NiveauIntensite;
  /** Poses du distributeur, bornées par la table des poses de l'avocat. */
  poses: PoseEffet[];
  /** Prise floutée de chaque pose de l'étape numérotée (C11-C2), dans l'ordre du temps. */
  fenetresEtapes: FenetreFondFlou[];
}

/**
 * Rythme de l'avocat : `null` quand l'interrupteur est ÉTEINT (la sortie d'avant la fiche, à l'identique) ; allumé, le
 * niveau borné du dosage, l'intensité qui en découle, les poses et la prise floutée de l'étape. Ne lève jamais.
 */
export function rythmeAvocat(
  c: Pick<CommandeFabrication, "entrees" | "dosageMotion">,
  mots: readonly MotHorodate[],
  dureeSec: number,
  ratio: RatioEffet,
): ResultatRythmeAvocat | null {
  if (!rythmeAvocatAllume(c)) return null;
  const niveau = niveauRythmeAvocat(c?.dosageMotion?.cran);
  const poses = posesRythmeAvocat({ mots, dureeSec, ratio, niveau });
  return { niveau, niveauIntensite: versNiveauIntensite(niveau), poses, fenetresEtapes: fenetresEtapesAvocat(poses) };
}
