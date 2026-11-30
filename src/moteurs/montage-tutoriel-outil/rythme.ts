/**
 * RYTHME DU TUTORIEL D'OUTIL — fiche 37 du plan des effets V4 (« brancher-tutoriel-outil-v1 »).
 *
 * Même schéma que les fiches 29 à 36 : le réglage `rythmeVideo.tutoriel-outil` est lu par `lireReglageRythme` (le SEUL
 * lecteur des clés `rythmeVideo.*` en base), INJECTÉ (`deps.lire`) pour que la décision se teste sans dépôt. ÉTEINT (le
 * défaut : `null`, ou une lecture en échec), ce module ne rend AUCUN niveau, AUCUNE pose et AUCUN logo : le parcours du
 * tutoriel est exactement celui d'avant la fiche (le champ `rythme` du parcours n'existe pas).
 *
 * GÉNÉRATEUR : « tutoriel-outil » (la ligne de la matrice B.3), et « tutoriel-outil » aussi côté dosage : la
 * correspondance vient de `DOSAGE_DU_GENERATEUR`, jamais d'une clé recopiée. NIVEAU : `niveauDepuisDosage(cran,
 * "tutoriel-outil")` — le cran du dosage de la vidéo. Le tutoriel d'outil n'a que trois crans (`CRANS_PERMIS` : sobre,
 * equilibre, dynamique) : « sobre », « standard » et « dynamique » sont ouverts.
 *
 * LA LISTE DE LA FICHE : `EFFETS_POSABLES_TUTORIEL_OUTIL` — `etape-fond-flou`, `surlignage-groupe`,
 * `capture-fond-flou`, `liste-construite`, `liste-cascade` (les « liste-* ») et `rangee-logos` (les logos d'outils).
 * Cette liste dit ce que la fiche VEUT poser, pas ce que la matrice B.3 PERMET : les poses sont l'INTERSECTION des deux
 * (`effetsDuRythmeTutorielOutil`), dans l'ordre du catalogue. Aujourd'hui la matrice n'ouvre à ce générateur que
 * `surlignage-groupe`, `capture-fond-flou` et `rangee-logos` (dès « standard »), plus les deux « liste-* » en
 * « dynamique » ; `etape-fond-flou` n'est JAMAIS ouvert (il exige un visage filmé — `exigeVisage` ET
 * `exigeVideoFacecam` — et le tutoriel d'outil ne filme personne) : c'est la conséquence de la règle, pas un oubli, et
 * les tests l'éprouvent sur tout le catalogue.
 *
 * RIEN SUR LA ZONE DE L'ÉCRAN FILMÉ : le tutoriel montre l'écran de l'outil en plein cadre, et l'étape désigne la zone
 * qu'elle fait voir (la carte de l'analyste : `zone`, en % de l'écran). Aucun effet n'est posé SUR cette zone-là : elle
 * est passée au placement (`placer`, en obstacle « visage »), et une boîte qui la recouvre est écartée
 * (`effetsPlaceablesTutorielOutil`). Les portées sans boîte (« coupe », « camera ») ne dessinent aucun rectangle : elles
 * restent permises. La zone absente ou illisible n'interdit rien : le placement garde alors ses règles de format.
 *
 * MODE SANS VOIX (`modeVoix === "sans-voix"`) : aucun effet calé sur des mots. Les poses du distributeur sont calées sur
 * les mots DITS (ses sous-titres) ; sans voix, il n'y a pas de mots, et `posesDuRythmeTutorielOutil` rend `[]` — la
 * même sortie que pour une ligne sans mot. Le niveau, lui, reste connu (c'est lui qui décide des poses le jour où la
 * voix revient) : le mode sans voix ne change que les poses.
 *
 * LOGOS D'OUTILS : les logos viennent de `briques/motion/logos-outils` (manifeste + dessins), et le REPLI EN TEXTE SEUL
 * est la règle quand le dessin manque (`resoudreLogo` rend `null` : manifeste vide, logo absent ou non validé). Le
 * texte de repli est le nom de l'outil ; il n'est jamais vide.
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`. Le seul hasard du distributeur vient d'une graine FIXE :
 * deux appels identiques rendent le même résultat. La date de référence des droits est une DONNÉE reçue, jamais une
 * horloge lue ici. Aucune fonction ne lève jamais : une entrée absurde rend la liste reçue (ou rien).
 */
