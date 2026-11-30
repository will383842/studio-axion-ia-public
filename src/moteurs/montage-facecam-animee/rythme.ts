/**
 * RYTHME DU FACE CAMÉRA ANIMÉ — fiche 32 du plan des effets V4 (« brancher-facecam-animee-v1 »).
 *
 * Même schéma que le face caméra (fiche 29, `moteurs/montage-facecam/rythme.ts`) et la démo (fiche 31,
 * `moteurs/montage-demo-facecam/rythme.ts`) : le réglage est lu par `lireReglageRythme` (le SEUL lecteur des clés
 * `rythmeVideo.*` en base), INJECTÉ (`deps.lire`) pour que la décision se teste sans dépôt. ÉTEINT (le défaut : `null`),
 * la chaîne v4 garde EXACTEMENT ce qu'elle faisait avant la fiche : aucune pose, plan de scènes inchangé. ALLUMÉ, les
 * poses viennent du distributeur, limitées à `effetsPermis("facecam-animee", niveau)`.
 *
 * NIVEAU : « dynamique », toujours — c'est le SEUL cran que `CRANS_PERMIS` ouvre à ce générateur (`DOSAGE_DEFAUT_CODE`
 * le donne aussi par défaut). La fiche n'a donc pas de dosage à lire : `niveauParDefaut("facecam-animee")` le dit.
 *
 * DEUX RÈGLES DE SÉLECTION, portées par le catalogue retenu — jamais par une correction après coup :
 *  - SEULS les effets de FAMILLE T (texte) de PORTÉE « calque » : la v4 dessine elle-même ses images, ses pleins-cadres
 *    et sa lumière (`effets/par-generateur.ts`), et les zooms de la prise restent ceux du zoom gratuit de la prise
 *    (module voisin, C8-Z09) — la fiche n'en repose aucun (`zoom-impact` et `mouvement-continu` sont de famille C,
 *    portée « camera » : écartés ici) ;
 *  - JAMAIS SOUS UNE PLAQUETTE v4 : `intervallesV4(plan)` donne les intervalles des plaquettes du plan du réalisateur,
 *    et `retirerPiecesSousV4` — le filtre du plan de scènes (`briques/plan-scenes-generateurs/filtre-v4.ts`), avec sa
 *    marge `MARGE_V4_MS` de 200 ms — retire toute pose qui les chevauche. C'est la MÊME fonction et la MÊME marge que
 *    pour les pièces du plan de scènes : une pose porte les mêmes bornes qu'une pièce (`debutMs` / `finMs`).
 *
 * OÙ VONT LES POSES : la v4 ne rend que son plan (`studio-rendu/compositions/interface-claire/VideoAnimeeV4.tsx` lit
 * `elementsV4`, `planScenes`, les sous-titres et la barre). Une pose de famille T ne peut donc se voir QUE par le
 * calque du plan de scènes : `poserRythmeAuPlan` pose une pièce « legende » (la seule pièce de famille « texte » du
 * catalogue du plan de scènes) sur les mots DITS de la pose, dans les trous du plan — jamais par-dessus une scène, et
 * jamais sous une plaquette (le filtre de la chaîne repasse derrière). Aucun effet n'entre DANS une plaquette v4.
 * ÉTAT DOCUMENTÉ : les six effets de famille T en calques du catalogue sont `a-venir`, donc le distributeur n'en pose
 * aucun aujourd'hui — c'est la conséquence de la règle, pas un oubli (même constat que la fiche 31).
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard du distributeur vient d'une graine FIXE :
 * deux appels identiques rendent le même résultat. Le seul accès extérieur est la LECTURE du réglage, injectée.
 */
import type { PlanFacecamAnimee } from "@/domaine/facecam-animee/plan";
import { avecEmpreintes } from "@/briques/plan-scenes/empreinte";
import type { PlanValide, ScenePlan } from "@/briques/plan-scenes/schema";
import { SCENE_MIN_MS } from "@/briques/plan-scenes/zones";
import { MARGE_V4_MS, intervallesV4, retirerPiecesSousV4 } from "@/briques/plan-scenes-generateurs/filtre-v4";
import type { NiveauRythme } from "@/briques/rythme-video/constantes";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import type { MotTranscrit } from "@/moteurs/montage-facecam-animee/realisateur";
import { lireReglageRythme } from "@/services/rythme-video";

/** Le générateur de cette fiche : le face caméra animé (ligne « facecam-animee » de la matrice B.3). */
export const GENERATEUR_RYTHME_V4 = "facecam-animee";

/** Le niveau du rythme de la v4 : la fiche l'impose, `niveauParDefaut` le confirme (seul cran permis). */
export const NIVEAU_RYTHME_V4: NiveauRythme = "dynamique";

