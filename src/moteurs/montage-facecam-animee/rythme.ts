/**
 * RYTHME DU FACECAM ANIMÉ v4 — fiche 32 du plan des effets V4 : brancher l'interrupteur `rythmeVideo.facecam-animee`.
 *
 * MÊME SCHÉMA QUE LE FACE CAMÉRA (fiche 29) ET LA DÉMO (fiche 31) : le réglage est lu par `lireReglageRythme` (seul
 * lecteur des clés en base), INJECTÉ (`deps.lire`) pour que la décision se teste sans dépôt. ÉTEINT (le défaut : `null`),
 * rien ne change : aucune pose, aucun plan de scènes — la sortie d'avant la fiche, à l'identique. ALLUMÉ :
 *  - le NIVEAU est toujours « dynamique » : c'est le seul cran que `CRANS_PERMIS` ouvre à ce générateur, donc le dosage
 *    de la commande n'a rien à décider ici ;
 *  - seuls les effets de FAMILLE T (texte) de PORTÉE « calque » sont posés : `effetsPermis("facecam-animee",
 *    "dynamique")` ∩ `PIECES_CALQUES` (les calques dont la pièce du plan de scènes existe). Aucun effet de famille C, F,
 *    L, P ou V ; AUCUN ZOOM : les zooms de la v4 restent ceux de la brique de zoom gratuit (C8-Z09), que cette fiche ne
 *    touche pas (elle n'importe rien d'elle et ne rend jamais de fenêtre de zoom) ;
 *  - les poses viennent du distributeur (`distribuerEffets`) sur les appuis du planificateur, avec une graine FIXE :
 *    deux appels identiques rendent le même résultat ;
 *  - chaque pose devient une SCÈNE du plan de scènes (`legende`, `etapes`, `liste-au-mot` : des pièces HORS PORTE — la
 *    porte des objets, `objetsPermis`, n'est jamais forcée), posée en bas (jamais devant le visage) ;
 *  - le plan obtenu passe par `retirerPiecesSousV4` (marge 200 ms) : AUCUN calque ne se pose pendant une plaquette v4,
 *    qui est dessinée par `VideoAnimeeV4.tsx` (jamais touché par cette fiche).
 *
 * EXCEPTION À DEMANDER : `surlignage-groupe` (famille T, portée « calque ») n'est PAS posé. Son trait de surligneur se
 * dessine SUR les mots des sous-titres v4 : sa géométrie n'existe que dans `motion-v4/communs/briques-v4.tsx`, interdit
 * ici. Pour l'avoir, il faudrait entrer DANS le rendu v4 des sous-titres : c'est une exception à demander, jamais un
 * contournement (aucune pièce du plan de scènes ne sait tracer sur les sous-titres).
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard vient de la graine fixe du distributeur.
 * Aucun import de service en dehors de la lecture par défaut du réglage. Ne lève jamais.
 */
import { avecEmpreintes } from "@/briques/plan-scenes/empreinte";
import { VERSION_PLAN_SCENES, type FormatPlan, type MotMinute, type PlanValide, type ScenePlan } from "@/briques/plan-scenes/schema";
import { POSITION_SURE_FACECAM, TRANSITION_MAX_MS, TRANSITION_MIN_MS } from "@/briques/plan-scenes/zones";
import { MARGE_V4_MS, intervallesV4, retirerPiecesSousV4 } from "@/briques/plan-scenes-generateurs/filtre-v4";
import { enMillisecondes } from "@/briques/plan-scenes-generateurs/video";
import { niveauParDefaut } from "@/briques/rythme-video/constantes";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, FamilleEffet, PorteeEffet, PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import type { PlanFacecamAnimee } from "@/domaine/facecam-animee/plan";
import { lireReglageRythme } from "@/services/rythme-video";
import type { MotTranscrit } from "./realisateur";

/** Générateur dont ce module branche le rythme. */
export const GENERATEUR_RYTHME_FACECAM_ANIMEE = "facecam-animee";

/** Famille des effets de cette fiche : le TEXTE (calques), jamais un cadre, une forme, une lumière, un plein-cadre ou une vidéo. */
export const FAMILLE_CALQUES: FamilleEffet = "T";