import { MANIFESTE_LOGOS, logoUtilisable } from "@/briques/motion/logos-outils";
import { DESSINS_LOGOS } from "@/briques/motion/logos-outils/dessins";
import type { EntreeLogoOutil } from "@/briques/motion/logos-outils/manifeste";
import { resoudreLogo } from "@/briques/motion/logos-outils/resoudre";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { depuisPlanificateur, distribuerEffets, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { DOSAGE_DU_GENERATEUR, effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { placer, PORTEES_SANS_RECTANGLE, type Rectangle } from "@/briques/rythme-video/placement";
import { lireReglageRythme } from "@/services/rythme-video";
import type { ZonePct } from "./artefacts-retouche";
import type { ParcoursTutoriel } from "./equipe/realisateur";

/** Le générateur de cette fiche : le tutoriel d'outil (ligne « tutoriel-outil » de la matrice B.3). */
export const GENERATEUR_RYTHME_TUTORIEL_OUTIL = "tutoriel-outil";

/** Le générateur du DOSAGE qui correspond au tutoriel : la correspondance de `par-generateur.ts`, jamais recopiée. */
export const GENERATEUR_DOSAGE_TUTORIEL_OUTIL = DOSAGE_DU_GENERATEUR[GENERATEUR_RYTHME_TUTORIEL_OUTIL];

/** Graine FIXE : le distributeur est le seul à s'en servir (choix de l'effet et de sa durée). */
export const GRAINE_RYTHME_TUTORIEL_OUTIL = 2037;

/** Les ids que la fiche veut poser : « liste-* », surlignage, fonds flous d'étape et de capture, et les logos d'outils. */
const IDS_POSABLES: readonly string[] = Object.freeze([
  "etape-fond-flou",
  "surlignage-groupe",
  "capture-fond-flou",
  "liste-construite",
  "liste-cascade",
  "rangee-logos",
]);

/** La liste de la fiche, dans l'ordre du CATALOGUE (un id que le catalogue ne porte pas ne compte pas). */
export const EFFETS_POSABLES_TUTORIEL_OUTIL: readonly string[] = Object.freeze(
  CATALOGUE_EFFETS_RYTHME.filter((d) => IDS_POSABLES.includes(d.id)).map((d) => d.id),
);

/** Les quatre ratios du contrat d'effets (une ligne du format en porte un ; `RATIOS_LIGNE` les couvre tous). */
const RATIOS_LIGNE: readonly RatioEffet[] = Object.freeze(["9:16", "4:5", "1:1", "16:9"] as const);
/** Rapport largeur / hauteur de chaque ratio : sert à retrouver celui d'un cadre par ses pixels. */
const RAPPORT_RATIO: Readonly<Record<RatioEffet, number>> = Object.freeze({ "9:16": 1080 / 1920, "4:5": 1080 / 1350, "1:1": 1, "16:9": 1920 / 1080 });

/** Lecture du réglage : le générateur, pas la clé (le service construit `rythmeVideo.<générateur>`). */
export interface DepsRythmeTutorielOutil {
  lire: (generateur: string) => Promise<{ niveau?: string } | null>;
}

/** Ce que l'interrupteur ouvre : le niveau du rythme, ou `null` quand il est éteint (le défaut). */
export interface ResultatRythmeTutorielOutil {
  /** Niveau du rythme ; `null` quand l'interrupteur est éteint ou que la lecture échoue. */
  niveau: NiveauEffectif | null;
}

/** Ce que le parcours emporte quand l'interrupteur est allumé : le niveau du rythme et le mode de voix. */
export interface RythmeTutorielParcours {
  /** Niveau du rythme (le cran du dosage traduit) ; jamais « aucun » : un niveau « aucun » n'allume rien. */
  niveau: NiveauEffectif;
  /** Mode sans voix : les poses ne se calent sur aucun mot (il n'y en a pas). */
  sansVoix: boolean;
}

/** Un logo d'outil prêt à poser : son dessin s'il existe, sinon son texte seul (le repli). */
export interface LogoOutilPose {
  /** Id du logo dans le manifeste (ou le nom reçu, normalisé, quand le manifeste ne le porte pas). */
  id: string;
  /** Nom de l'outil écrit à l'écran : c'est LUI qui porte le sens quand le dessin manque. Jamais vide. */
  texte: string;
  /** Le dessin du logo, ou `null` : repli en texte seul. */
  dessin: DessinLogo | null;
}

/** Ce que la lecture des logos reçoit : le manifeste, les dessins, et la date de référence des droits. */
export interface OptionsLogosOutils {
  /** Manifeste des logos d'outils ; absent : `MANIFESTE_LOGOS` (vide : tout est en repli texte). */
  manifeste?: readonly EntreeLogoOutil[];
  /** Dessins des logos ; absent : `DESSINS_LOGOS` (vide : tout est en repli texte). */
  dessins?: Readonly<Record<string, DessinLogo>> | null;
  /** Date de référence des droits : une DONNÉE, jamais une horloge lue ici ; absente : aucun logo n'est dessiné. */
  dateReference?: Date | string;
}

/** Ce que le distributeur reçoit pour poser les effets d'un tutoriel : ses mots, sa durée, son ratio, son niveau. */
export interface EntreePosesTutorielOutil {
  /** Mots DITS de la vidéo, à l'heure finale (ses sous-titres), avec leur début en ms. */
  mots: readonly MotAppui[];
  dureeMs: number;
  ratio: RatioEffet;
  niveau: NiveauEffectif;
  /** Mode sans voix (`modeVoix === "sans-voix"`) : aucun effet calé sur des mots. Seul `true` exact compte. */
  sansVoix?: boolean;
  /** Zone de l'écran filmé que l'étape montre (en % du cadre) : rien ne se pose dessus. Absente : rien n'est interdit. */
  zone?: ZonePct | null;
  /** Catalogue lu par le distributeur ; absent : celui du Studio (`CATALOGUE_EFFETS_RYTHME`). */
  catalogue?: readonly DescripteurEffet[];
}

const arrondiMs = (t: number): number => Math.round(t);

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Recouvrement STRICT (en %) : deux rectangles qui se touchent bord à bord ne se recouvrent pas. */
const seRecouvre = (a: Rectangle, b: Rectangle): boolean => a.x < b.x + b.largeur && b.x < a.x + a.largeur && a.y < b.y + b.hauteur && b.y < a.y + a.hauteur;

/** Le niveau du rythme du tutoriel : le cran du dosage traduit par `niveauDepuisDosage`. Ne lève jamais. */
export function niveauRythmeTutorielOutil(cran: unknown): NiveauEffectif {
  return niveauDepuisDosage(cran, GENERATEUR_RYTHME_TUTORIEL_OUTIL);
}

/**
 * Les ids que le rythme du tutoriel peut poser à ce niveau : la liste de la fiche (`EFFETS_POSABLES_TUTORIEL_OUTIL`) ∩
 * les effets permis au générateur (`effetsPermis("tutoriel-outil", niveau)`), dans l'ordre du catalogue. Un niveau hors
 * bornes ou inconnu n'ouvre rien ; « aucun » non plus.
 */
export function effetsDuRythmeTutorielOutil(niveau: unknown): string[] {
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_TUTORIEL_OUTIL, niveau));
  return CATALOGUE_EFFETS_RYTHME.filter((d) => EFFETS_POSABLES_TUTORIEL_OUTIL.includes(d.id) && permis.has(d.id)).map((d) => d.id);
}

