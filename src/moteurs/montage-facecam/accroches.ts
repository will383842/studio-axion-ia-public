/**
 * ACCROCHES de la chaîne face caméra (X-02) : des emplacements où brancher une étape sans réécrire `chaine.ts`. Une
 * étape s'écrit dans son propre fichier, puis se branche ici par une ligne d'import et une ligne dans `ACCROCHES`.
 * Toutes les listes vides, ou des accroches dont le réglage est éteint : la chaîne est inchangée.
 *
 * La chaîne est rappelée à chaque tour de la boucle de fond : une accroche est rappelée tant que la condition de son
 * emplacement est vraie (et peut l'être de nouveau après une relecture ou une retouche). Elle DOIT être sans effet la
 * seconde fois (marque dans l'état, travail déjà soumis…). Elle reçoit l'état du tour et peut le modifier ; tout champ
 * ajouté à `EtatChaine` reste facultatif. Une erreur levée remonte telle quelle, comme celle d'une étape de la chaîne.
 */
import { VERROUS_FACECAM } from "@/domaine/facecam-verrous";
import type { CommandeFabrication } from "@/domaine/types";
import { visageDuPlan } from "@/briques/formats-facecam/cadrage";
import type { RectanglePx } from "@/briques/formats-facecam/zones";
import { ZONES } from "@/briques/plan-scenes/zones";
import { echantillonsEntre, type PisteVisage } from "@/briques/realisation";
import { visageCache } from "@/briques/regardeur/porte-visage";
import type { ContexteChaine, DependancesChaine, EtatChaine } from "./chaine";
import { preparerRecalcul } from "./recalcul-coupes";
import { bilanDeLaChaine } from "./controle-fin";
import { arreterSiDisquePlein } from "./place-disque";
import { noterExportSoigne } from "./qualite-image";
import { controlerVertical } from "./controle-zone";

export type NomAccroche = "apresMiseEnTexte" | "apresCoupes" | "apresSon" | "apresImage" | "apresCadrage" | "apresHabillage" | "avantControle";

export interface ContexteAccroche {
  etat: EtatChaine;
  /** La commande avec ses entrées EFFECTIVES (celles que la chaîne utilise à ce moment). */
  commande: CommandeFabrication;
  deps: DependancesChaine;
  ctx: ContexteChaine;
}

/** `attendre` : la chaîne rend l'état tout de suite, non fini ; les étapes suivantes reprennent au tour suivant. */
export type Accroche = (x: ContexteAccroche) => Promise<"continuer" | "attendre">;

export const ACCROCHES: Record<NomAccroche, readonly Accroche[]> = {
  /** La transcription est terminée ou ratée ; avant les coupes. */
  apresMiseEnTexte: [arreterSiDisquePlein, preparerRecalcul],
  /** Les coupes sont posées ; avant le monteur. */
  apresCoupes: [],
  /** Le son est terminé. */
  apresSon: [],
  /** L'image est prête et les plans posés ; avant le cadrage. */
  apresImage: [],
  /** Le cadrage est terminé ; avant le calage des mots. */
  apresCadrage: [],
  /** L'habillage est réglé (fait, abandonné, ou non branché) ; avant les autres formats. */
  apresHabillage: [controlerVertical],
  /** L'habillage et les autres formats sont réglés ; juste avant la relecture. */
  avantControle: [controlerVisageCache, controleDeFin],
};

/** Un élément posé à un endroit connu de l'image finie (1080 × 1920), dans le temps du montage. */
export interface ElementPose {
  elementId: string;
  debutSec: number;
  finSec: number;
  rectangle: RectanglePx;
}

/**
 * X-01b : les éléments dont on connaît le rectangle. Aujourd'hui, les seules scènes du plan de scènes. Exclus : une
 * scène « plein » ou posée pendant une carte plein écran, un écran partagé ou une mise en page (le visage y est caché
 * ou déplacé exprès). Habillage absent ou abandonné, ou multicaméra (position du visage inconnue) : rien.
 */
