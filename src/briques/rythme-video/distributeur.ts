/**
 * DISTRIBUTEUR DES EFFETS — fiche 05 du plan des effets V4 (Studio Axion IA).
 *
 * « Quel effet à quel instant » : le distributeur reçoit les appuis du chef d'orchestre du rythme (instants « coupe »
 * ou « accent »), le catalogue des effets disponibles et les mots de la transcription, puis pose des effets dessus.
 *
 * Module PUR : aucun réseau, aucune horloge, aucun `Math.random`, aucune exception (toute entrée illisible rend un
 * plan vide). Le seul hasard vient de la graine (`aleaGraine`) : elle choisit l'effet posé et sa durée dans les bornes
 * du descripteur. Deux appels identiques rendent donc exactement le même plan, dans le même ordre.
 *
 * Règles de la fiche 05 :
 *  - un appui « coupe » ne reçoit qu'un effet de portée « coupe » (il vit à la coupe) ; un appui « accent » ne reçoit
 *    qu'un effet d'une autre portée — ce sont les effets « hors coupe », les seuls que la densité compte ;
 *  - densité des effets hors coupe : au plus un toutes les 6 s en dynamique (cible 1 / 6-8 s), 10 s en standard
 *    (1 / 10-12 s), 20 s en sobre (1 / 20 s) ; « aucun » ne pose rien ;
 *  - plein-cadre : au plus un toutes les 20 s (dynamique), 30 s (standard), 60 s (sobre) ;
 *  - effets lourds (plein-cadre ou enveloppe-video) : 1 au plus jusqu'à 15 s, 2 jusqu'à 60 s, 3 au-delà ;
 *  - un même effet ne revient jamais à moins de 20 s ;
 *  - jamais deux « calque » ni deux « plein-cadre » en même temps ;
 *  - un effet qui exige un mot fort ne se pose que sur un mot fort (`estMotFort`) ;
 *  - `debutMs` est toujours le début d'un mot (à `FENETRE_MOT_MS` près) et la pose ne couvre jamais plus de `motsMax`
 *    mots ;
 *  - un effet « a-venir », hors `permis`, ou validé sur un autre ratio n'est JAMAIS posé ; `permis` vide : aucun effet.
 *
 * Ce que la distribution ne sait pas : le visage et la facecam (`exigeVisage`, `exigeVideoFacecam` du contrat) sont
 * vérifiés en amont, par les fiches qui choisissent les effets ; elle ne lit que ce que la pose exige ici.
 */
import { aleaGraine } from "@/briques/motion/petits-objets/graine";
import type { NiveauEffectif } from "@/briques/rythme-video/correspondances";
import type {
  DescripteurEffet,
  InstantRythme,
  PoseEffet,
  PorteeEffet,
  RatioEffet,
} from "@/briques/rythme-video/effets/contrat";
import type { EvenementRythme, SortieRythme, TypeEvenement } from "@/briques/rythme-video/planifier";
import { estMotFort } from "@/briques/sous-titres/mots-importants";

/** Index de mot inconnu : la sortie du planificateur de référence ne porte pas les mots. */
export const MOT_INDEX_INCONNU = -1;

/** Écart maximal entre un appui et le début du mot sur lequel il se pose (même fenêtre que le calage du planificateur). */
export const FENETRE_MOT_MS = 250;

/** Un même effet ne revient jamais à moins de 20 s. */
export const ESPACEMENT_MEME_EFFET_MS = 20000;

/** Ratios pris en charge : le descripteur doit avoir été validé sur celui de la vidéo. */
export const RATIOS: readonly RatioEffet[] = ["9:16", "4:5", "1:1", "16:9"];

/** Zone d'écran visée par la pose, selon la portée (nom libre du document de pose). */
export const ZONE_PAR_PORTEE: Readonly<Record<PorteeEffet, string>> = {
  coupe: "cadre",
  camera: "cadre",
  calque: "bas",
  "plein-cadre": "plein",
  "enveloppe-video": "plein",
};

