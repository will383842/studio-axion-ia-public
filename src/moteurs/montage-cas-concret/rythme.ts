/**
 * RYTHME DU CAS CONCRET — fiche 34 du plan des effets V4 : brancher les poses du rythme dans les TROUS du plan de scènes.
 *
 * CE QUE CETTE FICHE POSE. Le plan de scènes du cas concret (`plan-scenes.ts`, lot R2) est déjà un plan d'écrans : ses
 * scènes couvrent la vidéo. Les poses du rythme ne remplacent JAMAIS une scène existante — elles se posent dans les
 * TROUS, les intervalles de temps que le plan laisse libres (même règle que `objets-au-plan.ts`, qui abandonne une
 * proposition qui chevauche une scène). Une pose qui touche une scène existante est ABANDONNÉE : la durée et les bornes
 * des scènes existantes ne bougent jamais, et leurs empreintes non plus (seules les scènes neuves en reçoivent une).
 *
 * ÉTEINT (le défaut : `actif !== true`), `poserPosesCasConcret` rend LE MÊME plan : la sortie d'avant la fiche, à
 * l'identique — mêmes scènes, mêmes empreintes.
 *
 * ALLUMÉ :
 *  - le niveau vient de l'appelant (`niveau`), borné par la matrice B.3 : `effetsPermis("cas-concret", niveau)` ; un
 *    niveau absent, inconnu ou fermé (« aucun » n'est pas ouvert au cas concret) ne pose rien ;
 *  - la TABLE des poses est celle des familles T (texte), P (plein-cadre), L (lumière) et F (formes) du catalogue du
 *    rythme : `EFFETS_POSES_CAS_CONCRET`. Elle est la BORNE HAUTE, jamais une promesse de rendu : ce qui se pose
 *    vraiment est l'intersection de cette table, de la matrice et des pièces qui existent au plan de scènes
 *    (`PIECES_POSES_...`) ; les deux formes de la fiche br-papier-barre-v1 (`nuage-papiers`, `barre-temps`) sont
 *    DÉCIDÉES par `posesDuRythmeCasConcret` mais ne font pas de scène ;
 *  - les poses viennent du distributeur (`distribuerEffets`) sur les appuis du planificateur (`planifierRythme`,
 *    générateur « cas-concret »), avec une graine FIXE : deux appels identiques rendent le même plan ;
 *  - chaque pose devient une SCÈNE NEUVE (`niveau` 1) dans un trou : pièce du plan de scènes, position de la portée de
 *    l'effet (« plein » pour un plein-cadre, « centre » sinon — c'est la position par défaut du validateur hors face
 *    caméra), entrée en fondu bornée par les bornes du validateur, texte et lignes recopiés des MOTS DITS (rien
 *    d'inventé : ni texte, ni chiffre, ni image).
 *
 * CE QUI N'EST PAS POSÉ, ET POURQUOI (la table reste la borne haute) :
 *  - `surlignage-groupe` (T) : son trait se dessine SUR les mots des sous-titres ; aucune pièce du plan de scènes ne
 *    sait tracer sur les sous-titres (même exception que la fiche 32). Il faudrait une pièce dédiée : à demander ;
 *  - `fin-logo-noir` (P, plein-cadre) et `noir-blanc-tampon` (L, enveloppe-video) : aucune pièce du plan de scènes ne
 *    les rend (le second est le noir et blanc de toute la vidéo, pas le seul tampon) ET le distributeur ne les pose
 *    jamais : `motsMax: 0` au catalogue, donc aucun mot ne les porte (voir `estDescripteurUtilisable`) ;
 *  - `nuage-papiers` (F, calque) et `barre-temps` (F, enveloppe-video), fiche br-papier-barre-v1 : ils sont DÉCIDÉS
 *    (la copie locale du catalogue leur rend un mot, le papier reste borné à une scène sur trois) mais ne font aucune
 *    scène : le premier est un petit objet INSCRIT, la seconde une composition d'enveloppe (`BarreTemps-*`).
 *
 * PETITS OBJETS : un petit objet n'est posé QUE s'il est INSCRIT au registre du plan de scènes
 * (`briques/plan-scenes/briques/objets-inscrits.ts`, importé ici : `PIECES_OBJETS`) ET ouvert par la porte des objets
 * (`objetsPermis`, la même liste que celle du plan de scènes). Porte fermée (le défaut), la pose prend la pièce de
 * repli NON gardée (`liste-au-mot`) : aucune pièce `objet-…` n'est jamais posée sans permission, et aucune pièce
 * inconnue n'est jamais posée.
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`, aucun import de service. Le seul hasard vient de la graine
 * fixe du distributeur. Ne lève JAMAIS : une entrée absurde rend le plan reçu, tel quel.
 */
