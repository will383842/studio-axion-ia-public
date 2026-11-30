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
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard du distributeur vient d'une graine FIXE :
 * deux appels identiques rendent le même résultat. Aucun import de service en dehors de la lecture par défaut.
 */
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { Rythme, ZoomDemande } from "@/briques/realisation";
import { zoomsImpact } from "@/briques/realisation/zooms-impact";
import { niveauDepuisDosage, versRythmeRealisation } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets } from "@/briques/rythme-video/distributeur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import type { PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { lireReglageRythme } from "@/services/rythme-video";

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DependancesRythmeFacecam {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Ce que la chaîne reçoit : le rythme de réalisation, les zooms d'impact et les poses du distributeur. */
export interface ResultatRythmeFacecam {
  rythmeRealisation: Rythme;
  zoomsImpact: ZoomDemande[];
  poses: PoseEffet[];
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

/**
 * Rythme du face caméra : réglage éteint, la sortie est celle d'avant la fiche ; allumé, elle suit le cran du dosage.
 * Ne lève jamais d'elle-même : la lecture peut échouer, elle rend alors `null` (éteint) par le service.
 */
export async function rythmeFacecam(
  c: Pick<CommandeFabrication, "dosageMotion">,
  mots: readonly MotHorodate[],
  dureeSec: number,
  ratio: RatioEffet,
  deps: DependancesRythmeFacecam = { lire: lireReglageRythme },
): Promise<ResultatRythmeFacecam> {
  const reglage = await deps.lire("facecam");
  if (reglage === null) return { rythmeRealisation: "equilibre", zoomsImpact: [], poses: [] };
  const niveau = niveauDepuisDosage(c.dosageMotion?.cran, "facecam");
  const liste = Array.isArray(mots) ? mots : [];
  const duree = Number.isFinite(dureeSec) ? Math.max(0, dureeSec) : 0;
  return {
    rythmeRealisation: versRythmeRealisation(niveau),
    zoomsImpact: zoomsImpact(liste, niveau, duree),
    poses: posesDuRythme(liste, duree, niveau, ratio),
  };
}