export function elementsAvecRectangle(etat: EtatChaine): ElementPose[] {
  const habillage = etat.habillage;
  if (!habillage || habillage.abandonne || etat.multicamera?.piste) return [];
  const { supplements, supplementsMiseEnPage } = habillage.base;
  const caches = [...(supplements?.cartesPleinEcran ?? []), ...(supplements?.ecransPartages ?? []), ...(supplementsMiseEnPage?.misesEnPage ?? [])];
  return (supplements?.planScenes?.scenes ?? []).flatMap((scene) => {
    const debutSec = scene.debutMs / 1000;
    const finSec = scene.finMs / 1000;
    const milieu = (debutSec + finSec) / 2;
    if (scene.position === "plein" || caches.some((c) => milieu >= c.debutSec && milieu <= c.finSec)) return [];
    const z = ZONES[scene.position];
    return [{ elementId: scene.id, debutSec, finSec, rectangle: { x: z.x * 10.8, y: z.y * 19.2, largeur: z.largeur * 10.8, hauteur: z.hauteur * 19.2 } }];
  });
}

/** Les éléments qui recouvrent le visage mesuré. Sans piste lisible, ou sans visage trouvé sur le plan : aucune preuve. */
async function elementsSurLeVisage({ etat, deps }: ContexteAccroche): Promise<{ elementId: string }[]> {
  const elements = elementsAvecRectangle(etat);
  const cle = (etat.travaux.visages?.resultat as { pisteVisageCle?: string } | undefined)?.pisteVisageCle;
  if (!elements.length || !cle) return [];
  const piste = (await deps.lireJsonGz?.(cle).catch(() => null)) as PisteVisage | null | undefined;
  if (!piste?.largeurSource || !piste.hauteurSource) return [];
  const source = { largeur: piste.largeurSource, hauteur: piste.hauteurSource };
  return elements.flatMap(({ elementId, debutSec, finSec, rectangle }) => {
    const milieu = (debutSec + finSec) / 2;
    const plan = etat.plans?.find((p) => milieu >= p.debutSec && milieu <= p.finSec);
    if (!plan || !echantillonsEntre(piste, plan.priseDebutSec, plan.priseFinSec).length) return [];
    const [gauche, haut, largeur, hauteur] = visageDuPlan(plan, source, piste).boite;
    const { cadre } = plan;
    const visage = {
      x: ((gauche * source.largeur - cadre.x) * 1080) / cadre.largeur,
      y: ((haut * source.hauteur - cadre.y) * 1920) / cadre.hauteur,
      largeur: (largeur * source.largeur * 1080) / cadre.largeur,
      hauteur: (hauteur * source.hauteur * 1920) / cadre.hauteur,
    };
    return visageCache(visage, [rectangle]) ? [{ elementId }] : [];
  });
}

/** X-01b : « visage caché », jugé par le code. Jamais un blocage, jamais un appel à Claude ; remplacé à chaque passage. */
async function controlerVisageCache(x: ContexteAccroche): Promise<"continuer"> {
  x.etat.visageCache = await elementsSurLeVisage(x).catch(() => []);
  return "continuer";
}

/**
 * A-13 : contrôle de fin, réglage `facecam.controleCommun` éteint par défaut. Recalculé à chaque passage ; un réglage
 * ou un calcul en erreur ne retient jamais la vidéo (pas de bilan, les coches d'avant).
 */
async function controleDeFin({ etat, commande, deps }: ContexteAccroche): Promise<"continuer"> {
  // Un bilan d'un passage précédent ne fixe jamais les coches : réglage coupé ou illisible, il n'y en a plus.
  delete etat.controleFin;
  try {
    noterExportSoigne(etat, commande);
    if ((await deps.controleCommun?.()) === true) etat.controleFin = bilanDeLaChaine(etat, { sousTitresDemandes: commande.briques["sous-titres"] !== false });
  } catch (e) {
    console.warn("[facecam] contrôle de fin impossible :", e instanceof Error ? e.message : e);
  }
  return "continuer";
}

/** Exécute les accroches d'un emplacement dans l'ordre ; s'arrête à la première qui rend `attendre`. */
export async function passerAccroches(nom: NomAccroche, contexte: ContexteAccroche): Promise<"continuer" | "attendre"> {
  for (const accroche of ACCROCHES[nom]) if ((await accroche(contexte)) === "attendre") return "attendre";
  return "continuer";
}

/** Étapes facultatives permises pour la vidéo : aucune, quels que soient les réglages (X-16, `facecam-verrous.ts`). */
export function etapesOptionnellesPermises(): { decor: boolean; effetsRealistes: boolean; logoRecolore: boolean } {
  return { ...VERROUS_FACECAM };
}