import { peutPoserPapier } from "@/briques/motion/petits-objets/papier-decoupe";
import { OBJETS_DES_EFFETS_RYTHME, PIECES_OBJETS } from "@/briques/plan-scenes/briques/objets-inscrits";
import { avecEmpreintes } from "@/briques/plan-scenes/empreinte";
import type { MotMinute, PlanValide, ScenePlan } from "@/briques/plan-scenes/schema";
import { SCENE_MIN_MS, TRANSITION_MAX_MS, TRANSITION_MIN_MS } from "@/briques/plan-scenes/zones";
import type { IdPetitObjet } from "@/briques/motion/petits-objets/contrat";
import { niveauParDefaut, type NiveauRythme } from "@/briques/rythme-video/constantes";
import type { NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, FamilleEffet, PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";

/** Générateur dont ce module branche le rythme. */
export const GENERATEUR_RYTHME_CAS_CONCRET = "cas-concret";

/** Graine fixe du distributeur (la même que les fiches 29 à 33) : le seul hasard du module. */
export const GRAINE_RYTHME_CAS_CONCRET = 2027;

/** Niveau du module quand l'appelant n'en donne pas : le profil du générateur (« sobre »), jamais plus dense. */
export const NIVEAU_RYTHME_CAS_CONCRET: NiveauRythme = niveauParDefaut(GENERATEUR_RYTHME_CAS_CONCRET);

/** Niveau accepté par la porte du module (le même vocabulaire que la matrice B.3). */
export type NiveauPosesCasConcret = NiveauEffectif;

/**
 * Les familles de la fiche : le TEXTE, le PLEIN-CADRE, la LUMIÈRE et la FORME (fiche br-papier-barre-v1 : le papier
 * découpé et la barre de temps sont des formes). Jamais un cadre, une caméra, une fenêtre ou une illustration
 * (familles C, V) : le cas concret est un format d'écrans, pas de caméra.
 */
export const FAMILLES_POSES_CAS_CONCRET: readonly FamilleEffet[] = Object.freeze(["T", "P", "L", "F"] as const);

/**
 * BORNE HAUTE des poses du cas concret : les effets des familles T, P, L et F que la matrice B.3 ouvre à ce
 * générateur, dans l'ordre du catalogue. La matrice et les pièces décident ensuite (voir `effetsPosablesCasConcret`).
 *
 * FICHE br-papier-barre-v1 : `nuage-papiers` (papier découpé) et `barre-temps` (barre de temps) entrent dans la table.
 * Les deux sont sans mot au catalogue partagé (`motsMax: 0`) ; une COPIE LOCALE du catalogue leur rend UN mot d'appui
 * (`CATALOGUE_POSES`) pour que le distributeur puisse les poser, sans modifier le catalogue partagé.
 */
export const EFFETS_POSES_CAS_CONCRET: readonly string[] = Object.freeze([
  "pastille-montante",
  "pile-pastilles",
  "mot-emphase",
  "surlignage-groupe",
  "nuage-papiers",
  "liste-construite",
  "liste-cascade",
  "noir-blanc-tampon",
  "fin-logo-noir",
  "barre-temps",
]);

/**
 * Effets de la table que ce module ne pose pas dans le plan de scènes : le surlignage (il dessinerait sur les
 * sous-titres), les deux effets sans mot (`motsMax: 0`) qui n'ont aucune pièce, et les deux effets de la fiche
 * br-papier-barre-v1 (le papier est un petit objet INSCRIT, la barre une composition d'enveloppe). Ils restent dans la
 * table comme borne haute, jamais dans les scènes.
 */
export const EFFETS_SANS_PIECE_CAS_CONCRET: readonly string[] = Object.freeze(["surlignage-groupe", "noir-blanc-tampon", "fin-logo-noir", "nuage-papiers", "barre-temps"]);

/** Effets de la table sans mot au catalogue partagé (`motsMax: 0`) : la copie locale leur rend un mot d'appui. */
export const EFFETS_SANS_MOT_CAS_CONCRET: readonly string[] = Object.freeze(["nuage-papiers", "barre-temps"]);

/** Une pose de la table : sa pièce de repli (jamais gardée), son style, et le petit objet INSCRIT qu'elle préfère. */
export interface PiecePoseCasConcret {
  /** Pièce du plan de scènes qui dessine la pose (familles `texte` et `donnee` : aucune porte). */
  piece: "legende" | "etapes" | "liste-au-mot";
  /** Style de la légende de repli. */
  style?: "bandeau" | "etiquette" | "titre";
  /** Petit objet INSCRIT du registre, préféré quand la porte des objets (`objetsPermis`) l'ouvre. */
  objet?: IdPetitObjet;
  /** Mode de la liste de l'objet : « construite » ou « cascade » (les deux effets de liste du catalogue). */
  mode?: "construite" | "cascade";
}

/**
 * La pièce de chaque pose posable, dans l'ordre de la table. Le texte devient une légende (titre pour un mot mis en
 * avant, étiquette pour une capsule), une pile devient la pièce « étapes », une liste devient « liste au mot » — ou,
 * porte ouverte, le petit objet INSCRIT `objet-liste-cascade` (ses deux modes sont les deux effets de liste).
 */
export const PIECES_POSES_CAS_CONCRET: Readonly<Record<string, PiecePoseCasConcret>> = Object.freeze({
  "mot-emphase": { piece: "legende", style: "titre" },
  "pastille-montante": { piece: "legende", style: "etiquette" },
  "pile-pastilles": { piece: "etapes" },
  "liste-construite": { piece: "liste-au-mot", objet: "objet-liste-cascade", mode: "construite" },
  "liste-cascade": { piece: "liste-au-mot", objet: "objet-liste-cascade", mode: "cascade" },
});

/** Longueur maximale du texte d'une légende (celle de la pièce `legende`). */
export const TEXTE_POSE_MAX = 80;
/** Longueur maximale d'une ligne de liste (celle des éléments des pièces de liste). */
export const LIGNE_POSE_MAX = 40;
/** Lignes au plus dans une pièce de liste (`etapes`, `liste-au-mot`) et dans le petit objet de liste. */
export const LIGNES_POSE_MAX = 5;
/** Mots au plus dans une ligne du petit objet de liste (`MOTS_MAX` des petits objets). */
export const MOTS_LIGNE_MAX = 4;
/** Durée d'entrée visée d'une scène posée (ms) ; bornée par celles du validateur. */
export const TRANSITION_POSE_MS = 400;

/** Ce que la porte du module reçoit : l'interrupteur, le plan du groupe et ce qui décide des poses. */
export interface DemandePosesCasConcret {
  /** L'interrupteur : seul `true` exact allume. Absent ou faux : le plan reçu, tel quel. */
  actif: boolean;
  /** Plan de scènes du groupe (validé) : ses scènes existantes ne sont jamais touchées. */
  plan: PlanValide;
  /** Niveau d'effets retenu (`sobre`, `standard`, `dynamique`). Absent ou inconnu : le profil du générateur. */
  niveau?: NiveauPosesCasConcret;
  /** Pièces d'objets permises par la porte (`objetsPermis`) : un petit objet non permis n'est jamais posé. */
  objetsPermis?: readonly string[];
  /** Graine du distributeur. Absente : la graine fixe du module (deux appels identiques, même plan). */
  graine?: number;
}

const fini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);
const estNiveau = (valeur: unknown): valeur is NiveauEffectif => valeur === "aucun" || valeur === "sobre" || valeur === "standard" || valeur === "dynamique";

