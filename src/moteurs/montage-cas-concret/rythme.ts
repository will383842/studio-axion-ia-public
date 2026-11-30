/**
 * RYTHME DU CAS CONCRET — fiche 34 du plan des effets V4 (« brancher-cas-concret-v1 »).
 *
 * Même schéma que les fiches 29 à 33 : le réglage `rythmeVideo.cas-concret` est lu par `lireReglageRythme` (le SEUL
 * lecteur des clés `rythmeVideo.*` en base), INJECTÉ (`deps.lire`) pour que la décision se teste sans dépôt. ÉTEINT (le
 * défaut : `null`, ou une lecture en échec), ce module ne rend AUCUNE pose : le plan de scènes du cas concret est rendu
 * tel quel, avec les mêmes empreintes de scènes qu'avant la fiche.
 *
 * NIVEAU : `niveauDepuisDosage(cran, "cas-concret")` — le cran du dosage de la vidéo. Le cas concret n'a pas le cran
 * « aucun » (`CRANS_PERMIS` : sobre, equilibre, dynamique) : « sobre », « standard » et « dynamique » sont ouverts.
 *
 * POSES : familles T (texte), P (plein-cadre) et L (lumière) du catalogue, limitées à `effetsPermis("cas-concret",
 * niveau)`, et jamais un effet qui exige un visage (`exigeVisage`, `exigeVideoFacecam`) : le cas concret n'a AUCUNE
 * image de visage — c'est déjà la règle de la matrice B.3, où `etape-fond-flou` ne lui est pas permis. Les zooms de la
 * prise (famille C) et les formes (famille F) ne sont pas de cette fiche : ils restent au monteur du cas concret.
 *
 * OÙ VONT LES POSES : dans les TROUS du plan de scènes du groupe — jamais sur une scène existante, jamais sur une autre
 * pose (même règle et même forme que `briques/plan-scenes-generateurs/objets-au-plan.ts`). Chaque pose devient UNE
 * scène de niveau 1 : la pièce du plan de scènes qui porte l'effet (`PIECE_PAR_EFFET`), posée sur les mots DITS sous la
 * pose — le texte est recopié de `plan.mots`, rien n'est inventé —, avec les bornes de la pose. Les scènes existantes
 * ne sont NI déplacées NI redimensionnées : elles sont recopiées telles quelles, bornes et durée comprises.
 *
 * PETITS OBJETS : une pièce de la famille « objet » n'est posée que si elle est INSCRITE au catalogue du plan
 * (`CATALOGUE_BRIQUES`, famille « objet ») ET permise par le profil figé (`objetsPermis`, porte C9-33) ; ses paramètres
 * sont ceux que la définition de la pièce accepte (`schema.safeParse`). Aucun objet inventé, aucun paramètre fabriqué :
 * une pose que la pièce refuse est ABANDONNÉE.
 *
 * LA FAMILLE L : aucune pièce du plan de scènes ne porte une enveloppe vidéo — `noir-blanc-tampon` est la seule de la
 * famille L et elle habille toute la vidéo. Une pose de lumière est donc abandonnée : c'est la conséquence de la règle,
 * pas un oubli (l'effet est de toute façon `a-venir`, comme les six effets de famille T du catalogue).
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard du distributeur vient d'une graine FIXE :
 * deux appels identiques rendent le même résultat. Le seul accès extérieur est la LECTURE du réglage, injectée.
 */
