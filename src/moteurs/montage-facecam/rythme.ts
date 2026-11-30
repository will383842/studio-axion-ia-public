/**
 * RYTHME DU FACE CAMÉRA — fiche 29 du plan des effets V4 (« brancher-facecam-v1 »).
 *
 * La réalisation de la chaîne face caméra (`chaine.ts`) passait son rythme EN DUR (`rythme: "equilibre"`).
 * `rythmeFacecam` rend les trois pièces que la chaîne lui demande :
 *  - `rythmeRealisation` : le rythme du monteur de plans (`realiser`), traduit du niveau par `versRythmeRealisation` ;
 *  - `zoomsImpact` : les zooms d'impact des mots forts (`briques/realisation/zooms-impact.ts`), AJOUTÉS APRÈS ceux du
 *    monteur — un zoom d'impact qui chevauche un zoom demandé au monteur est ÉCARTÉ (le monteur gagne) ;
 *  - `poses` : les effets du rythme (`distribuerEffets`) sur les appuis du chef d'orchestre (`planifierRythme` puis
 *    `depuisPlanificateur`), dans la limite de `effetsPermis("facecam", niveau)` ∩ permissions du profil figé.
 *
 * INTERRUPTEUR ÉTEINT PAR DÉFAUT : le réglage `rythmeVideo.facecam` (fiche 07) est lu par `lireReglageRythme`, éteint
 * tant que rien n'est écrit en base. Éteint (`null`), cette fiche ne change RIEN : rythme « equilibre », aucun zoom
 * d'impact, aucune pose — exactement ce que la chaîne faisait avant.
 *
 * NIVEAU : il vient du dosage de la vidéo (`c.dosageMotion.cran`) traduit par `niveauDepuisDosage` — c'est la formule
 * de la fiche 29. Un cran absent ou inconnu retombe sur « standard » (donc « equilibre ») ; le cran « aucun » donne le
 * niveau « aucun », que `versRythmeRealisation` traduit en « sobre » (le montage le plus calme, sans aucun effet). Le
 * niveau PROPOSÉ par le réglage (`{ actif: true, niveau }`, fiche 07) n'est pas lu ici : la fiche 29 ne demande que le
 * dosage, et le réglage ne sert qu'à allumer ou éteindre.
 *
 * TEMPS : tout est dans le temps du MONTAGE (mots, durée, zooms, poses), comme les plans de `realiser`.
 *
 * PUR : aucune horloge, aucun réseau, aucun `Math.random` — le seul hasard est la GRAINE, tirée de l'identifiant de la
 * vidéo (même vidéo, même tirage). Le seul accès extérieur est la LECTURE du réglage, injectée (`deps.lire`) : la
 * production passe `lireReglageRythme`, les tests un lecteur qui n'ouvre rien.
 */
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { porteCapacite } from "@/briques/bibliotheque-video/moteur";
import { estIdCapacite, ID } from "@/briques/bibliotheque-video/noms";
import type { IdCapacite } from "@/briques/bibliotheque-video/types";
import { rapportRatio, RATIOS_FACECAM } from "@/briques/formats-facecam/ratios";
import { estMotImportant, type Rythme, type ZoomDemande } from "@/briques/realisation";
import { zoomsImpact } from "@/briques/realisation/zooms-impact";
import { niveauDepuisDosage, versRythmeRealisation, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import type { ReglageRythme } from "@/briques/rythme-video/reglage";
import { lireReglageRythme } from "@/services/rythme-video";
import type { PassageMonteur } from "./monteur/appliquer";

/** Le générateur de cette fiche : la face caméra filmée (ligne « facecam » de la matrice B.3). */
const GENERATEUR = "facecam";

/** Famille des capacités du catalogue de la bibliothèque pour les effets du rythme (fiche 24). */
const FAMILLE_RYTHME = "rythme";

/** Un intervalle du temps du montage, en secondes. */
export interface IntervalleRythme {
  debutSec: number;
  finSec: number;
}

/** Ce que la fiche 29 rend à la chaîne : le rythme du monteur de plans, les zooms d'impact, les poses d'effets. */
export interface RythmeFacecam {
  /** Rythme passé à `realiser` (Équilibré quand l'interrupteur est éteint). */
  rythmeRealisation: Rythme;
  /** Zooms d'impact qui ne chevauchent aucun zoom du monteur, temps du montage. */
  zoomsImpact: ZoomDemande[];
  /** Effets du rythme posés, temps du montage. */
  poses: PoseEffet[];
}

/** Lecture du réglage `rythmeVideo.<générateur>` (injectée : `lireReglageRythme` en production, un faux en test). */
export interface DepsRythmeFacecam {
  lire: (generateur: string) => Promise<ReglageRythme | null>;
}

/** Ce qu'il faut de la commande : le dosage (niveau), les entrées (zooms du monteur, profil) et l'identifiant (graine). */
export type CommandeRythme = Pick<CommandeFabrication, "entrees" | "dosageMotion" | "videoId">;

/** Rythme rendu quand l'interrupteur est éteint : celui que la chaîne passait en dur avant cette fiche. */
const eteint = (): RythmeFacecam => ({ rythmeRealisation: "equilibre", zoomsImpact: [], poses: [] });

/**
 * Capacités `rythme.<id>` du catalogue de la bibliothèque (fiche 24), par identifiant d'effet du rythme.
 * `coupe-franche` et `etape-fond-flou` n'en ont AUCUNE (ce ne sont pas des capacités à allumer) : le profil ne les
 * ferme donc jamais (voir `permisParProfil`).
 */
const CAPACITES_RYTHME: ReadonlyMap<string, IdCapacite> = new Map<string, IdCapacite>(
  Object.values(ID)
    .filter(estIdCapacite)
    .filter((id) => id.startsWith(`${FAMILLE_RYTHME}.`))
    .map((id): [string, IdCapacite] => [id.slice(FAMILLE_RYTHME.length + 1), id]),
);

/** Mots utilisables : mot écrit et horaires lisibles ; tout le reste est écarté, jamais une exception. */
function motsUtilisables(mots: readonly MotHorodate[] | undefined): MotHorodate[] {
  const liste: readonly MotHorodate[] = Array.isArray(mots) ? mots : [];
  return liste.filter((m): m is MotHorodate => !!m && typeof m.mot === "string" && Number.isFinite(m.debutSec) && Number.isFinite(m.finSec));
}

/** Mots forts (mots importants de la réalisation) : ceux qui reçoivent un zoom d'impact. */
function motsForts(mots: readonly MotHorodate[]): IntervalleRythme[] {
  return mots.filter(estMotImportant).map((m) => ({ debutSec: m.debutSec, finSec: m.finSec }));
}

/**
 * Zooms demandés au monteur, lus dans la commande (`c.entrees.facecam.passages`, temps du montage) : même règle que
 * `zoomsDesPassages` de `chaine.ts`, qui les passe à `appliquerZooms` juste avant les zooms d'impact.
 */
function zoomsDuMonteur(c: CommandeRythme): IntervalleRythme[] {
  try {
    return lireEntreesFacecam(c.entrees)
      .passages.filter((p) => (p as PassageMonteur).operation?.type === "zoom" && p.finSec >= p.debutSec)
      .map((p) => ({ debutSec: p.debutSec, finSec: p.finSec }));
  } catch {
    return [];
  }
}

/** Deux plages du montage se chevauchent-elles ? (un simple contact de bornes ne compte pas) */
const seChevauchent = (a: IntervalleRythme, b: IntervalleRythme): boolean => a.debutSec < b.finSec - 1e-9 && b.debutSec < a.finSec - 1e-9;

/**
 * L'effet est-il permis par le profil figé de la vidéo ? Règle des deux portes (`bibliotheque-video/moteur.ts`) : sans
 * entrée bibliothèque dans la commande, l'interrupteur suffit ; avec entrée, le profil figé doit le permettre.
 * Un effet sans capacité au catalogue (les deux `pret` de la fiche 24) n'est jamais fermé par le profil.
 */
function permisParProfil(entrees: unknown, effetId: string): boolean {
  const capacite = CAPACITES_RYTHME.get(effetId);
  if (!capacite) return true;
  const porte = porteCapacite(entrees, capacite);
  return !porte.bibliotheque || porte.permis;
}

/** Ratio du catalogue d'effets (`RatioEffet`) d'après le rapport largeur / hauteur de la sortie (9/16, 16/9…). */
function ratioEffet(ratio: number): RatioEffet {
  for (const r of RATIOS_FACECAM) if (Math.abs(rapportRatio(r) - ratio) < 1e-6) return r;
  return ratio >= 1 ? "16:9" : "9:16";
}

/** Graine stable d'après l'identifiant de la vidéo : même vidéo, même tirage (aucun hasard d'horloge). */
function graineDe(id: unknown): number {
  let h = 0;
  for (const c of typeof id === "string" ? id : "") h = (h * 31 + c.charCodeAt(0)) % 9973;
  return h;
}

/** Mots de la transcription à la forme du distributeur (`MotAppui`), en millisecondes du montage. */
function motsAppuis(mots: readonly MotHorodate[]): MotAppui[] {
  return mots.map((m) => ({ mot: m.mot, debutMs: Math.round(m.debutSec * 1000) }));
}

/**
 * Poses d'effets du niveau : les appuis du chef d'orchestre (`planifierRythme`, calés sur les mots) deviennent des
 * poses par `distribuerEffets`, parmi les effets permis au générateur (`effetsPermis`) ET par le profil figé.
 * Aucun effet permis, aucune durée : aucune pose. Le catalogue est celui du rythme ; ses descripteurs `a-venir` ne
 * sont jamais posés (le distributeur n'accepte que `pret`).
 */
function posesEffets(c: CommandeRythme, mots: readonly MotHorodate[], dureeSec: number, ratio: number, niveau: NiveauEffectif): PoseEffet[] {
  const permis = effetsPermis(GENERATEUR, niveau).filter((id) => permisParProfil(c.entrees, id));
  const dureeMs = Math.max(0, Math.round(dureeSec * 1000));
  if (!permis.length || dureeMs === 0) return [];
  const appuis = motsAppuis(mots);
  const plan = planifierRythme({
    dureeMs,
    format: ratio >= 1 ? "horizontal" : "vertical",
    generateur: GENERATEUR,
    ...(niveau !== "aucun" ? { niveau } : {}),
    motsMs: appuis.map((m) => m.debutMs),
  });
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots: appuis,
    dureeMs,
    niveau,
    ratio: ratioEffet(ratio),
    permis,
    catalogue: CATALOGUE_EFFETS_RYTHME,
    graine: graineDe(c.videoId),
  });
}