/** Le niveau de la demande, ou le profil du générateur : une valeur étrangère ne pose jamais plus que le défaut. */
export function niveauPosesCasConcret(niveau: unknown): NiveauEffectif {
  return estNiveau(niveau) ? niveau : NIVEAU_RYTHME_CAS_CONCRET;
}

/** Ratio du plan : 16:9 quand la toile est plus large que haute, 9:16 sinon (les deux ratios du catalogue). */
export function ratioDuPlan(format: { largeur?: unknown; hauteur?: unknown } | undefined): RatioEffet {
  const largeur = format?.largeur;
  const hauteur = format?.hauteur;
  return fini(largeur) && fini(hauteur) && largeur > hauteur ? "16:9" : "9:16";
}

/** Les poses que la TABLE ouvre à ce niveau : table ∩ matrice B.3, dans l'ordre de la table. */
export function effetsPosesCasConcret(niveau: unknown): string[] {
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_CAS_CONCRET, niveauPosesCasConcret(niveau)));
  return EFFETS_POSES_CAS_CONCRET.filter((id) => permis.has(id));
}

/** Les poses qui ont une PIÈCE au plan de scènes : celles qui peuvent vraiment faire une scène. */
export function effetsPosablesCasConcret(niveau: unknown): string[] {
  return effetsPosesCasConcret(niveau).filter((id) => Object.hasOwn(PIECES_POSES_CAS_CONCRET, id));
}