/** Portée des effets de cette fiche : l'incrustation par-dessus la prise, jamais la coupe, le cadre ni le plein-cadre. */
export const PORTEE_CALQUES: PorteeEffet = "calque";

/** Niveau du rythme : « dynamique », le SEUL cran permis par `CRANS_PERMIS` pour ce générateur. */
export const NIVEAU_RYTHME_FACECAM_ANIMEE = niveauParDefaut(GENERATEUR_RYTHME_FACECAM_ANIMEE);

/** Graine fixe du distributeur (la même que les fiches 29 et 31) : le seul hasard du module. */
export const GRAINE_RYTHME_V4 = 2027;

/** Longueur maximale du texte d'un calque (celle de la pièce `legende` du plan de scènes). */
export const TEXTE_CALQUE_MAX = 80;
/** Longueur maximale d'une ligne d'une pièce de liste (`etapes`, `liste-au-mot`). */
export const LIGNE_CALQUE_MAX = 40;
/** Lignes au plus dans une pièce de liste (`etapes`, `liste-au-mot`). */
export const LIGNES_CALQUE_MAX = 6;
/** Durée d'entrée visée d'une scène de calque (ms) ; bornée par `TRANSITION_MIN_MS` / `TRANSITION_MAX_MS`. */
export const TRANSITION_CALQUE_MS = 400;

/**
 * Les calques de famille T que cette fiche POSE, et la pièce du plan de scènes qui les dessine.
 *
 * Toutes ces pièces sont HORS PORTE (familles `texte` et `donnee` du catalogue du plan de scènes) : aucun objet
 * `objet-*` (porte `objetsPermis`) n'est jamais posé ici.
 */
export const PIECES_CALQUES: Readonly<Record<string, { piece: "legende" | "etapes" | "liste-au-mot"; style?: "bandeau" | "etiquette" | "titre" }>> = Object.freeze({
  // Un mot dit, en très grand : la légende « titre » (même rendu que la planche MotEmphase).
  "mot-emphase": { piece: "legende", style: "titre" },
  // Une capsule de 1 à 4 mots dits : la légende « étiquette » (capsule arrondie, comme la pastille).
  "pastille-montante": { piece: "legende", style: "etiquette" },
  // Une pile de marches qui apparaissent au fil de la voix : la pièce « étapes » (2 à 6 marches).
  "pile-pastilles": { piece: "etapes" },
  // Une liste qui se construit au fil de la voix : la pièce « liste au mot » (2 à 6 lignes).
  "liste-construite": { piece: "liste-au-mot" },
  "liste-cascade": { piece: "liste-au-mot" },
});

/**
 * Effet de famille T écarté par cette fiche : il dessinerait sur les mots des sous-titres v4 (géométrie de
 * `motion-v4/communs/briques-v4.tsx`, interdit ici). Voir « EXCEPTION À DEMANDER » dans l'en-tête.
 */
export const CALQUE_EXCEPTION_A_DEMANDER = "surlignage-groupe";

/**
 * Le catalogue du distributeur, réduit à ces calques et marqués « pret » DANS CETTE COPIE : leurs pièces de rendu
 * existent (le plan de scènes les dessine), alors que le catalogue partagé les porte encore « a-venir » — le
 * distributeur n'ose jamais un effet « a-venir », et le catalogue partagé n'est jamais modifié.
 */
const CATALOGUE_CALQUES: readonly DescripteurEffet[] = Object.freeze(
  CATALOGUE_EFFETS_RYTHME.filter((d) => d.famille === FAMILLE_CALQUES && d.portee === PORTEE_CALQUES && Object.hasOwn(PIECES_CALQUES, d.id)).map((d) => Object.freeze({ ...d, etat: "pret" as const })),
);

/** Les ids posables : la matrice B.3 pour ce générateur au niveau « dynamique », restreinte aux calques de la fiche. */
export function effetsCalquesFacecamAnimee(): string[] {
  return effetsPermis(GENERATEUR_RYTHME_FACECAM_ANIMEE, NIVEAU_RYTHME_FACECAM_ANIMEE).filter((id) => Object.hasOwn(PIECES_CALQUES, id));
}