import { CATALOGUE_BRIQUES, type IdPiece } from "@/briques/plan-scenes/catalogue";
import { avecEmpreintes } from "@/briques/plan-scenes/empreinte";
import { estGardee } from "@/briques/plan-scenes/pieces-gardees";
import type { MotMinute, PlanValide, ScenePlan } from "@/briques/plan-scenes/schema";
import { SCENE_MIN_MS, type Position } from "@/briques/plan-scenes/zones";
import { niveauDepuisDosage, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME, effetParId } from "@/briques/rythme-video/effets/catalogue";
import type { FamilleEffet, PoseEffet, PorteeEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { lireReglageRythme } from "@/services/rythme-video";

/** Le générateur de cette fiche : le cas concret (ligne « cas-concret » de la matrice B.3). */
export const GENERATEUR_RYTHME_CAS_CONCRET = "cas-concret";

/** Graine FIXE : le distributeur est le seul à s'en servir (choix de l'effet et de sa durée). */
export const GRAINE_RYTHME_CAS_CONCRET = 2034;

/** Les trois familles que cette fiche pose : texte (T), plein-cadre (P) et lumière (L). */
export const FAMILLES_POSABLES_CAS_CONCRET: readonly FamilleEffet[] = Object.freeze(["T", "P", "L"] as const);

/** Les ids du catalogue de ces trois familles, dans l'ordre du catalogue (la liste de la fiche, familles comprises). */
export const EFFETS_POSABLES_CAS_CONCRET: readonly string[] = Object.freeze(
  CATALOGUE_EFFETS_RYTHME.filter((d) => FAMILLES_POSABLES_CAS_CONCRET.includes(d.famille)).map((d) => d.id),
);

/**
 * La pièce du plan de scènes qui porte chaque effet posable, dans l'ordre du catalogue.
 *  - famille T : les mots DITS, en légende (`legende`), sauf `surlignage-groupe` — le surlignage passe par le PETIT
 *    OBJET INSCRIT `objet-surligneur`, donc derrière la porte `objetsPermis` (porte C9-33) ;
 *  - famille P : le carton plein écran, la même légende en style « titre » et en position « plein » ;
 *  - famille L : AUCUNE entrée — aucune pièce du plan de scènes ne porte une enveloppe vidéo (voir l'en-tête).
 */
export const PIECE_PAR_EFFET: Readonly<Record<string, IdPiece>> = Object.freeze({
  "mot-emphase": "legende",
  "surlignage-groupe": "objet-surligneur",
  "liste-construite": "legende",
  "liste-cascade": "legende",
  "pastille-montante": "legende",
  "pile-pastilles": "legende",
  "etape-fond-flou": "legende",
  "fin-logo-noir": "legende",
});

/** Zone de la scène selon la portée de l'effet : la bande haute en calque, tout l'écran en plein-cadre. */
export const POSITION_PAR_PORTEE: Readonly<Record<PorteeEffet, Position>> = Object.freeze({
  coupe: "haut",
  camera: "haut",
  calque: "haut",
  "plein-cadre": "plein",
  "enveloppe-video": "plein",
});

/** Style de légende selon la portée de l'effet (bornes de `schemaLegende`) : bandeau en calque, titre en plein-cadre. */
const STYLE_PAR_PORTEE: Readonly<Record<PorteeEffet, "bandeau" | "titre">> = Object.freeze({
  coupe: "bandeau",
  camera: "bandeau",
  calque: "bandeau",
  "plein-cadre": "titre",
  "enveloppe-video": "titre",
});

/** Bande du surligneur, en % de la toile de la pièce (géométrie, aucun contenu) — bornes de la définition de l'objet. */
const BANDE_SURLIGNEUR = Object.freeze({ x: 8, y: 50, largeur: 84 });

/** Longueur maximale du texte d'une pose (borne de `schemaLegende`). */
const TEXTE_POSE_MAX = 80;

/** Transition de la scène posée (bornes de `zones.ts` : 200 à 800 ms). */
const TRANSITION_POSE = { entree: "fondu", sortie: "fondu", dureeMs: 400 } as const;

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DepsRythmeCasConcret {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Ce que le rythme consulte : le plan du groupe (ses mots, sa durée, son format). */
export interface EntreeRythmeCasConcret {
  plan: PlanValide;
  /** Cran du dosage de la vidéo : `niveauDepuisDosage(cran, "cas-concret")` en fait le niveau du rythme. */
  cran?: unknown;
}

/** Ce que la fiche rend : le niveau du rythme (ou `null` : éteint) et les poses du distributeur. */
export interface ResultatRythmeCasConcret {
  /** Niveau du rythme ; `null` quand l'interrupteur est éteint. */
  niveau: NiveauEffectif | null;
  /** Poses du distributeur, dans l'ordre du plan ; vides quand l'interrupteur est éteint. */
  poses: PoseEffet[];
}

/** Options de pose : les pièces permises par le profil figé (porte C9-33 des petits objets). */
export interface OptionsPoseRythme {
  objetsPermis?: readonly string[];
}

/** Le niveau du rythme du cas concret : le cran du dosage traduit par `niveauDepuisDosage`. Ne lève jamais. */
export function niveauRythmeCasConcret(cran: unknown): NiveauEffectif {
  return niveauDepuisDosage(cran, GENERATEUR_RYTHME_CAS_CONCRET);
}

/**
 * Les ids que le rythme du cas concret peut poser à ce niveau : les familles T, P et L du catalogue (`EFFETS_POSABLES_*`)
 * ∩ les effets permis au générateur (`effetsPermis("cas-concret", niveau)`), sans jamais un effet qui exige un visage.
 * Un niveau hors bornes ou inconnu n'ouvre rien.
 */
export function effetsDuRythmeCasConcret(niveau: unknown): string[] {
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_CAS_CONCRET, niveau));
  return CATALOGUE_EFFETS_RYTHME.filter(
    (d) => FAMILLES_POSABLES_CAS_CONCRET.includes(d.famille) && !d.exigeVisage && !d.exigeVideoFacecam && permis.has(d.id),
  ).map((d) => d.id);
}

