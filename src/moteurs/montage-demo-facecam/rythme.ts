/**
 * RYTHME DE LA DÉMO FACECAM — fiche 31 du plan des effets V4 : brancher l'interrupteur `rythmeVideo.demo-facecam`.
 *
 * MÊME SCHÉMA QUE LE FACE CAMÉRA (fiche 29) : le réglage est lu par `lireReglageRythme` (seul lecteur des clés en base),
 * INJECTÉ (`deps.lire`) pour que la décision se teste sans dépôt. ÉTEINT (le défaut : `null`), rien ne change : aucune
 * pose. ALLUMÉ, le cran du dosage décide du niveau (`niveauDepuisDosage(c.dosageMotion?.cran, "demo-facecam")`) et les
 * poses viennent du distributeur (`distribuerEffets`) sur les appuis du planificateur, limitées à
 * `effetsPermis("demo-facecam", niveau)` ∩ catalogue du rythme.
 *
 * AUCUN EFFET DE FAMILLE V : les images et les captures n'ont rien à faire ici — la démo montre déjà l'outil dans la
 * moitié écran (l'écran filmé), et la matrice B.3 les ouvre par ailleurs pour ce générateur.
 *
 * PLACEMENT — jamais sur la bulle visage ni sur l'écran filmé. Les deux rectangles sont ceux de `mise-en-page.ts`
 * (`facecam`, `ecran`), ramenés en % du cadre comme les rectangles du placement. `placer` (fiche 04) n'accepte QU'UN
 * obstacle : la bulle passe par son option `visage`, l'écran filmé est retiré ensuite — une boîte qui le recouvre n'est
 * pas une boîte libre. Conséquence géométrique de cette démo : les deux moitiés (écran filmé, bulle visage) COUVRENT le
 * cadre, donc aucune portée à boîte n'y trouve de place ; la pose est GARDÉE (la décision du rythme est enregistrée,
 * la chaîne la range dans `EtatDemo.posesEffets`) avec `boite: null`, et rien ne se dessine par-dessus l'écran ni le
 * visage. Les portées sans boîte (« coupe », « caméra ») sont dans le même cas : elles ne dessinent aucune boîte, elles
 * vivent à la coupe ou dans le cadre.
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard vient d'une graine FIXE (`distribuerEffets`) :
 * deux appels identiques rendent le même résultat. Aucun import de service en dehors de la lecture par défaut.
 */
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { niveauDepuisDosage, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets } from "@/briques/rythme-video/distributeur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import type { DescripteurEffet, FamilleEffet, PorteeEffet, PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { placer, PORTEES_SANS_RECTANGLE, type Rectangle } from "@/briques/rythme-video/placement";
import { lireReglageRythme } from "@/services/rythme-video";
import { miseEnPageDemo, TAILLES_DEMO, type MiseEnPageDemo, type RatioDemo, type RectPx } from "@/moteurs/montage-demo-facecam/mise-en-page";

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DependancesRythmeDemoFacecam {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Une pose du rythme et la boîte libre où elle peut se dessiner (`null` : aucune). */
export interface PoseDemo extends PoseEffet {
  boite: Rectangle | null;
}

/** Ce que la chaîne reçoit : les poses du distributeur, chacune avec la boîte libre de sa portée. */
export interface ResultatRythmeDemoFacecam {
  poses: PoseDemo[];
}

/** Graine fixe du distributeur (la même que le face caméra, fiche 29) : le hasard ne vient que d'elle. */
const GRAINE_RYTHME = 2027;

/** Famille interdite dans la démo : les images et les captures (l'écran filmé montre déjà l'outil). */
const FAMILLE_INTERDITE: FamilleEffet = "V";

/** Portée retenue quand l'id d'une pose n'est pas au catalogue : un calque, la portée qui exige une boîte libre. */
const PORTEE_INCONNUE: PorteeEffet = "calque";

/** Le descripteur de chaque effet du catalogue, par id : la portée et la famille d'une pose. */
const DESCRIPTEURS: ReadonlyMap<string, DescripteurEffet> = new Map(CATALOGUE_EFFETS_RYTHME.map((d) => [d.id, d]));

const fini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);

/** Ratio de la démo : la mise en page ne connaît que les quatre siens. */
const estRatioDemo = (valeur: unknown): valeur is RatioDemo => typeof valeur === "string" && Object.hasOwn(TAILLES_DEMO, valeur);

/** Rectangle de la mise en page (pixels) ramené en % du cadre, comme les rectangles du placement. */
function enPourcent(r: RectPx, m: MiseEnPageDemo): Rectangle {
  return { x: (r.x / m.largeur) * 100, y: (r.y / m.hauteur) * 100, largeur: (r.largeur / m.largeur) * 100, hauteur: (r.hauteur / m.hauteur) * 100 };
}

/** Recouvrement STRICT (en %) : deux rectangles qui se touchent bord à bord ne se recouvrent pas. */
const seRecouvrent = (a: Rectangle, b: Rectangle): boolean =>
  a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;

/** Centre de la bande des sous-titres de la démo, en % de la hauteur : le placement l'écarte aussi. */
const centreSousTitresPct = (m: MiseEnPageDemo): number => ((m.sousTitres.y + m.sousTitres.hauteur / 2) / m.hauteur) * 100;