/** Effets lourds : ils recouvrent tout l'écran ou habillent la vidéo entière. */
export const PORTEES_LOURDES: readonly PorteeEffet[] = ["plein-cadre", "enveloppe-video"];

/** Portées dont deux poses ne peuvent jamais se chevaucher. */
export const PORTEES_EXCLUSIVES: readonly PorteeEffet[] = ["calque", "plein-cadre"];

/** Densité d'un niveau de rythme. */
export interface DensiteNiveau {
  /** Écart minimal entre deux effets hors coupe : 6 s (1 / 6-8 s), 10 s (1 / 10-12 s), 20 s (1 / 20 s). */
  espacementMs: number;
  /** Écart minimal entre deux « plein-cadre » : 20 s, 30 s, 60 s. */
  espacementPleinCadreMs: number;
}

/** Densités par niveau ; « aucun » n'a pas de densité : il ne pose rien. */
export const DENSITES: Readonly<Record<NiveauEffectif, DensiteNiveau | null>> = {
  aucun: null,
  sobre: { espacementMs: 20000, espacementPleinCadreMs: 60000 },
  standard: { espacementMs: 10000, espacementPleinCadreMs: 30000 },
  dynamique: { espacementMs: 6000, espacementPleinCadreMs: 20000 },
};

/** Les quatre niveaux du rythme vidéo (dont « aucun »). */
const NIVEAUX: readonly NiveauEffectif[] = ["aucun", "sobre", "standard", "dynamique"];

/** Types d'événement du planificateur qui CHANGENT l'image : ce sont les coupes du contrat (« changement visuel »). */
const TYPES_COUPE: readonly TypeEvenement[] = ["plan-large", "plan-serre", "carte-plein-ecran"];

/**
 * Nombre maximal d'effets lourds d'une vidéo : 1 jusqu'à 15 s, 2 jusqu'à 60 s, 3 au-delà (la fiche ne donne pas de
 * cran suivant : 3 est le plafond retenu).
 */
export function budgetLourd(dureeMs: number): number {
  if (!(dureeMs > 15000)) return 1;
  if (dureeMs <= 60000) return 2;
  return 3;
}

/** Mot de la transcription, réduit à ce dont la pose a besoin. */
export interface MotAppui {
  mot: string;
  debutMs: number;
}

/** Entrée du distributeur. */
export interface EntreeDistribution {
  /** Appuis du chef d'orchestre (`depuisPlanificateur`). */
  instants: readonly InstantRythme[];
  /** Mots de la transcription, dans l'ordre : `InstantRythme.motIndex` et `PoseEffet.motIndex` les indexent. */
  mots: readonly MotAppui[];
  dureeMs: number;
  niveau: NiveauEffectif;
  ratio: RatioEffet;
  /** Identifiants des effets autorisés ; vide : aucun effet posé. */
  permis: readonly string[];
  catalogue: readonly DescripteurEffet[];
  graine: number;
}

const fini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);

/** Liste d'entrées d'un champ d'entrée : tout ce qui n'est pas un tableau rend une liste vide (fonction totale). */
function tableau<T>(valeur: unknown): readonly T[] {
  return Array.isArray(valeur) ? (valeur as readonly T[]) : [];
}

const entier = (valeur: unknown, defaut: number): number => (fini(valeur) ? Math.trunc(valeur) : defaut);
const estPortee = (valeur: unknown): valeur is PorteeEffet =>
  typeof valeur === "string" && Object.hasOwn(ZONE_PAR_PORTEE, valeur);

const niveauConnu = (valeur: unknown): NiveauEffectif =>
  typeof valeur === "string" && NIVEAUX.includes(valeur as NiveauEffectif) ? (valeur as NiveauEffectif) : "standard";

const estRatio = (valeur: unknown): valeur is RatioEffet =>
  typeof valeur === "string" && RATIOS.includes(valeur as RatioEffet);