export interface DemandeRythmeFacecamAnimee {
  /** Plan de mise en scène v4 (celui du réalisateur) : ses plaquettes `elementsV4` retirent les calques posés dessus. */
  plan: PlanFacecamAnimee;
  /** Mots de la vidéo MONTÉE (temps du montage, secondes), tels quels dans `etat.coupes.mots`. */
  mots: readonly MotTranscrit[];
  /** Durée de la vidéo montée, en secondes. */
  dureeSec: number;
  /** Format du plan de scènes : 1080 × 1920 (9:16) ou 1920 × 1080 (16:9), à 25 i/s. */
  format: FormatPlan;
}

/** Ce que la chaîne reçoit : les poses gardées et le plan de scènes des calques (`null` : rien à poser). */
export interface ResultatRythmeFacecamAnimee {
  /** Poses du rythme : aucune ne tombe pendant une plaquette v4 (marge de 200 ms comprise). */
  poses: PoseEffet[];
  /** Plan de scènes des calques, prêt à poser sur la mise en scène (`null` : aucune pose gardée). */
  plan: PlanValide | null;
}

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DependancesRythmeFacecamAnimee {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Rien à poser : la sortie de la fiche quand le réglage est éteint, comme quand rien ne survit au filtre. */
const rien = (): ResultatRythmeFacecamAnimee => ({ poses: [], plan: null });

const fini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);

/** Ratio de sortie du plan de scènes : la seule chose que le distributeur lit du format. */
export function ratioDuFormat(format: Pick<FormatPlan, "largeur" | "hauteur">): RatioEffet {
  return format.largeur > format.hauteur ? "16:9" : "9:16";
}

/** Mots de la vidéo montée, en millisecondes (le temps du plan de scènes) ; une entrée illisible est écartée. */
function motsDuPlan(mots: readonly MotTranscrit[] | undefined): MotMinute[] {
  const liste = Array.isArray(mots) ? mots.filter((m) => !!m) : [];
  return enMillisecondes(liste.map((m) => ({ texte: typeof m.w === "string" ? m.w : "", debutSec: m.a, finSec: m.f })));
}

/** Coupe un texte à `max` caractères, à la fin d'un mot (jamais au milieu d'un mot, sauf mot unique plus long). */
function couperAuMot(texte: string, max: number): string {
  const propre = texte.replace(/\s+/g, " ").trim();
  if (propre.length <= max) return propre;
  const coupe = propre.slice(0, max + 1);
  const espace = coupe.lastIndexOf(" ");
  return (espace > 0 ? coupe.slice(0, espace) : propre.slice(0, max)).replace(/[\s,:;.\-]+$/g, "");
}

/**
 * Indices des mots DITS couverts par une pose : à partir de son mot d'appui, tant que leur début tombe dans la pose.
 * Un mot d'appui introuvable (index hors bornes) se retrouve au premier mot qui commence à l'instant de la pose. PUR.
 */
export function motsDitsDeLaPose(mots: readonly MotMinute[], pose: Pick<PoseEffet, "motIndex" | "debutMs" | "finMs">): number[] {
  const dansLaPose = (k: number) => !!mots[k] && mots[k].debutMs >= pose.debutMs - 1e-6 && mots[k].debutMs < pose.finMs - 1e-6;
  const depart = pose.motIndex >= 0 && dansLaPose(pose.motIndex) ? pose.motIndex : mots.findIndex((_m, k) => dansLaPose(k));
  if (depart < 0) return [];
  const dedans: number[] = [];
  for (let k = depart; k < mots.length && dansLaPose(k); k++) dedans.push(k);
  return dedans;
}

/** Texte d'un calque : les mots DITS, dans l'ordre, coupés à la fin d'un mot. */
function texteDesMots(mots: readonly MotMinute[], indices: readonly number[]): string {
  return couperAuMot(indices.map((k) => mots[k].texte).join(" "), TEXTE_CALQUE_MAX);
}