/**
 * Les effets que la matrice ouvre au tutoriel à AU MOINS un niveau : l'union des quatre niveaux (« dynamique » les
 * contient tous : l'escalier ne redescend jamais). C'est le plafond de ce que la fiche peut poser un jour.
 */
export const EFFETS_PERMIS_TUTORIEL_OUTIL: readonly string[] = Object.freeze([
  ...new Set((["aucun", ...NIVEAUX_RYTHME] as const).flatMap((niveau) => effetsDuRythmeTutorielOutil(niveau))),
]);

/**
 * Ratio du cadre d'après ses pixels : le plus proche des quatre ratios du contrat (1080 × 1920 → « 9:16 »,
 * 1920 × 1080 → « 16:9 », 1080 × 1350 → « 4:5 »). Des pixels absents ou illisibles rendent « 9:16 », le format de
 * référence du tutoriel. Ne lève jamais.
 */
export function ratioDuCadre(cadre: { largeur?: unknown; hauteur?: unknown } | undefined): RatioEffet {
  const largeur = cadre?.largeur;
  const hauteur = cadre?.hauteur;
  if (!fini(largeur) || !fini(hauteur) || largeur <= 0 || hauteur <= 0) return "9:16";
  const rapport = largeur / hauteur;
  let meilleur: RatioEffet = "9:16";
  for (const ratio of RATIOS_LIGNE) if (Math.abs(RAPPORT_RATIO[ratio] - rapport) < Math.abs(RAPPORT_RATIO[meilleur] - rapport)) meilleur = ratio;
  return meilleur;
}