/** Les effets sans mot de la fiche, en ensemble : leur copie locale reçoit UN mot d'appui. */
const SANS_MOT_CAS_CONCRET: ReadonlySet<string> = new Set(EFFETS_SANS_MOT_CAS_CONCRET);

/**
 * Les poses que le DISTRIBUTEUR reçoit : celles qui ont une pièce, plus les deux effets sans mot de la fiche
 * br-papier-barre-v1 (leur copie locale leur rend un mot). Un effet fermé par la matrice n'y entre jamais.
 */
export function effetsDistribuablesCasConcret(niveau: unknown): string[] {
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_CAS_CONCRET, niveauPosesCasConcret(niveau)));
  return EFFETS_POSES_CAS_CONCRET.filter((id) => (Object.hasOwn(PIECES_POSES_CAS_CONCRET, id) || SANS_MOT_CAS_CONCRET.has(id)) && permis.has(id));
}

/**
 * Le catalogue du distributeur, réduit aux poses distribuables et marquées « pret » DANS CETTE COPIE : leurs pièces de
 * rendu existent (le plan de scènes les dessine), alors que le catalogue partagé les porte encore « a-venir » — le
 * distributeur n'ose jamais un effet « a-venir », et le catalogue partagé n'est JAMAIS modifié ici. Les deux effets
 * sans mot de la fiche br-papier-barre-v1 reçoivent EN PLUS `motsMax: 1` : sans ce mot d'appui, ils seraient refusés.
 */
const CATALOGUE_POSES: readonly DescripteurEffet[] = Object.freeze(
  CATALOGUE_EFFETS_RYTHME.filter((d) => Object.hasOwn(PIECES_POSES_CAS_CONCRET, d.id) || SANS_MOT_CAS_CONCRET.has(d.id)).map((d) =>
    Object.freeze({ ...d, etat: "pret" as const, ...(SANS_MOT_CAS_CONCRET.has(d.id) ? { motsMax: 1 } : {}) }),
  ),
);

/** Position d'une scène posée : le plein écran pour un effet plein-cadre, le centre sinon (défaut hors face caméra). */
function positionDeLaPose(effetId: string): "centre" | "plein" {
  const d = CATALOGUE_EFFETS_RYTHME.find((x) => x.id === effetId);
  return d && (d.portee === "plein-cadre" || d.portee === "enveloppe-video") ? "plein" : "centre";
}

/** Coupe un texte à `max` caractères, à la fin d'un mot (jamais au milieu d'un mot, sauf mot unique plus long). */
function couperAuMot(texte: string, max: number): string {
  const propre = texte.replace(/\s+/g, " ").trim();
  if (propre.length <= max) return propre;
  const coupe = propre.slice(0, max + 1);
  const espace = coupe.lastIndexOf(" ");
  return (espace > 0 ? coupe.slice(0, espace) : propre.slice(0, max)).replace(/[\s,:;.\-]+$/g, "");
}

/** Les `max` premiers mots d'un texte, recollés : une ligne de petit objet ne dépasse jamais quatre mots. */
function couperMots(texte: string, max: number): string {
  return texte.replace(/\s+/g, " ").trim().split(" ").slice(0, max).join(" ");
}

/**
 * Indices des mots DITS couverts par une pose : à partir de son mot d'appui, tant que leur début tombe dans la pose.
 * Un mot d'appui introuvable se retrouve au premier mot qui commence à l'instant de la pose. PUR.
 */