/**
 * Rythme de la vidéo face caméra : `rythmeRealisation` (pour `realiser`), `zoomsImpact` (à ajouter APRÈS les zooms du
 * monteur, le monteur gagnant en cas de chevauchement) et `poses` (effets du rythme).
 *
 * `mots` et `dureeSec` sont dans le temps du MONTAGE (après coupes). `ratio` est le rapport largeur / hauteur de la
 * sortie (9/16 pour la vidéo maître). Interrupteur `rythmeVideo.facecam` éteint — le défaut — ou lecture en échec :
 * `{ rythmeRealisation: "equilibre", zoomsImpact: [], poses: [] }`, soit le comportement d'avant cette fiche.
 * Fonction pure et déterministe : deux appels identiques rendent le même résultat ; elle ne lève jamais.
 */
export async function rythmeFacecam(
  c: CommandeRythme,
  mots: readonly MotHorodate[],
  dureeSec: number,
  ratio: number,
  deps: DepsRythmeFacecam = { lire: lireReglageRythme },
): Promise<RythmeFacecam> {
  const reglage = await deps.lire(GENERATEUR).catch(() => null);
  if (!reglage) return eteint(); // interrupteur éteint (défaut) : rien ne change
  const niveau = niveauDepuisDosage(c.dosageMotion?.cran, GENERATEUR);
  const duree = Number.isFinite(dureeSec) ? Math.max(0, dureeSec) : 0;
  const motsLus = motsUtilisables(mots);
  const duMonteur = zoomsDuMonteur(c);
  return {
    rythmeRealisation: versRythmeRealisation(niveau),
    zoomsImpact: zoomsImpact(motsForts(motsLus), niveau, duree).filter((z) => !duMonteur.some((m) => seChevauchent(m, z))),
    poses: posesEffets(c, motsLus, duree, ratio, niveau),
  };
}