/**
 * La zone de l'écran filmé que l'étape montre, en % du cadre : le rectangle de la carte de l'analyste (`zone`), borné au
 * cadre. `null` quand elle est absente, illisible ou vide : une zone qu'on ne peut pas lire n'interdit rien.
 */
export function zoneEcranFilme(zone: ZonePct | null | undefined): Rectangle | null {
  if (!zone || typeof zone !== "object") return null;
  const gauche: unknown = zone.x;
  const haut: unknown = zone.y;
  const largeur: unknown = zone.largeur;
  const hauteur: unknown = zone.hauteur;
  if (!fini(gauche) || !fini(haut) || !fini(largeur) || !fini(hauteur)) return null;
  if (largeur <= 0 || hauteur <= 0) return null;
  const x = Math.min(100, Math.max(0, gauche));
  const y = Math.min(100, Math.max(0, haut));
  const droite = Math.min(100, Math.max(x, gauche + largeur));
  const bas = Math.min(100, Math.max(y, haut + hauteur));
  if (droite <= x || bas <= y) return null;
  return { x, y, largeur: droite - x, hauteur: bas - y };
}

/**
 * Un effet peut-il se poser sans recouvrir la zone de l'écran filmé ?
 *
 * Les portées sans boîte (« coupe », « camera ») : oui, toujours — elles ne dessinent aucun rectangle. Les autres : la
 * boîte que `placer` leur donne doit exister ET ne pas recouvrir la zone. Sans zone lisible, rien n'est interdit.
 */
export function horsZoneEcranFilme(descripteur: DescripteurEffet, ratio: RatioEffet, zone: Rectangle | null): boolean {
  if (zone === null) return true;
  if (PORTEES_SANS_RECTANGLE.includes(descripteur.portee)) return true;
  const boite = placer(descripteur.portee, ratio, { visage: zone });
  if (boite === null) return false;
  return !seRecouvre(boite, zone);
}

/**
 * Les ids du catalogue que le tutoriel peut recevoir à ce niveau : la liste de la fiche ∩ `effetsPermis`, ET hors de la
 * zone de l'écran filmé. Le distributeur écarte ensuite ceux qui ne sont pas `pret` : cette liste dit le PLACEMENT, pas
 * la disponibilité.
 */