export function motsDitsDeLaPose(mots: readonly MotMinute[], pose: Pick<PoseEffet, "motIndex" | "debutMs" | "finMs">): number[] {
  const dansLaPose = (k: number) => !!mots[k] && mots[k].debutMs >= pose.debutMs - 1e-6 && mots[k].debutMs < pose.finMs - 1e-6;
  const depart = pose.motIndex >= 0 && dansLaPose(pose.motIndex) ? pose.motIndex : mots.findIndex((_m, k) => dansLaPose(k));
  if (depart < 0) return [];
  const dedans: number[] = [];
  for (let k = depart; k < mots.length && dansLaPose(k); k++) dedans.push(k);
  return dedans;
}

/** Durée d'entrée d'une scène posée : jamais plus du tiers de la scène, jamais hors des bornes du validateur. */
export function transitionDeLaPose(dureeMs: number): number {
  const plafond = Math.max(TRANSITION_MIN_MS, Math.min(TRANSITION_MAX_MS, Math.floor(dureeMs / 3)));
  return Math.min(plafond, TRANSITION_POSE_MS);
}

/** Petit objet INSCRIT au registre et ouvert par la porte : ses bornes de durée, ou `undefined` (aucune pièce inventée). */
function objetInscritEtPermis(id: unknown, objetsPermis: readonly string[] | undefined): { minMs: number; maxMs: number } | undefined {
  if (typeof id !== "string" || !Object.hasOwn(PIECES_OBJETS, id)) return undefined;
  if (!Array.isArray(objetsPermis) || !objetsPermis.includes(id)) return undefined;
  const duree = PIECES_OBJETS[id as IdPetitObjet]?.dureeSec;
  if (!duree || !fini(duree.min) || !fini(duree.max)) return undefined;
  return { minMs: Math.max(SCENE_MIN_MS, Math.round(duree.min * 1000)), maxMs: Math.max(0, Math.round(duree.max * 1000)) };
}

/** Ce qu'une pose donne : sa pièce, ses paramètres (recopiés des mots dits), et sa durée minimale de scène. */
interface PieceDeLaPose {
  piece: string;
  parametres: Record<string, unknown>;
  minMs: number;
  maxMs: number;
}

/**
 * Pièce et paramètres d'une pose, d'après les mots DITS : la pièce de la table, le petit objet INSCRIT quand la porte
 * l'ouvre, et le repli en légende quand la pièce demandée ne peut pas se poser (moins de deux mots pour une liste).
 * `null` : rien à poser (aucun mot lisible). Aucune valeur n'est inventée : tout est recopié des mots dits.
 */
function pieceDeLaPose(effetId: string, mots: readonly MotMinute[], indices: readonly number[], debutMs: number, objetsPermis: readonly string[] | undefined): PieceDeLaPose | null {
  const spec = PIECES_POSES_CAS_CONCRET[effetId];
  if (!spec || !indices.length) return null;
  const texte = couperAuMot(indices.map((k) => mots[k].texte).join(" "), TEXTE_POSE_MAX);
  if (!texte) return null;
  const aMs = (k: number) => Math.max(0, Math.round(mots[k].debutMs - debutMs));
  const elements = indices.slice(0, LIGNES_POSE_MAX).map((k) => ({ texte: couperAuMot(mots[k].texte, LIGNE_POSE_MAX), surMot: k, aMs: aMs(k) }));
  const propre = elements.filter((e) => e.texte !== "");
  // Lignes du petit objet : quatre mots au plus, recopiés des mots dits, dans l'ordre où ils sont dits.
  const lignesObjet = indices
    .slice(0, LIGNES_POSE_MAX)
    .map((k) => ({ ligne: couperMots(mots[k].texte, MOTS_LIGNE_MAX), aMs: aMs(k) }))
    .filter((l) => l.ligne !== "");
  const borne = (min: number, max: number): { minMs: number; maxMs: number } => ({ minMs: min, maxMs: max });
  if (spec.objet) {
    const objet = objetInscritEtPermis(spec.objet, objetsPermis);
    if (objet && lignesObjet.length >= 2) {
      return { piece: spec.objet, parametres: { lignes: lignesObjet.map((l) => l.ligne), mode: spec.mode ?? "construite", instantsMs: lignesObjet.map((l) => l.aMs) }, ...borne(objet.minMs, objet.maxMs) };
    }
  }
  if (spec.piece !== "legende" && propre.length >= 2) return { piece: spec.piece, parametres: { elements: propre }, ...borne(SCENE_MIN_MS, Number.POSITIVE_INFINITY) };
  return { piece: "legende", parametres: { texte, sousTexte: "", style: spec.style ?? "bandeau" }, ...borne(SCENE_MIN_MS, Number.POSITIVE_INFINITY) };
}