/** Ratio du catalogue d'effets d'après les dimensions du plan (1080 × 1920 → 9:16 ; 1920 × 1080 → 16:9). */
export function ratioDuPlan(plan: { format?: { largeur?: number; hauteur?: number } }): RatioEffet {
  return (plan?.format?.largeur ?? 0) >= (plan?.format?.hauteur ?? 0) ? "16:9" : "9:16";
}

/** Mots du plan à la forme du distributeur (`MotAppui`), dans l'ordre ; une entrée illisible est écartée. */
function motsAppuis(plan: PlanValide): MotAppui[] {
  const liste: readonly MotMinute[] = Array.isArray(plan?.mots) ? plan.mots : [];
  return liste
    .filter((m): m is MotMinute => !!m && typeof m.texte === "string" && Number.isFinite(m.debutMs))
    .map((m) => ({ mot: m.texte, debutMs: Math.max(0, Math.round(m.debutMs)) }));
}

/**
 * Poses du distributeur pour le plan du groupe : les appuis du chef d'orchestre (`planifierRythme`, calés sur les mots)
 * deviennent des poses par `distribuerEffets`, parmi les seuls effets du rythme du cas concret
 * (`effetsDuRythmeCasConcret`). Une durée illisible ne pose rien ; le distributeur écarte lui-même les descripteurs
 * `a-venir` — seuls les effets `pret` de la liste sortent aujourd'hui.
 */
function posesDuRythme(plan: PlanValide, niveau: NiveauEffectif): PoseEffet[] {
  const permis = effetsDuRythmeCasConcret(niveau);
  if (!permis.length || !plan) return [];
  const dureeMs = Number.isFinite(plan.dureeMs) ? Math.round(plan.dureeMs) : 0;
  const appuis = motsAppuis(plan);
  if (!(dureeMs > 0) || !appuis.length) return [];
  const ratio = ratioDuPlan(plan);
  const planifie = planifierRythme({
    dureeMs,
    format: ratio === "16:9" ? "horizontal" : "vertical",
    generateur: GENERATEUR_RYTHME_CAS_CONCRET,
    ...(niveau !== "aucun" ? { niveau } : {}),
    motsMs: appuis.map((m) => m.debutMs),
  });
  return distribuerEffets({
    instants: depuisPlanificateur(planifie),
    mots: appuis,
    dureeMs,
    niveau,
    ratio,
    permis,
    catalogue: CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME_CAS_CONCRET,
  });
}

/**
 * Paramètres de la scène posée pour cette pièce : le texte DIT (recopié du plan) et la géométrie de la pièce. `null`
 * quand la pièce n'a pas de paramètres connus de cette fiche — la pose est alors abandonnée, jamais bricolée.
 */
function parametresDeLaPose(piece: IdPiece, texte: string, portee: PorteeEffet): unknown {
  switch (piece) {
    case "legende":
      return { texte, sousTexte: "", style: STYLE_PAR_PORTEE[portee] };
    case "objet-surligneur":
      return { ...BANDE_SURLIGNEUR };
    default:
      return null;
  }
}

/**
 * Pose les poses du rythme dans les TROUS du plan de scènes : une scène de niveau 1 par pose, sur la pièce qui porte
 * l'effet (`PIECE_PAR_EFFET`), portant les mots DITS sous la pose — rien d'inventé.
 *
 * Une pose est ABANDONNÉE quand : son effet n'a pas de pièce (famille L), sa pièce n'est pas inscrite au catalogue, sa
 * pièce est un petit objet que le profil ne permet pas (`objetsPermis`), ses paramètres sont refusés par la définition de
 * la pièce, elle chevauche une scène existante ou une autre pose (jamais deux choses à l'écran), elle dure moins de
 * `SCENE_MIN_MS`, ou elle ne couvre aucun mot dit. Les scènes existantes sont recopiées TELLES QUELLES (bornes et durée
 * inchangées). Aucune pose posée : le MÊME plan est rendu (éteint = identique). Ne lève jamais.
 */