export function effetsPlaceablesTutorielOutil(ratio: RatioEffet, niveau: NiveauEffectif, zone?: ZonePct | null): string[] {
  const obstacle = zoneEcranFilme(zone);
  const permis = new Set(effetsDuRythmeTutorielOutil(niveau));
  return CATALOGUE_EFFETS_RYTHME.filter((d) => permis.has(d.id) && horsZoneEcranFilme(d, ratio, obstacle)).map((d) => d.id);
}

/** Le niveau demandé, borné aux quatre niveaux du rythme (même règle que `estNiveauEffectif` de la brique). */
const niveauDemande = (valeur: unknown): NiveauEffectif =>
  valeur === "aucun" || (NIVEAUX_RYTHME as readonly unknown[]).includes(valeur) ? (valeur as NiveauEffectif) : "standard";

/**
 * Poses du distributeur pour un tutoriel : les appuis du chef d'orchestre (`planifierRythme`, calés sur les mots DITS)
 * deviennent des poses par `distribuerEffets`, parmi les seuls effets que la fiche et la matrice ouvrent à ce niveau
 * (`effetsPlaceablesTutorielOutil` : la liste de la fiche, hors de la zone de l'écran filmé). Le distributeur écarte
 * lui-même les descripteurs `a-venir` : seuls les effets `pret` de la liste sortent aujourd'hui.
 *
 * MODE SANS VOIX : aucune pose. Les poses se calent sur des mots dits ; sans voix il n'y en a pas, et un effet calé sur
 * des mots n'aurait aucun instant où vivre. Une vidéo sans mot, sans durée ou illisible ne pose rien non plus.
 * Ne lève jamais.
 */
export function posesDuRythmeTutorielOutil(entree: EntreePosesTutorielOutil): PoseEffet[] {
  const demande = (entree ?? {}) as Partial<EntreePosesTutorielOutil>;
  if (demande.sansVoix === true) return [];
  const permis = effetsPlaceablesTutorielOutil(
    RATIOS_LIGNE.find((r) => r === demande.ratio) ?? "9:16",
    niveauDemande(demande.niveau),
    demande.zone,
  );
  if (!permis.length) return [];
  const niveau = niveauDemande(demande.niveau);
  const mots = Array.isArray(demande.mots) ? [...demande.mots] : [];
  const dureeMs = arrondiMs(demande.dureeMs ?? Number.NaN);
  if (!(dureeMs > 0) || !mots.length) return [];
  const ratio: RatioEffet = RATIOS_LIGNE.find((r) => r === demande.ratio) ?? "9:16";
  const plan = planifierRythme({
    dureeMs,
    format: ratio === "16:9" ? "horizontal" : "vertical",
    generateur: GENERATEUR_RYTHME_TUTORIEL_OUTIL,
    ...(niveau !== "aucun" ? { niveau } : {}),
    motsMs: mots.map((m) => m.debutMs),
  });
  return distribuerEffets({
    instants: depuisPlanificateur(plan),
    mots,
    dureeMs,
    niveau,
    ratio,
    permis,
    catalogue: Array.isArray(demande.catalogue) ? demande.catalogue : CATALOGUE_EFFETS_RYTHME,
    graine: GRAINE_RYTHME_TUTORIEL_OUTIL,
  });
}

/* ------------------------------------------------------------------ */
/* Les logos d'outils : le dessin, ou le texte seul                      */
/* ------------------------------------------------------------------ */

/** Le nom d'un outil, réduit à ce qui sert à le reconnaître : minuscules, sans accents, sans espaces de bord. */
function cleOutil(nom: string): string {
  return nom
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .trim();
}