/**
 * Appuis du rythme tirés de la sortie du planificateur de RYTHME-REFERENCE-v1 (`SortieRythme`).
 *
 * Chaque événement devient un appui : « coupe » quand son type change l'image (`plan-large`, `plan-serre`,
 * `carte-plein-ecran`), « accent » sinon (`zoom-impact`, `pastille`, `effet-texte` sont des appuis sans coupe). Deux
 * événements au même instant ne font qu'un appui, et la coupe l'emporte alors sur l'accent. Le planificateur ne
 * connaît pas les mots : `motIndex` vaut `MOT_INDEX_INCONNU`, le distributeur recale l'appui sur le mot le plus proche.
 *
 * Les débuts de plan (`plans`) ne sont pas repris : ce sont les événements de type plan qui SONT les changements de
 * plan, et `plans` ne sert qu'à la mesure du rythme. Fonction totale : ne lève jamais, une entrée illisible rend [].
 */
export function depuisPlanificateur(sortieReference: SortieRythme): InstantRythme[] {
  const sortie = (sortieReference ?? {}) as Partial<SortieRythme>;
  const evenements = tableau<EvenementRythme>(sortie.evenements);
  const parTemps = new Map<number, InstantRythme>();
  for (const evenement of evenements) {
    if (!evenement || !fini(evenement.tMs)) continue;
    const tMs = Math.max(0, Math.round(evenement.tMs));
    const force: InstantRythme["force"] = TYPES_COUPE.includes(evenement.type) ? "coupe" : "accent";
    const deja = parTemps.get(tMs);
    if (!deja || (force === "coupe" && deja.force === "accent")) parTemps.set(tMs, { tMs, motIndex: MOT_INDEX_INCONNU, force });
  }
  return [...parTemps.values()].sort((a, b) => a.tMs - b.tMs);
}

/** Un descripteur utilisable : identifiant, portée, ratios, durée et `motsMax` lisibles (l'état est jugé à la pose). */
function estDescripteurUtilisable(valeur: unknown): valeur is DescripteurEffet {
  const d = valeur as Partial<DescripteurEffet> | null | undefined;
  if (!d || typeof d !== "object") return false;
  if (typeof d.id !== "string" || d.id === "") return false;
  if (!estPortee(d.portee)) return false;
  if (!Array.isArray(d.ratios)) return false;
  const duree = d.dureeMs as { min?: unknown; max?: unknown } | undefined;
  if (!duree || typeof duree !== "object" || !fini(duree.min) || !fini(duree.max)) return false;
  // Un descripteur qui ne peut couvrir aucun mot ne peut pas se poser sur un début de mot.
  if (!fini(d.motsMax) || d.motsMax < 1) return false;
  return true;
}

/**
 * Mots normalisés : la liste garde sa LONGUEUR et son ORDRE (les index restent ceux de l'appelant) ; une entrée
 * illisible devient un mot vide sans horaire, que ni l'ancrage ni les bornes ne retiennent.
 */
function normaliserMots(mots: readonly MotAppui[] | undefined): MotAppui[] {
  const liste = tableau<MotAppui>(mots);
  return liste.map((mot) => ({
    mot: mot && typeof mot.mot === "string" ? mot.mot : "",
    debutMs: mot && fini(mot.debutMs) && mot.debutMs >= 0 ? Math.round(mot.debutMs) : Number.NaN,
  }));
}

const motLisible = (mot: MotAppui | undefined): boolean => !!mot && mot.mot !== "" && fini(mot.debutMs);

/** Index du mot d'appui : le mot déclaré s'il est à portée, sinon le mot le plus proche dans la fenêtre, sinon -1. */
function ancrer(tMs: number, motIndex: unknown, mots: readonly MotAppui[]): number {
  const declare = entier(motIndex, MOT_INDEX_INCONNU);
  const motDeclare = declare >= 0 && declare < mots.length ? mots[declare] : undefined;
  if (motLisible(motDeclare) && Math.abs((motDeclare as MotAppui).debutMs - tMs) <= FENETRE_MOT_MS) return declare;
  let meilleur = MOT_INDEX_INCONNU;
  let ecart = Number.POSITIVE_INFINITY;
  for (let i = 0; i < mots.length; i++) {
    if (!motLisible(mots[i])) continue;
    const distance = Math.abs((mots[i] as MotAppui).debutMs - tMs);
    if (distance < ecart) {
      ecart = distance;
      meilleur = i;
    }
  }
  return ecart <= FENETRE_MOT_MS ? meilleur : MOT_INDEX_INCONNU;
}