export function poserRythmeAuPlan(plan: PlanValide, poses: readonly PoseEffet[], options: OptionsPoseRythme = {}): PlanValide {
  try {
    if (!plan || !Array.isArray(plan.scenes) || !Array.isArray(poses) || poses.length === 0) return plan;
    const dureeMs = Number.isFinite(plan.dureeMs) ? Math.round(plan.dureeMs) : 0;
    const mots: readonly MotMinute[] = Array.isArray(plan.mots) ? plan.mots : [];
    const horaires = mots.map((m, i) => ({
      i,
      texte: m && typeof m.texte === "string" ? m.texte.trim() : "",
      ms: m && Number.isFinite(m.debutMs) ? Math.round(m.debutMs) : Number.NaN,
    }));
    const objetsPermis: readonly string[] = Array.isArray(options?.objetsPermis) ? options.objetsPermis : [];
    const permis = new Set(objetsPermis.filter((id) => typeof id === "string"));
    const occupees = plan.scenes.map((s) => ({ debutMs: s.debutMs, finMs: s.finMs }));
    const neuves: ScenePlan[] = [];
    for (const pose of [...poses].sort((a, b) => a.debutMs - b.debutMs)) {
      if (!pose || !Number.isFinite(pose.debutMs) || !Number.isFinite(pose.finMs)) continue;
      const descripteur = effetParId(pose.effetId);
      const piece = Object.hasOwn(PIECE_PAR_EFFET, pose.effetId) ? PIECE_PAR_EFFET[pose.effetId] : undefined;
      if (!descripteur || !piece || !Object.hasOwn(CATALOGUE_BRIQUES, piece)) continue;
      const definition = CATALOGUE_BRIQUES[piece];
      // Petit objet : la pièce doit être INSCRITE (elle l'est, elle vient du catalogue) ET permise par le profil figé.
      if (estGardee(definition) && !permis.has(piece)) continue;
      // Le schéma de la pièce : celui de sa définition au catalogue (union de pièces : signature rendue lisible).
      const schema = definition.schema as { safeParse: (v: unknown) => { success: boolean } };
      const debutMs = Math.max(0, Math.round(pose.debutMs));
      const finMs = Math.min(Math.round(pose.finMs), dureeMs);
      if (finMs - debutMs < SCENE_MIN_MS) continue;
      if (occupees.some((o) => debutMs < o.finMs && o.debutMs < finMs)) continue;
      const couverts = horaires.filter((h) => Number.isFinite(h.ms) && h.ms >= debutMs && h.ms < finMs && h.texte !== "");
      if (!couverts.length) continue;
      const texte = couverts.map((h) => h.texte).join(" ").slice(0, TEXTE_POSE_MAX).trim();
      if (!texte) continue;
      const parametres = parametresDeLaPose(piece, texte, descripteur.portee);
      if (parametres === null || !schema.safeParse(parametres).success) continue;
      occupees.push({ debutMs, finMs });
      neuves.push({
        id: `ry-${pose.effetId}-${neuves.length + 1}`,
        version: 1,
        mots: { premier: couverts[0]!.i, dernier: couverts[couverts.length - 1]!.i },
        debutMs,
        finMs,
        niveau: 1,
        texte,
        position: POSITION_PAR_PORTEE[descripteur.portee],
        transition: { ...TRANSITION_POSE },
        piece,
        parametres,
      } as ScenePlan);
    }
    if (!neuves.length) return plan;
    return avecEmpreintes({ ...plan, scenes: [...plan.scenes, ...neuves].sort((a, b) => a.debutMs - b.debutMs) });
  } catch {
    return plan;
  }
}

/**
 * Rythme du cas concret quand l'interrupteur `rythmeVideo.cas-concret` est allumé : le niveau vient du cran du dosage
 * (`niveauRythmeCasConcret`) et les poses du distributeur, limitées aux familles T, P et L permises au générateur.
 * `niveau: null` et aucune pose quand l'interrupteur est éteint (le défaut) ou quand la lecture échoue : le plan de
 * scènes est alors rendu tel quel, comme avant la fiche. Fonction totale : la lecture injectée peut lever, elle rend
 * `null`.
 */
export async function rythmeCasConcret(
  e: EntreeRythmeCasConcret,
  deps: DepsRythmeCasConcret = { lire: lireReglageRythme },
): Promise<ResultatRythmeCasConcret> {
  let reglage: { niveau?: string } | null | undefined;
  try {
    reglage = await deps.lire(GENERATEUR_RYTHME_CAS_CONCRET);
  } catch {
    reglage = null;
  }
  if (!reglage) return { niveau: null, poses: [] }; // éteint (le défaut) ou lecture en échec : jamais allumé sur une panne
  const niveau = niveauRythmeCasConcret(e?.cran);
  return { niveau, poses: posesDuRythme(e?.plan, niveau) };
}