/** Une scène NEUVE par pose, dans un TROU du plan : jamais sur une scène existante, jamais sur une autre pose. */
function scenesDesPoses(poses: readonly PoseEffet[], mots: readonly MotMinute[], plan: PlanValide, objetsPermis: readonly string[] | undefined): ScenePlan[] {
  const dureeMs = Math.round(plan.dureeMs);
  const occupees = plan.scenes.map((s) => ({ debutMs: s.debutMs, finMs: s.finMs }));
  const neuves: ScenePlan[] = [];
  let rang = 1;
  for (const pose of poses) {
    const debutMs = Math.max(0, Math.round(pose.debutMs));
    const finPose = Math.min(Math.round(pose.finMs), dureeMs);
    if (!(finPose > debutMs)) continue;
    // Le TROU : la pose ne doit toucher AUCUNE scène existante (même test que `objets-au-plan.ts`), ni une pose déjà posée.
    if (occupees.some((o) => debutMs < o.finMs && o.debutMs < finPose)) continue;
    const indices = motsDitsDeLaPose(mots, pose);
    const piece = pieceDeLaPose(pose.effetId, mots, indices, debutMs, objetsPermis);
    if (!piece) continue;
    // Fin de la scène : la pose, allongée jusqu'au minimum de la pièce, jamais au-delà du trou ni de la durée du plan.
    const suivante = occupees.reduce((min, o) => (o.debutMs >= finPose ? Math.min(min, o.debutMs) : min), dureeMs);
    const finMs = Math.min(Math.max(finPose, debutMs + piece.minMs), suivante, dureeMs, debutMs + piece.maxMs);
    if (finMs - debutMs < piece.minMs) continue;
    while (plan.scenes.some((s) => s.id === `r${rang}`) || neuves.some((s) => s.id === `r${rang}`)) rang++;
    occupees.push({ debutMs, finMs });
    neuves.push({
      id: `r${rang}`,
      version: 1,
      mots: { premier: indices[0] as number, dernier: indices[indices.length - 1] as number },
      debutMs,
      finMs,
      niveau: 1,
      position: positionDeLaPose(pose.effetId),
      transition: { entree: "fondu", sortie: "fondu", dureeMs: transitionDeLaPose(finMs - debutMs) },
      piece: piece.piece,
      parametres: piece.parametres,
    } as unknown as ScenePlan);
    rang++;
  }
  return neuves;
}

/** Ce qu'il faut pour décider les poses : le plan, ses mots, son cadre, le niveau et la graine. */
interface ContextePosesCasConcret {
  plan: PlanValide;
  dureeMs: number;
  niveau: NiveauEffectif;
  mots: MotMinute[];
  appuis: MotAppui[];
  ratio: RatioEffet;
  permis: string[];
  graine: number;
}

/**
 * Lit une demande de poses : `null` quand elle est éteinte, sans plan, sans niveau ouvert, sans durée, sans mot ou
 * quand la matrice n'ouvre aucune pose distribuable. Ne lève jamais.
 */
function contextePosesCasConcret(d: DemandePosesCasConcret): ContextePosesCasConcret | null {
  const plan = d?.plan;
  // Sans scène, il n'y a pas de plan à enrichir : le module n'invente jamais un plan (il n'ajoute que dans ses trous).
  if (d?.actif !== true || !plan || !Array.isArray(plan.scenes) || !plan.scenes.length) return null;
  const niveau = niveauPosesCasConcret(d.niveau);
  const permis = effetsDistribuablesCasConcret(niveau);
  if (!permis.length) return null;
  const dureeMs = Math.round(plan.dureeMs);
  if (!(dureeMs > 0)) return null;
  const bruts = Array.isArray(plan.mots) ? plan.mots : [];
  if (!bruts.length) return null;
  // La liste garde sa LONGUEUR et son ORDRE : une entrée illisible devient un mot vide sans horaire, que ni
  // l'ancrage ni les bornes ne retiennent — les index des poses restent ceux des mots du plan.
  const mots: MotMinute[] = bruts.map((m) => ({ texte: m && typeof m.texte === "string" ? m.texte : "", debutMs: m && fini(m.debutMs) ? Math.round(m.debutMs) : Number.NaN, finMs: m && fini(m.finMs) ? Math.round(m.finMs) : Number.NaN }));
  const appuis: MotAppui[] = mots.map((m) => ({ mot: m.texte, debutMs: m.debutMs }));
  return {
    plan,
    dureeMs,
    niveau,
    mots,
    appuis,
    ratio: ratioDuPlan(plan.format),
    permis,
    graine: fini(d.graine) ? Math.trunc(d.graine) : GRAINE_RYTHME_CAS_CONCRET,
  };
}