/** Lignes d'une pièce de liste : une ligne par mot DIT (au plus `LIGNES_CALQUE_MAX`), chacune datée sur son mot. */
function lignesDesMots(mots: readonly MotMinute[], indices: readonly number[], debutMs: number): { texte: string; surMot: number; aMs: number }[] {
  return indices.slice(0, LIGNES_CALQUE_MAX).map((k) => ({ texte: couperAuMot(mots[k].texte, LIGNE_CALQUE_MAX), surMot: k, aMs: Math.max(0, mots[k].debutMs - debutMs) }));
}

/** Pièce et paramètres d'un calque : la table `PIECES_CALQUES`, avec repli sur une légende quand la pièce en demande trop. */
function pieceDuCalque(effetId: string, mots: readonly MotMinute[], indices: readonly number[], pose: PoseEffet): { piece: "legende" | "etapes" | "liste-au-mot"; parametres: Record<string, unknown> } {
  const voulue = PIECES_CALQUES[effetId] ?? { piece: "legende" as const, style: "bandeau" as const };
  // Les pièces de liste demandent 2 à 6 éléments : un seul mot dit reste une légende (jamais une pièce inventée).
  if (voulue.piece !== "legende" && indices.length >= 2) return { piece: voulue.piece, parametres: { elements: lignesDesMots(mots, indices, pose.debutMs) } };
  return { piece: "legende", parametres: { texte: texteDesMots(mots, indices), sousTexte: "", style: voulue.style ?? "bandeau" } };
}

/** Durée d'entrée d'une scène : la même borne que le validateur du plan de scènes (jamais plus du tiers de la scène). */
export function transitionDuCalque(dureeMs: number): number {
  const plafond = Math.max(TRANSITION_MIN_MS, Math.min(TRANSITION_MAX_MS, Math.floor(dureeMs / 3)));
  return Math.min(plafond, TRANSITION_CALQUE_MS);
}

/** Une scène du plan de scènes par pose : pièce du calque, en bas (jamais devant le visage), entrée douce. */
function sceneDuCalque(pose: PoseEffet, rang: number, mots: readonly MotMinute[], indices: readonly number[]): ScenePlan {
  const { piece, parametres } = pieceDuCalque(pose.effetId, mots, indices, pose);
  return {
    id: `calque-${rang + 1}`,
    version: 1,
    mots: { premier: indices[0], dernier: indices[indices.length - 1] },
    debutMs: pose.debutMs,
    finMs: pose.finMs,
    niveau: 1,
    position: POSITION_SURE_FACECAM,
    transition: { entree: "fondu", sortie: "fondu", dureeMs: transitionDuCalque(pose.finMs - pose.debutMs) },
    piece,
    parametres,
  } as unknown as ScenePlan;
}

/**
 * Une scène par pose qui couvre au moins un mot DIT : une pose sans mot (entrée absurde) ne se dessinerait pas, elle
 * est écartée — l'identifiant garde le rang d'origine de la pose (aucune renumérotation). PUR.
 */
function scenesDesCalques(poses: readonly PoseEffet[], mots: readonly MotMinute[]): { pose: PoseEffet; scene: ScenePlan }[] {
  return poses.flatMap((pose, k) => {
    const indices = motsDitsDeLaPose(mots, pose);
    return indices.length ? [{ pose, scene: sceneDuCalque(pose, k, mots, indices) }] : [];
  });
}

/** Plan de scènes des calques (format et mots de la vidéo, habillage de la charte), empreintes comprises. */
function planDesCalques(scenes: readonly ScenePlan[], mots: readonly MotMinute[], format: FormatPlan, dureeMs: number): PlanValide {
  const fin = scenes.reduce((m, s) => Math.max(m, s.finMs), 0);
  return avecEmpreintes({ version: VERSION_PLAN_SCENES, format, facecam: true, dureeMs: Math.max(dureeMs, fin), habillage: { fond: "ivoire", accent: "terracotta" }, mots: [...mots], scenes: [...scenes] });
}

/**
 * Poses du rythme pour une vidéo montée : `[]` quand la durée est illisible ou nulle, quand aucun mot n'est lisible, ou
 * quand aucun calque n'a de place. PUR et TOTAL : ne lève jamais.
 */