/** Graine FIXE : le distributeur est le seul à s'en servir (choix de l'effet et de sa durée). */
export const GRAINE_RYTHME_V4 = 2032;

/** Style de la pièce posée par une pose (provisoire, comme les valeurs de la planche C8-Z10). */
const STYLE_POSE_V4 = "bandeau" as const;

/** Transition de la pièce posée par une pose (bornes de `zones.ts` : 200 à 800 ms). */
const TRANSITION_POSE_V4 = { entree: "fondu", sortie: "fondu", dureeMs: 400 } as const;

/** Position de la pièce posée : la bande haute, hors de la zone du visage (`zones.ts`), comme le mot-clé. */
const POSITION_POSE_V4 = "haut" as const;

/** Longueur maximale du texte d'une pièce (borne de `schemaLegende`). */
const TEXTE_POSE_MAX = 80;

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DepsRythmeFacecamAnimee {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Ce que la chaîne v4 reçoit : les poses du distributeur, toutes hors des plaquettes v4. */
export interface ResultatRythmeFacecamAnimee {
  poses: PoseEffet[];
}

/** Ce que le rythme consulte : les mots du montage, sa durée, le ratio de sortie et le plan du réalisateur. */
export interface EntreeRythmeFacecamAnimee {
  /** Mots du montage (temps du montage, après coupes), dans l'ordre. */
  mots: readonly MotTranscrit[];
  /** Durée du montage (s). */
  dureeSec: number;
  /** Ratio de sortie (`9:16` ou `16:9`) : `ratioDuPlan` le lit sur le plan. */
  ratio: RatioEffet;
  /** Plan du réalisateur : seules ses plaquettes (`elementsV4`) sont lues, pour ne jamais poser dessous. */
  plan: PlanFacecamAnimee;
}

/** Ratio du catalogue d'effets d'après les dimensions du plan (1080 × 1920 → 9:16 ; 1920 × 1080 → 16:9). */
export function ratioDuPlan(plan: Pick<PlanFacecamAnimee, "largeur" | "hauteur">): RatioEffet {
  return (plan?.largeur ?? 0) >= (plan?.hauteur ?? 0) ? "16:9" : "9:16";
}

/**
 * Les ids que le rythme de la v4 peut poser : famille T (texte), portée « calque », et permis au générateur
 * (`effetsPermis`). Ni famille C (les zooms), ni P, V, L, F : la v4 les dessine elle-même.
 */
export function effetsDuRythmeV4(): string[] {
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_V4, NIVEAU_RYTHME_V4));
  return CATALOGUE_EFFETS_RYTHME.filter((d) => d.famille === "T" && d.portee === "calque" && permis.has(d.id)).map((d) => d.id);
}

/**
 * Les poses qui ne tombent sous AUCUNE plaquette v4, dans leur ordre.
 *
 * Une pose porte les mêmes bornes qu'une pièce du plan de scènes (`debutMs` / `finMs`) : `retirerPiecesSousV4` les
 * filtre donc telles quelles, avec la marge de la v4 (`MARGE_V4_MS`, 200 ms de part et d'autre d'une plaquette).
 * Sans plaquette (ou sans pose) : la liste reçue, telle quelle. Ne lève jamais.
 */
export function horsPlaquettesV4(plan: PlanFacecamAnimee, poses: readonly PoseEffet[], margeMs = MARGE_V4_MS): PoseEffet[] {
  const liste = Array.isArray(poses) ? [...poses] : [];
  try {
    const elements = intervallesV4(plan);
    if (!elements.length || !liste.length) return liste;
    const gardees = retirerPiecesSousV4({ ...plan, scenes: liste } as unknown as PlanValide, elements, margeMs).scenes;
    return gardees as unknown as PoseEffet[];
  } catch {
    return liste;
  }
}

/** Mots de la transcription à la forme du distributeur (`MotAppui`), en millisecondes du montage. */
function motsAppuis(mots: readonly MotTranscrit[]): MotAppui[] {
  const liste: readonly MotTranscrit[] = Array.isArray(mots) ? mots : [];
  return liste
    .filter((m): m is MotTranscrit => !!m && typeof m.w === "string" && Number.isFinite(m.a))
    .map((m) => ({ mot: m.w, debutMs: Math.max(0, Math.round(m.a * 1000)) }));
}

/**
 * Poses du distributeur pour les mots et la durée du montage : les appuis du chef d'orchestre (`planifierRythme`, calés
 * sur les mots) deviennent des poses par `distribuerEffets`, parmi les seuls effets du rythme de la v4
 * (`effetsDuRythmeV4`). Une durée illisible ne pose rien ; le distributeur écarte lui-même les descripteurs `a-venir`.
 */