/** Les obstacles d'un format, en % du cadre : les deux rectangles de la mise en page et le centre des sous-titres. */
export interface ObstaclesDemo {
  /** La bulle visage (la moitié facecam) : jamais recouverte. */
  bulle: Rectangle;
  /** L'écran filmé (la moitié écran) : jamais recouvert. */
  ecran: Rectangle;
  /** Centre de la bande des sous-titres de la démo, en % de la hauteur. */
  sousTitresCentrePct: number;
}

/**
 * Les obstacles de la démo pour un format, lus dans `mise-en-page.ts` (pixels ramenés en % du cadre) : la bulle visage,
 * l'écran filmé et la bande des sous-titres. `null` : ratio inconnu (fonction totale, jamais d'exception).
 */
export function obstaclesDeLaDemo(ratio: RatioEffet): ObstaclesDemo | null {
  if (!estRatioDemo(ratio)) return null;
  const m = miseEnPageDemo(ratio);
  return { bulle: enPourcent(m.facecam, m), ecran: enPourcent(m.ecran, m), sousTitresCentrePct: centreSousTitresPct(m) };
}

/**
 * Boîte libre d'une portée dans la démo, en % du cadre. `null` : la portée n'en dessine aucune (« coupe », « caméra »)
 * ou la démo n'en laisse aucune — les deux moitiés (écran filmé, bulle visage) couvrent le cadre, donc toute boîte
 * recouvrirait l'une ou l'autre. Dans les deux cas, rien ne se pose sur le visage ni sur l'écran filmé.
 *
 * La bulle visage est passée à `placer` (option `visage`) ; l'écran filmé est retiré ensuite, `placer` n'acceptant
 * qu'un obstacle. Fonction totale : un ratio ou une portée inconnus rendent `null`, jamais une exception.
 */
export function boiteDeLaPortee(portee: PorteeEffet, ratio: RatioEffet): Rectangle | null {
  const obstacles = obstaclesDeLaDemo(ratio);
  if (!obstacles || PORTEES_SANS_RECTANGLE.includes(portee)) return null;
  const boite = placer(portee, ratio, { visage: obstacles.bulle, sousTitresCentrePct: obstacles.sousTitresCentrePct });
  if (!boite || seRecouvrent(boite, obstacles.ecran)) return null;
  return boite;
}

/** Portée d'une pose : celle de son descripteur au catalogue ; un id inconnu est traité comme un calque. */
function porteeDe(effetId: string): PorteeEffet {
  return DESCRIPTEURS.get(effetId)?.portee ?? PORTEE_INCONNUE;
}

/**
 * Ids permis pour la démo à ce niveau : la matrice du générateur (`effetsPermis`), restreinte au catalogue (le profil)
 * et privée des effets de famille V. Un niveau fermé (`aucun`) rend une liste vide.
 */
export function effetsPermisDemoFacecam(niveau: NiveauEffectif): string[] {
  return effetsPermis("demo-facecam", niveau).filter((id) => {
    const descripteur = DESCRIPTEURS.get(id);
    return descripteur !== undefined && descripteur.famille !== FAMILLE_INTERDITE;
  });
}

/**
 * Poses du distributeur pour les mots et la durée du montage, chacune avec la boîte libre de sa portée. `aucun` (comme
 * une durée illisible ou nulle) ne pose rien : le distributeur n'a pas de niveau à distribuer.
 */
function posesDuRythme(mots: readonly MotHorodate[], dureeSec: number, niveau: NiveauEffectif, ratio: RatioEffet): PoseDemo[] {
  if (niveau === "aucun" || !(dureeSec > 0)) return [];
  const dureeMs = Math.round(dureeSec * 1000);
  const motsAppui = mots.map((m) => ({ mot: m.mot, debutMs: Math.round(m.debutSec * 1000) }));
  const plan = planifierRythme({
    dureeMs,
    format: ratio === "16:9" ? "horizontal" : "vertical",
    generateur: "demo-facecam",
    niveau,
    motsMs: motsAppui.map((m) => m.debutMs),
  });
  const poses = distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots: motsAppui,
    dureeMs,
    niveau,
    ratio,
    permis: effetsPermisDemoFacecam(niveau),
    catalogue: CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME,
  });
  return poses.map((pose) => ({ ...pose, boite: boiteDeLaPortee(porteeDe(pose.effetId), ratio) }));
}

/**
 * Rythme de la démo facecam : réglage éteint, la sortie est celle d'avant la fiche (aucune pose) ; allumé, elle suit le
 * cran du dosage. Ne lève jamais d'elle-même : la lecture peut échouer, elle rend alors `null` (éteint) par le service.
 */
export async function rythmeDemoFacecam(
  c: Pick<CommandeFabrication, "dosageMotion">,
  mots: readonly MotHorodate[],
  dureeSec: number,
  ratio: RatioEffet,
  deps: DependancesRythmeDemoFacecam = { lire: lireReglageRythme },
): Promise<ResultatRythmeDemoFacecam> {
  const reglage = await deps.lire("demo-facecam");
  if (reglage === null) return { poses: [] };
  const niveau = niveauDepuisDosage(c.dosageMotion?.cran, "demo-facecam");
  const liste = Array.isArray(mots) ? mots : [];
  const duree = fini(dureeSec) ? Math.max(0, dureeSec) : 0;
  return { poses: posesDuRythme(liste, duree, niveau, ratio) };
}