export function posesDuRythmeFacecamAnimee(d: Pick<DemandeRythmeFacecamAnimee, "mots" | "dureeSec" | "format">): PoseEffet[] {
  const dureeMs = fini(d.dureeSec) ? Math.round(Math.max(0, d.dureeSec) * 1000) : 0;
  const mots = motsDuPlan(d.mots);
  if (!(dureeMs > 0) || !mots.length) return [];
  const appuis: MotAppui[] = mots.map((m) => ({ mot: m.texte, debutMs: m.debutMs }));
  const ratio = ratioDuFormat(d.format);
  const permis = effetsCalquesFacecamAnimee();
  if (!permis.length) return [];
  const plan = planifierRythme({ dureeMs, format: ratio === "16:9" ? "horizontal" : "vertical", generateur: GENERATEUR_RYTHME_FACECAM_ANIMEE, niveau: NIVEAU_RYTHME_FACECAM_ANIMEE, motsMs: appuis.map((m) => m.debutMs) });
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots: appuis,
    dureeMs,
    niveau: NIVEAU_RYTHME_FACECAM_ANIMEE,
    ratio,
    permis,
    catalogue: CATALOGUE_CALQUES,
    graine: GRAINE_RYTHME_V4,
  });
}

/**
 * Calques du facecam animé v4 (partie pure, sans réglage) : les poses du rythme, puis leur plan de scènes privé des
 * calques qui tombent sous une plaquette v4 (`retirerPiecesSousV4`, marge 200 ms). Les poses rendues sont EXACTEMENT
 * celles dont la scène survit : aucune pose ne se dessine pendant une plaquette. Ne lève jamais.
 */
export function calquesFacecamAnimee(d: DemandeRythmeFacecamAnimee): ResultatRythmeFacecamAnimee {
  const poses = posesDuRythmeFacecamAnimee(d);
  if (!poses.length) return rien();
  const mots = motsDuPlan(d.mots);
  const scenes = scenesDesCalques(poses, mots);
  if (!scenes.length) return rien();
  const dureeMs = fini(d.dureeSec) ? Math.round(Math.max(0, d.dureeSec) * 1000) : 0;
  const plan = planDesCalques(scenes.map((x) => x.scene), mots, d.format, dureeMs);
  // `retirerPiecesSousV4` retire les calques posés sous une plaquette v4 (marge de 200 ms) ; le plan rendu est celui
  // qu'il rend (le même objet quand il n'y a rien à retirer).
  const garde = retirerPiecesSousV4(plan, intervallesV4(d.plan), MARGE_V4_MS);
  if (!garde.scenes.length) return rien();
  const gardees = new Set(garde.scenes.map((s) => s.id));
  return { poses: scenes.filter((x) => gardees.has(x.scene.id)).map((x) => x.pose), plan: garde };
}

/**
 * Jointure du plan de scènes des calques et de celui de la chaîne (lot R2) : les scènes des deux plans sont rangées par
 * instant ; le plan gardé fait foi pour le format, l'habillage et les mots (les scènes des calques sont recalculées dans
 * ce contexte). Sans plan gardé : le plan des calques tel quel. PUR.
 */
export function joindrePlansScenes(calques: PlanValide, garde: PlanValide | null | undefined): PlanValide {
  if (!garde) return calques;
  const scenes = [...calques.scenes, ...garde.scenes].sort((a, b) => a.debutMs - b.debutMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return avecEmpreintes({ ...garde, dureeMs: Math.max(garde.dureeMs, calques.dureeMs), scenes });
}

/**
 * Rythme du facecam animé v4 : réglage éteint (le défaut), la sortie est celle d'avant la fiche (aucune pose, aucun
 * plan de scènes) ; allumé, les calques de famille T se posent, jamais pendant une plaquette. Ne lève jamais : la
 * lecture du réglage peut échouer, elle rend alors `null` (éteint) par le service.
 */
export async function rythmeFacecamAnimee(d: DemandeRythmeFacecamAnimee, deps: DependancesRythmeFacecamAnimee = { lire: lireReglageRythme }): Promise<ResultatRythmeFacecamAnimee> {
  const reglage = await deps.lire(GENERATEUR_RYTHME_FACECAM_ANIMEE);
  if (reglage === null) return rien();
  return calquesFacecamAnimee(d);
}