/** Un appui calé sur un mot : c'est là qu'un effet peut se poser. */
interface Slot {
  debutMs: number;
  motIndex: number;
  mot: string;
  force: InstantRythme["force"];
}

/** Appuis calés sur les mots, dédoublonnés par début de mot (la coupe l'emporte) et triés par `debutMs`. */
function construireSlots(instants: readonly InstantRythme[] | undefined, mots: readonly MotAppui[], dureeMs: number): Slot[] {
  const parDebut = new Map<number, Slot>();
  for (const instant of tableau<InstantRythme>(instants)) {
    if (!instant || !fini(instant.tMs)) continue;
    const tMs = Math.max(0, Math.round(instant.tMs));
    if (tMs > dureeMs) continue;
    const motIndex = ancrer(tMs, instant.motIndex, mots);
    if (motIndex === MOT_INDEX_INCONNU) continue;
    const mot = mots[motIndex] as MotAppui;
    const force: InstantRythme["force"] = instant.force === "coupe" ? "coupe" : "accent";
    const deja = parDebut.get(mot.debutMs);
    if (!deja || (force === "coupe" && deja.force === "accent")) {
      parDebut.set(mot.debutMs, { debutMs: mot.debutMs, motIndex, mot: mot.mot, force });
    }
  }
  return [...parDebut.values()].sort((a, b) => a.debutMs - b.debutMs);
}

/**
 * Bornes de durée d'une pose : le minimum admissible du descripteur, et le maximum que le descripteur, `motsMax` et la
 * fin de la vidéo autorisent. `null` : l'effet ne tient pas sur ce mot.
 */
function bornesDuree(
  descripteur: DescripteurEffet,
  slot: Slot,
  mots: readonly MotAppui[],
  dureeMs: number,
): { min: number; max: number } | null {
  const min = Math.max(1, Math.round(descripteur.dureeMs.min));
  const limiteMots = slot.motIndex + descripteur.motsMax;
  const motSuivant = limiteMots < mots.length ? mots[limiteMots] : undefined;
  const finMots = motLisible(motSuivant) ? (motSuivant as MotAppui).debutMs : dureeMs;
  const max = Math.min(Math.round(descripteur.dureeMs.max), finMots - slot.debutMs, dureeMs - slot.debutMs);
  return max >= min ? { min, max } : null;
}

/** Deux poses d'une même portée exclusive se chevauchent-elles ? */
function chevauche(
  poses: readonly PoseEffet[],
  portees: readonly PorteeEffet[],
  portee: PorteeEffet,
  debutMs: number,
  finMs: number,
): boolean {
  return poses.some((pose, i) => portees[i] === portee && debutMs < pose.finMs && pose.debutMs < finMs);
}

/**
 * Distribue les effets sur les appuis du rythme et rend les poses triées par `debutMs`.
 *
 * Déterministe : à entrée égale, résultat égal ; la graine (seule source de hasard) choisit l'effet posé et sa durée
 * dans les bornes de son descripteur. Totale : ne lève jamais, une entrée illisible (durée nulle, `permis` vide, aucun
 * mot, aucun appui à portée d'un mot) rend [].
 */
