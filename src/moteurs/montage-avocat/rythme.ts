/**
 * RYTHME DU MONTAGE AVOCAT — fiche 33 du plan des effets V4 (« brancher-avocat-v1 »).
 *
 * Même schéma que le face caméra (fiche 29, `moteurs/montage-facecam/rythme.ts`), la démo (fiche 31,
 * `moteurs/montage-demo-facecam/rythme.ts`) et le face caméra animé (fiche 32, `moteurs/montage-facecam-animee/rythme.ts`) :
 * le réglage `rythmeVideo.avocat` est lu par `lireReglageRythme` (le SEUL lecteur des clés `rythmeVideo.*` en base),
 * INJECTÉ (`deps.lire`) pour que la décision se teste sans dépôt. ÉTEINT (le défaut : `null`), la courbe d'intensité du
 * montage avocat garde EXACTEMENT ce qu'elle recevait avant la fiche : `c.intensite.niveau`, aucune pose.
 *
 * NIVEAU : `niveauDepuisDosage(c.dosageMotion?.cran, "avocat")` — la formule des fiches 29/31 — BORNÉ à sobre|standard
 * (`bornerNiveauAvocat`). Le dosage de l'avocat peut descendre jusqu'à « aucun » et monter jusqu'à « dynamique »
 * (`CRANS_PERMIS`) : l'avocat est un format de parole, son rythme ne descend donc pas sous « sobre » et ne monte pas
 * au-dessus de « standard » (le cran « dynamique » est RAMENÉ à « standard »). Le niveau d'intensité transmis à la
 * courbe est `versNiveauIntensite(niveau)` : « sobre » ou « equilibre », jamais « tres-dynamique ».
 *
 * POSES : famille T (texte) limitées à `EFFETS_POSABLES_AVOCAT` — `surlignage-groupe`, `etape-fond-flou`,
 * `liste-construite`, `liste-cascade` — ET permises au générateur par `effetsPermis("avocat", niveau)`. Deux
 * conséquences voulues par la fiche : `noir-blanc-tampon` (famille L, enveloppe vidéo) et `nuage-papiers` (famille F)
 * ne sont JAMAIS posés — ils ne sont pas dans la liste ; et les zooms de la prise (`zoom-impact`, `mouvement-continu`,
 * famille C, portée caméra) restent au monteur de l'avocat (`monteur.ts`), qui les décide déjà. La liste est un
 * PLAFOND : le niveau borné la réduit encore (aujourd'hui, `etape-fond-flou` — le seul `pret` du lot — sort seul).
 *
 * OÙ VONT LES POSES : nulle part dans cette fiche. `orchestrer` (le seul point de la chaîne avocat que la fiche
 * branche) ne reçoit de la courbe que le NIVEAU ; les poses sont rendues ici, prêtes pour la fiche qui les posera dans
 * le plan de scènes de l'avocat (même partage que la fiche 29, dont les poses attendent leur fiche de pose).
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard du distributeur vient d'une graine FIXE :
 * deux appels identiques rendent le même résultat. Le seul accès extérieur est la LECTURE du réglage, injectée.
 */
import type { CommandeFabrication, MotHorodate, NiveauIntensite } from "@/domaine/types";
import { NIVEAU_PAR_DEFAUT, type NiveauRythme } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage, versNiveauIntensite, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { lireReglageRythme } from "@/services/rythme-video";

/** Le générateur de cette fiche : le montage avocat (ligne « avocat » de la matrice B.3). */
export const GENERATEUR_RYTHME_AVOCAT = "avocat";

/**
 * Les poses que l'avocat peut recevoir : famille T (texte) — `surlignage-groupe`, `liste-construite`,
 * `liste-cascade` — et `etape-fond-flou` (famille P, plein-cadre, le titre d'étape déjà `pret`). `noir-blanc-tampon`
 * et `nuage-papiers` n'y sont pas : la fiche les interdit à l'avocat.
 */
export const EFFETS_POSABLES_AVOCAT: readonly string[] = Object.freeze([
  "surlignage-groupe",
  "etape-fond-flou",
  "liste-construite",
  "liste-cascade",
] as const);