/** L'entrée du manifeste d'un outil : par son id, ou par son nom d'outil (les deux normalisés). */
function entreeDe(nom: string, manifeste: readonly EntreeLogoOutil[]): EntreeLogoOutil | undefined {
  const cle = cleOutil(nom);
  if (cle === "") return undefined;
  return manifeste.find((e) => e && typeof e === "object" && (cleOutil(String(e.id ?? "")) === cle || cleOutil(String(e.outil ?? "")) === cle));
}

/**
 * Les logos d'outils d'une vidéo, dans l'ordre des noms reçus : le dessin du logo quand il existe ET que son droit est
 * valide à la date de référence, le TEXTE SEUL sinon (repli). Le texte est le nom de l'outil : jamais vide, même quand
 * le nom reçu est vide (l'id prend alors sa place). Fonction totale : ne lève jamais.
 */
export function logosOutilsPoses(noms: readonly string[], options: OptionsLogosOutils = {}): LogoOutilPose[] {
  const liste: readonly unknown[] = Array.isArray(noms) ? noms : [];
  const manifeste: readonly EntreeLogoOutil[] = Array.isArray(options?.manifeste) ? options.manifeste : MANIFESTE_LOGOS;
  const dessins: Readonly<Record<string, DessinLogo>> | null = options?.dessins === undefined ? DESSINS_LOGOS : options.dessins;
  const date = options?.dateReference;
  const poses: LogoOutilPose[] = [];
  for (const nom of liste) {
    if (typeof nom !== "string") continue;
    const texte = nom.trim();
    if (texte === "") continue;
    const entree = entreeDe(texte, manifeste);
    let dessin: DessinLogo | null = null;
    if (entree && date !== undefined) {
      try {
        if (logoUtilisable(entree, date).ok) dessin = resoudreLogo(entree.id, dessins);
      } catch {
        dessin = null;
      }
    }
    poses.push({ id: entree?.id ?? texte, texte, dessin });
  }
  return poses;
}

/* ------------------------------------------------------------------ */
/* Le parcours et l'interrupteur                                        */
/* ------------------------------------------------------------------ */

/**
 * Le parcours du tutoriel avec son rythme : le niveau et le mode de voix s'ajoutent au parcours rendu par le
 * réalisateur. Le parcours n'est PAS recopiée en profondeur (ses gabarits, son scénario, ses gestes et son empreinte
 * sont les mêmes objets) : seul le champ `rythme` s'ajoute, et il voyage avec lui. L'empreinte du parcours reste celle
 * du réalisateur : le rythme ne change aucune clé de reprise. Ne lève jamais.
 */
export function avecRythmeTutoriel(parcours: ParcoursTutoriel, rythme: RythmeTutorielParcours): ParcoursTutoriel & { rythme: RythmeTutorielParcours } {
  return { ...parcours, rythme };
}

/**
 * Rythme du tutoriel d'outil quand l'interrupteur `rythmeVideo.tutoriel-outil` est allumé : le niveau vient du cran du
 * dosage (`niveauRythmeTutorielOutil`). `niveau: null` quand l'interrupteur est éteint (le défaut) ou quand la lecture
 * échoue : le parcours est alors exactement celui d'avant la fiche. Les poses se calculent plus tard, sur les mots de la
 * voix mesurée (`posesDuRythmeTutorielOutil`) : au pas du réalisateur, aucune durée n'existe encore. Fonction totale :
 * la lecture injectée peut lever, elle rend `null`.
 */
export async function rythmeTutorielOutil(
  cran: unknown,
  deps: DepsRythmeTutorielOutil = { lire: lireReglageRythme },
): Promise<ResultatRythmeTutorielOutil> {
  let reglage: { niveau?: string } | null | undefined;
  try {
    reglage = await deps.lire(GENERATEUR_RYTHME_TUTORIEL_OUTIL);
  } catch {
    reglage = null;
  }
  // Éteint (le défaut) ou lecture en échec : jamais allumé sur une panne.
  if (!reglage) return { niveau: null };
  return { niveau: niveauRythmeTutorielOutil(cran) };
}