export function distribuerEffets(entree: EntreeDistribution): PoseEffet[] {
  const brut = (entree ?? {}) as Partial<EntreeDistribution>;
  const dureeMs = fini(brut.dureeMs) && brut.dureeMs > 0 ? Math.round(brut.dureeMs) : 0;
  if (dureeMs === 0) return [];
  const densite = DENSITES[niveauConnu(brut.niveau)];
  if (!densite) return [];
  const permis = new Set(tableau<string>(brut.permis).filter((id) => typeof id === "string"));
  if (permis.size === 0) return [];
  if (!estRatio(brut.ratio)) return [];
  const ratio = brut.ratio;
  const catalogue = tableau<DescripteurEffet>(brut.catalogue).filter(estDescripteurUtilisable);
  const mots = normaliserMots(brut.mots);
  const slots = construireSlots(brut.instants, mots, dureeMs);
  if (catalogue.length === 0 || slots.length === 0) return [];

  const graine = entier(brut.graine, 0);
  const maxLourds = budgetLourd(dureeMs);
  const poses: PoseEffet[] = [];
  const portees: PorteeEffet[] = [];
  const dernierDebut = new Map<string, number>();
  let dernierHorsCoupe = Number.NEGATIVE_INFINITY;
  let dernierPleinCadre = Number.NEGATIVE_INFINITY;
  let lourds = 0;
  let tirages = 0;

  for (const slot of slots) {
    const coupe = slot.force === "coupe";
    if (!coupe && slot.debutMs - dernierHorsCoupe < densite.espacementMs) continue;

    const candidats: { descripteur: DescripteurEffet; min: number; max: number }[] = [];
    for (const descripteur of catalogue) {
      if ((descripteur.portee === "coupe") !== coupe) continue;
      if (descripteur.etat !== "pret" || !permis.has(descripteur.id)) continue;
      if (!descripteur.ratios.includes(ratio)) continue;
      if (descripteur.exigeMotFort && !estMotFort(slot.mot)) continue;
      const dernier = dernierDebut.get(descripteur.id);
      if (dernier !== undefined && slot.debutMs - dernier < ESPACEMENT_MEME_EFFET_MS) continue;
      if (PORTEES_LOURDES.includes(descripteur.portee) && lourds >= maxLourds) continue;
      if (descripteur.portee === "plein-cadre" && slot.debutMs - dernierPleinCadre < densite.espacementPleinCadreMs) continue;
      const bornes = bornesDuree(descripteur, slot, mots, dureeMs);
      if (!bornes) continue;
      // Chevauchement jugé sur la durée MAXIMALE : une pose plus courte ne peut pas en créer un nouveau.
      if (PORTEES_EXCLUSIVES.includes(descripteur.portee)) {
        if (chevauche(poses, portees, descripteur.portee, slot.debutMs, slot.debutMs + bornes.max)) continue;
      }
      candidats.push({ descripteur, min: bornes.min, max: bornes.max });
    }
    if (candidats.length === 0) continue;

    candidats.sort((a, b) => (a.descripteur.id < b.descripteur.id ? -1 : a.descripteur.id > b.descripteur.id ? 1 : 0));
    const tirageEffet = aleaGraine(graine, tirages * 2);
    const tirageDuree = aleaGraine(graine, tirages * 2 + 1);
    tirages += 1;
    const choisi = candidats[Math.min(candidats.length - 1, Math.floor(tirageEffet * candidats.length))] as {
      descripteur: DescripteurEffet;
      min: number;
      max: number;
    };
    const etendue = choisi.max - choisi.min;
    const duree = choisi.min + Math.min(etendue, Math.floor(tirageDuree * (etendue + 1)));

    poses.push({
      effetId: choisi.descripteur.id,
      debutMs: slot.debutMs,
      finMs: slot.debutMs + duree,
      motIndex: slot.motIndex,
      zone: ZONE_PAR_PORTEE[choisi.descripteur.portee],
    });
    portees.push(choisi.descripteur.portee);
    dernierDebut.set(choisi.descripteur.id, slot.debutMs);
    if (!coupe) dernierHorsCoupe = slot.debutMs;
    if (choisi.descripteur.portee === "plein-cadre") dernierPleinCadre = slot.debutMs;
    if (PORTEES_LOURDES.includes(choisi.descripteur.portee)) lourds += 1;
  }

  return poses.sort(
    (a, b) => a.debutMs - b.debutMs || (a.effetId < b.effetId ? -1 : a.effetId > b.effetId ? 1 : 0),
  );
}