/** Les deux bornes du rythme de l'avocat, du plus calme au plus dense. */
export const NIVEAUX_AVOCAT: readonly NiveauRythme[] = Object.freeze(["sobre", "standard"] as const);

/** Graine FIXE : le distributeur est le seul à s'en servir (choix de l'effet et de sa durée). */
export const GRAINE_RYTHME_AVOCAT = 2033;

/** Les quatre niveaux du rythme vidéo, du plus calme au plus dense : l'ordre qui donne son sens à la borne. */
const ORDRE_NIVEAUX: readonly NiveauEffectif[] = Object.freeze(["aucun", "sobre", "standard", "dynamique"] as const);

/** Les quatre ratios du contrat d'effets (les descripteurs ne valident, eux, que 9:16 et 16:9). */
const RATIOS: readonly RatioEffet[] = Object.freeze(["9:16", "4:5", "1:1", "16:9"] as const);

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DepsRythmeAvocat {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Ce que le rythme consulte : les mots du montage, sa durée et le ratio de sortie. */
export interface EntreeRythmeAvocat {
  /** Mots du montage (temps du montage, après coupes), dans l'ordre. */
  mots: readonly MotHorodate[];
  /** Durée du montage (s). */
  dureeSec: number;
  /** Ratio de sortie : `9:16` ou `16:9` (les deux ratios de la fiche). */
  ratio: RatioEffet;
}

/** Ce que la fiche rend : le niveau d'intensité (ou `null` : éteint) et les poses du distributeur. */
export interface ResultatRythmeAvocat {
  /** Niveau d'intensité de la courbe ; `null` quand l'interrupteur est éteint (le montage garde celui de la commande). */
  niveauIntensite: NiveauIntensite | null;
  /** Poses du distributeur, dans l'ordre des mots ; vides quand l'interrupteur est éteint. */
  poses: PoseEffet[];
}

/**
 * Le niveau borné à sobre|standard : « aucun » remonte à « sobre », « dynamique » redescend à « standard », les deux
 * bornes et les valeurs inconnues (ou absentes) restent « standard » par `niveauDepuisDosage`. Ne lève jamais.
 */
export function bornerNiveauAvocat(niveau: unknown): NiveauRythme {
  const rang = ORDRE_NIVEAUX.indexOf(niveau as NiveauEffectif);
  const place = rang < 0 ? ORDRE_NIVEAUX.indexOf(NIVEAU_PAR_DEFAUT) : rang;
  const bas = ORDRE_NIVEAUX.indexOf(NIVEAUX_AVOCAT[0]!);
  const haut = ORDRE_NIVEAUX.indexOf(NIVEAUX_AVOCAT[1]!);
  return ORDRE_NIVEAUX[Math.min(Math.max(place, bas), haut)] as NiveauRythme;
}

/** Le niveau du rythme de l'avocat : le cran du dosage traduit (`niveauDepuisDosage`), puis borné à sobre|standard. */
export function niveauRythmeAvocat(cran: unknown): NiveauRythme {
  return bornerNiveauAvocat(niveauDepuisDosage(cran, GENERATEUR_RYTHME_AVOCAT));
}

/**
 * Les ids que le rythme de l'avocat peut poser à ce niveau : la liste de la fiche (`EFFETS_POSABLES_AVOCAT`) ∩ les
 * effets permis au générateur (`effetsPermis("avocat", niveau)`). Un niveau hors bornes ou inconnu n'ouvre rien.
 */
export function effetsDuRythmeAvocat(niveau: unknown): string[] {
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_AVOCAT, niveau));
  return CATALOGUE_EFFETS_RYTHME.filter((d) => EFFETS_POSABLES_AVOCAT.includes(d.id) && permis.has(d.id)).map((d) => d.id);
}