/**
 * Règle du papier découpé (`papier-decoupe.ts`) : « au plus 1 scène sur 3 ». Les poses `nuage-papiers` au-delà du
 * quota sont RETIRÉES (jamais déplacées) ; les autres effets gardent leur place. Fonction pure.
 */
function limiterPapierCasConcret(poses: readonly PoseEffet[], nbScenes: number): PoseEffet[] {
  let deja = 0;
  return poses.filter((pose) => {
    if (!Object.hasOwn(OBJETS_DES_EFFETS_RYTHME, pose.effetId)) return true;
    if (!peutPoserPapier(deja, nbScenes)) return false;
    deja += 1;
    return true;
  });
}

/** Les poses du distributeur pour un contexte lisible, papier limité à une scène sur trois. */
function posesCalculeesCasConcret(c: ContextePosesCasConcret): PoseEffet[] {
  const rythme = planifierRythme({
    dureeMs: c.dureeMs,
    format: c.ratio === "16:9" ? "horizontal" : "vertical",
    generateur: GENERATEUR_RYTHME_CAS_CONCRET,
    ...(c.niveau === "aucun" ? {} : { niveau: c.niveau }),
    motsMs: c.appuis.map((a) => a.debutMs).filter(fini),
  });
  const poses = distribuerEffets({
    instants: depuisPlanificateur(rythme),
    mots: c.appuis,
    dureeMs: c.dureeMs,
    niveau: c.niveau,
    ratio: c.ratio,
    permis: c.permis,
    catalogue: CATALOGUE_POSES,
    graine: c.graine,
  });
  return limiterPapierCasConcret(poses, c.plan.scenes.length);
}

/**
 * Les poses du rythme du cas concret, SANS les poser dans le plan : la DÉCISION du distributeur, papier découpé
 * limité à une scène sur trois. ÉTEINT (le défaut) ou entrée illisible : `[]`. PUR et TOTAL : ne lève jamais.
 */
export function posesDuRythmeCasConcret(d: DemandePosesCasConcret): PoseEffet[] {
  try {
    const c = contextePosesCasConcret(d);
    return c ? posesCalculeesCasConcret(c) : [];
  } catch {
    return [];
  }
}

/** Alias du nom des autres générateurs (`posesRythmeAvocat`, `posesRythmeImageVideo`) : la même décision de poses. */
export function posesRythmeCasConcret(d: DemandePosesCasConcret): PoseEffet[] {
  return posesDuRythmeCasConcret(d);
}

/**
 * Les poses du rythme du cas concret, posées dans les TROUS du plan de scènes.
 *
 * ÉTEINT (`actif !== true`), sans niveau ouvert, sans mot lisible, sans pose du distributeur ou sans trou assez grand :
 * LE MÊME plan est rendu (mêmes scènes, mêmes empreintes). Allumé : les scènes neuves s'ajoutent, triées par instant,
 * et les scènes existantes gardent leur contenu, leurs bornes et leur empreinte. Le papier découpé et la barre de temps
 * sont DÉCIDÉS (voir `posesDuRythmeCasConcret`) mais ne font pas de scène : l'un est un petit objet, l'autre une
 * composition d'enveloppe. PUR et TOTAL : ne lève jamais.
 */
export function poserPosesCasConcret(d: DemandePosesCasConcret): PlanValide {
  const plan = d?.plan;
  try {
    const c = contextePosesCasConcret(d);
    if (!c) return plan;
    const poses = posesCalculeesCasConcret(c);
    if (!poses.length) return plan;
    const neuves = scenesDesPoses(poses, c.mots, c.plan, d.objetsPermis);
    if (!neuves.length) return plan;
    return avecEmpreintes({ ...c.plan, scenes: [...c.plan.scenes, ...neuves].sort((a, b) => a.debutMs - b.debutMs) });
  } catch {
    return plan;
  }
}