function posesDuRythme(mots: readonly MotTranscrit[], dureeSec: number, ratio: RatioEffet): PoseEffet[] {
  const permis = effetsDuRythmeV4();
  if (!permis.length || !(dureeSec > 0)) return [];
  const appuis = motsAppuis(mots);
  if (!appuis.length) return [];
  const dureeMs = Math.round(dureeSec * 1000);
  const plan = planifierRythme({
    dureeMs,
    format: ratio === "16:9" ? "horizontal" : "vertical",
    generateur: GENERATEUR_RYTHME_V4,
    niveau: NIVEAU_RYTHME_V4,
    motsMs: appuis.map((m) => m.debutMs),
  });
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots: appuis,
    dureeMs,
    niveau: NIVEAU_RYTHME_V4,
    ratio,
    permis,
    catalogue: CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME_V4,
  });
}

/**
 * Rythme du face caméra animé : réglage éteint, la sortie est celle d'avant la fiche (aucune pose) ; allumé, elle suit
 * le niveau « dynamique » (le seul cran permis), sans jamais rien poser sous une plaquette v4.
 * Ne lève jamais d'elle-même : la lecture peut échouer, elle rend alors `null` (éteint) par le service.
 */
export async function rythmeFacecamAnimee(
  e: EntreeRythmeFacecamAnimee,
  deps: DepsRythmeFacecamAnimee = { lire: lireReglageRythme },
): Promise<ResultatRythmeFacecamAnimee> {
  const reglage = await deps.lire(GENERATEUR_RYTHME_V4).catch(() => null);
  if (reglage === null) return { poses: [] };
  const duree = Number.isFinite(e?.dureeSec) ? Math.max(0, e.dureeSec) : 0;
  const poses = posesDuRythme(e?.mots ?? [], duree, e?.ratio === "16:9" ? "16:9" : "9:16");
  return { poses: horsPlaquettesV4(e?.plan, poses) };
}

/**
 * Pose les poses du rythme dans les TROUS du plan de scènes : une pièce « legende » par pose (la seule pièce de famille
 * « texte » du catalogue), portant les mots DITS sous la pose — rien d'inventé. Une pose qui chevauche une scène
 * existante (ou une autre pose), qui dure moins de `SCENE_MIN_MS`, ou qui ne couvre aucun mot, est abandonnée : jamais
 * deux choses à l'écran. Aucune pose : le MÊME plan est rendu (éteint = identique). Ne lève jamais.
 */
export function poserRythmeAuPlan(plan: PlanValide, poses: readonly PoseEffet[], mots: readonly MotTranscrit[]): PlanValide {
  try {
    if (!plan || !Array.isArray(plan.scenes) || !Array.isArray(poses) || !poses.length || !Array.isArray(mots)) return plan;
    const dureeMs = Number.isFinite(plan.dureeMs) ? Math.round(plan.dureeMs) : 0;
    const horaires = mots.map((m, i) => ({ i, texte: typeof m?.w === "string" ? m.w : "", ms: Number.isFinite(m?.a) ? Math.round(m.a * 1000) : Number.NaN }));
    const occupees = plan.scenes.map((s) => ({ debutMs: s.debutMs, finMs: s.finMs }));
    const neuves: ScenePlan[] = [];
    for (const pose of [...poses].sort((a, b) => a.debutMs - b.debutMs)) {
      if (!pose || !Number.isFinite(pose.debutMs) || !Number.isFinite(pose.finMs)) continue;
      const debutMs = Math.max(0, Math.round(pose.debutMs));
      const finMs = Math.min(Math.round(pose.finMs), dureeMs);
      if (finMs - debutMs < SCENE_MIN_MS) continue;
      if (occupees.some((o) => debutMs < o.finMs && o.debutMs < finMs)) continue;
      const couverts = horaires.filter((h) => Number.isFinite(h.ms) && h.ms >= debutMs && h.ms < finMs && h.texte.trim() !== "");
      const texte = couverts.map((h) => h.texte.trim()).join(" ").slice(0, TEXTE_POSE_MAX);
      if (!couverts.length || !texte) continue;
      occupees.push({ debutMs, finMs });
      neuves.push({
        id: `ry-${pose.effetId}-${neuves.length + 1}`,
        version: 1,
        mots: { premier: couverts[0]!.i, dernier: couverts.at(-1)!.i },
        debutMs,
        finMs,
        niveau: 1,
        texte,
        position: POSITION_POSE_V4,
        transition: { ...TRANSITION_POSE_V4 },
        piece: "legende",
        parametres: { texte, sousTexte: "", style: STYLE_POSE_V4 },
      } as ScenePlan);
    }
    if (!neuves.length) return plan;
    return avecEmpreintes({ ...plan, scenes: [...plan.scenes, ...neuves].sort((a, b) => a.debutMs - b.debutMs) });
  } catch {
    return plan;
  }
}