/** Mots de la transcription à la forme du distributeur (`MotAppui`), en millisecondes du montage. */
function motsAppuis(mots: readonly MotHorodate[]): MotAppui[] {
  const liste: readonly MotHorodate[] = Array.isArray(mots) ? mots : [];
  return liste
    .filter((m): m is MotHorodate => !!m && typeof m.mot === "string" && Number.isFinite(m.debutSec))
    .map((m) => ({ mot: m.mot, debutMs: Math.max(0, Math.round(m.debutSec * 1000)) }));
}

/**
 * Poses du distributeur pour les mots et la durée du montage : les appuis du chef d'orchestre (`planifierRythme`, calés
 * sur les mots) deviennent des poses par `distribuerEffets`, parmi les seuls effets du rythme de l'avocat
 * (`effetsDuRythmeAvocat`). Une durée illisible ne pose rien ; le distributeur écarte lui-même les descripteurs
 * `a-venir` — seuls les effets `pret` de la liste sortent aujourd'hui.
 */
function posesDuRythme(mots: readonly MotHorodate[], dureeSec: number, niveau: NiveauRythme, ratio: RatioEffet): PoseEffet[] {
  const permis = effetsDuRythmeAvocat(niveau);
  if (!permis.length || !(dureeSec > 0)) return [];
  const appuis = motsAppuis(mots);
  if (!appuis.length) return [];
  const dureeMs = Math.round(dureeSec * 1000);
  const plan = planifierRythme({
    dureeMs,
    format: ratio === "16:9" ? "horizontal" : "vertical",
    generateur: GENERATEUR_RYTHME_AVOCAT,
    niveau,
    motsMs: appuis.map((m) => m.debutMs),
  });
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots: appuis,
    dureeMs,
    niveau,
    ratio,
    permis,
    catalogue: CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME_AVOCAT,
  });
}

/**
 * Niveau d'intensité du montage avocat quand l'interrupteur `rythmeVideo.avocat` est allumé : le cran du dosage borné
 * à sobre|standard, traduit par `versNiveauIntensite` (« sobre » ou « equilibre »). `null` quand l'interrupteur est
 * éteint (le défaut) ou quand la lecture échoue : le montage reçoit alors le niveau de la commande, comme aujourd'hui.
 * Fonction totale : la lecture injectée peut lever, elle rend `null`.
 */
export async function niveauIntensiteAvocat(
  c: Pick<CommandeFabrication, "dosageMotion">,
  deps: DepsRythmeAvocat = { lire: lireReglageRythme },
): Promise<NiveauIntensite | null> {
  let reglage: { niveau?: string } | null | undefined;
  try {
    reglage = await deps.lire(GENERATEUR_RYTHME_AVOCAT);
  } catch {
    reglage = null;
  }
  if (!reglage) return null; // éteint (le défaut) ou lecture en échec : jamais allumé sur une panne
  return versNiveauIntensite(niveauRythmeAvocat(c?.dosageMotion?.cran));
}

/**
 * Rythme du montage avocat : interrupteur éteint, la sortie est celle d'avant la fiche (`niveauIntensite: null`,
 * aucune pose) ; allumé, le niveau vient du dosage borné à sobre|standard et les poses du distributeur sont limitées à
 * `EFFETS_POSABLES_AVOCAT`. Ne lève jamais : la lecture peut échouer, elle rend alors `null` (éteint) par le service.
 */
export async function rythmeAvocat(
  c: Pick<CommandeFabrication, "dosageMotion">,
  e: EntreeRythmeAvocat,
  deps: DepsRythmeAvocat = { lire: lireReglageRythme },
): Promise<ResultatRythmeAvocat> {
  const niveauIntensite = await niveauIntensiteAvocat(c, deps);
  if (niveauIntensite === null) return { niveauIntensite: null, poses: [] };
  const niveau = niveauRythmeAvocat(c?.dosageMotion?.cran);
  const duree = Number.isFinite(e?.dureeSec) ? Math.max(0, e.dureeSec) : 0;
  const ratio: RatioEffet = RATIOS.find((r) => r === e?.ratio) ?? "9:16";
  return { niveauIntensite, poses: posesDuRythme(e?.mots ?? [], duree, niveau, ratio) };
}
