/**
 * RYTHME DU FACE CAMÉRA — fiche 29 du plan des effets V4 : brancher l'interrupteur `rythmeVideo.facecam`.
 *
 * Le réglage est lu par `lireReglageRythme` (seul lecteur des clés en base), INJECTÉ (`deps.lire`) pour que la décision
 * se teste sans dépôt. ÉTEINT (le défaut : `null`), la réalisation garde exactement ce qu'elle faisait avant la fiche :
 * rythme « equilibre », aucun zoom d'impact, aucune pose. ALLUMÉ, le cran du dosage de l'animation décide de tout :
 *  - `niveauDepuisDosage(c.dosageMotion?.cran, "facecam")` puis `versRythmeRealisation` pour le rythme de `realiser` ;
 *  - `zoomsImpact` (brique pure `realisation/zooms-impact.ts`) sur les mots forts, plafonné à 115 % par la brique ;
 *  - `poses` du distributeur, limitées à `effetsPermis("facecam", niveau)` ∩ profil du catalogue (les effets réellement
 *    disponibles).
 *
 * C-12 · style `plans.auBonMoment` (absent = éteint) : `plans` porte la densité et les mots forts pour `realiser`,
 * que le réglage du rythme soit allumé ou non, et les zooms d'impact ne visent plus que ces mots.
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard du distributeur vient d'une graine FIXE :
 * deux appels identiques rendent le même résultat. Aucun import de service en dehors de la lecture par défaut.
 */
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { ReglesPlans, Rythme, ZoomDemande } from "@/briques/realisation";
import { debutsIdee, motsForts, type MotFort } from "@/briques/realisation/mots-forts";
import { zoomsImpact } from "@/briques/realisation/zooms-impact";
import { niveauDepuisDosage, versRythmeRealisation } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets } from "@/briques/rythme-video/distributeur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { lireReglageRythme } from "@/services/rythme-video";
import { styleDeLaCommande } from "@/domaine/facecam-style";
import { emphaseDuScript } from "./habillage";

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DependancesRythmeFacecam {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Ce que la chaîne reçoit : le rythme de réalisation, les zooms d'impact et les poses du distributeur. */
export interface ResultatRythmeFacecam {
  rythmeRealisation: Rythme;
  zoomsImpact: ZoomDemande[];
  poses: PoseEffet[];
  /** C-12 : absent si le style n'a pas `plans.auBonMoment`. */
  plans?: ReglesPlans;
}

/** Graine fixe : le distributeur est le seul à s'en servir (choix de l'effet et de sa durée). */
const GRAINE_RYTHME = 2027;

/**
 * Poses du distributeur pour les mots et la durée du montage. `aucun` (comme une durée illisible) ne pose rien : le
 * planificateur n'a pas de niveau à planifier.
 */
function posesDuRythme(
  mots: readonly MotHorodate[],
  dureeSec: number,
  niveau: ReturnType<typeof niveauDepuisDosage>,
  ratio: RatioEffet,
): PoseEffet[] {
  if (niveau === "aucun" || !(dureeSec > 0)) return [];
  const dureeMs = Math.round(dureeSec * 1000);
  const motsAppui = mots.map((m) => ({ mot: m.mot, debutMs: Math.round(m.debutSec * 1000) }));
  const plan = planifierRythme({
    dureeMs,
    format: ratio === "16:9" ? "horizontal" : "vertical",
    generateur: "facecam",
    niveau,
    motsMs: motsAppui.map((m) => m.debutMs),
  });
  // Profil : les ids du catalogue. Les permis sont l'intersection avec la matrice du générateur.
  const profil = new Set(CATALOGUE_EFFETS_RYTHME.map((d) => d.id));
  const permis = effetsPermis("facecam", niveau).filter((id) => profil.has(id));
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots: motsAppui,
    dureeMs,
    niveau,
    ratio,
    permis,
    catalogue: CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME,
  });
}

/** Ce que le rythme consulte de la commande. */
type CommandeRythme = Pick<CommandeFabrication, "dosageMotion"> & Partial<Pick<CommandeFabrication, "styles" | "script" | "plans">>;

/** C-12 : les mots forts de la vidéo, ou `null` si le style ne le demande pas. */
function momentsForts(c: CommandeRythme, mots: readonly MotHorodate[]): { regles: ReglesPlans; forts: MotFort[] } | null {
  const style = styleDeLaCommande({ styles: c.styles ?? {} }).plans;
  // Un style verrouillé sans section `plans` compte comme éteint.
  if (style?.auBonMoment !== true) return null;
  const blocs = (c.script?.blocs ?? []).map((b) => b.segments.map((s) => s.texte).join(" "));
  const emphase = emphaseDuScript({ script: c.script ?? { blocs: [], texteComplet: "" }, plans: c.plans ?? [] } as Pick<CommandeFabrication, "script" | "plans">);
  const debuts = debutsIdee(mots, blocs);
  const forts = motsForts(mots, { emphase }, debuts);
  return { regles: { plusieurs: style.plusieurs, densite: style.densite, forts: forts.map((f) => ({ debutSec: f.debutSec, raison: f.raison })), idees: debuts.map((i) => mots[i].debutSec) }, forts };
}

/**
 * Rythme du face caméra : réglage éteint, la sortie est celle d'avant la fiche ; allumé, elle suit le cran du dosage.
 * Ne lève jamais d'elle-même : la lecture peut échouer, elle rend alors `null` (éteint) par le service.
 */
export async function rythmeFacecam(
  c: CommandeRythme,
  mots: readonly MotHorodate[],
  dureeSec: number,
  ratio: RatioEffet,
  deps: DependancesRythmeFacecam = { lire: lireReglageRythme },
): Promise<ResultatRythmeFacecam> {
  const reglage = await deps.lire("facecam");
  const liste = Array.isArray(mots) ? mots : [];
  const moments = momentsForts(c, liste);
  const plans = moments ? { plans: moments.regles } : {};
  if (reglage === null) return { rythmeRealisation: "equilibre", zoomsImpact: [], poses: [], ...plans };
  const niveau = niveauDepuisDosage(c.dosageMotion?.cran, "facecam");
  const duree = Number.isFinite(dureeSec) ? Math.max(0, dureeSec) : 0;
  return {
    rythmeRealisation: versRythmeRealisation(niveau),
    // « Un seul plan » : aucun zoom d'impact non plus (les zooms demandés au monteur restent).
    zoomsImpact: moments && !moments.regles.plusieurs ? [] : zoomsImpact(moments ? moments.forts : liste, niveau, duree),
    poses: posesDuRythme(liste, duree, niveau, ratio),
    ...plans,
  };
}
