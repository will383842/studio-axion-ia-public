/**
 * RYTHME DU TUTORIEL D'OUTIL — fiche 37 du plan des effets V4 : brancher les poses du rythme sur les mots dits.
 *
 * CE QUE CETTE FICHE DÉCIDE. Le tutoriel d'outil montre l'outil PLEIN CADRE (`formats/tutoriel-outil` :
 * `miseEnPage: "plein-ecran"`), sans visage. Les poses sont les effets du catalogue du rythme que le générateur
 * « tutoriel-outil » accepte, bornés par la matrice B.3 (`effetsPermis`) et par la TABLE de cette fiche :
 *  - `etape-fond-flou` (plein-cadre, famille P) ;
 *  - `surlignage-groupe` (calque, famille T : il se dessine sur les mots des sous-titres) ;
 *  - `capture-fond-flou` (calque, famille V) ;
 *  - `liste-construite` et `liste-cascade` (calques, famille T).
 * Les LOGOS D'OUTILS sont l'autre moitié de la fiche : quand un outil connu (`NOMS_OUTILS`) est nommé dans les mots
 * dits, une pose de logo est rendue avec son dessin s'il existe (`src/briques/motion/logos-outils/`, table `DESSINS_LOGOS`)
 * et, sinon, avec un REPLI EN TEXTE SEUL (le nom de l'outil). Aujourd'hui le manifeste est vide : toutes les poses de
 * logo sortent donc en repli texte, sans image.
 *
 * ÉTEINT (le défaut : `actif !== true`), rien n'est décidé : `posesRythmeTutorielOutil` et
 * `logosOutilsTutorielOutil` rendent `[]`, exactement la sortie d'avant la fiche.
 *
 * MODE SANS VOIX (`modeVoix === "sans-voix"`, valeur exacte) : AUCUN effet calé sur des mots — les deux listes sont
 * vides, même allumé. Les mots n'existent pas dans ce mode ; rien n'est inventé.
 *
 * RIEN SUR LA ZONE DE L'ÉCRAN FILMÉ. L'outil occupe tout le cadre (`ZONE_ECRAN_TUTORIEL` = 0, 0, 100, 100) : aucune
 * boîte libre n'existe, donc chaque pose porte `boite: null` et rien ne se dessine par-dessus l'écran filmé. C'est la
 * même décision que la fiche 31 quand les obstacles couvrent le cadre : la pose est GARDÉE (la décision du rythme est
 * enregistrée), sa boîte est nulle.
 *
 * CE QUI N'EST PAS POSÉ, ET POURQUOI (la table reste la BORNE HAUTE) :
 *  - `etape-fond-flou` exige un visage filmé (`exigeVisage` ET `exigeVideoFacecam` au catalogue) : la matrice B.3 ne
 *    l'ouvre JAMAIS au tutoriel d'outil, qui n'a pas de visage. Elle reste dans la table, jamais dans les poses ;
 *  - `capture-fond-flou` a `motsMax: 0` : le distributeur ne pose jamais un descripteur qui ne couvre aucun mot. Elle
 *    reste dans la table, jamais dans les poses.
 * Le catalogue partagé n'est JAMAIS modifié : une copie locale marque « pret » les seules poses de la table que le
 * distributeur reçoit.
 *
 * FICHE br-verre-etape-v1 : LE VERRE ET LA PRISE FLOUTÉE DE L'ÉTAPE. Deux ajouts, tous deux dans la TABLE (la borne
 * haute), jamais dans le catalogue partagé :
 *  - `verre` (carte en verre dépoli, famille F, « pret » au catalogue) entre dans `EFFETS_POSES_TUTORIEL_OUTIL`. La
 *    matrice B.3 l'ouvre au tutoriel d'outil au niveau « dynamique » ; le distributeur, lui, ne l'ose pas
 *    (`motsMax: 0` : il ne couvre aucun mot), d'où `EFFETS_SANS_MOT_TUTORIEL_OUTIL`. Rien de neuf ne sort donc
 *    aujourd'hui ; le jour où un descripteur du verre couvrira un mot, il se posera sans toucher à ce module ;
 *  - `etape-fond-flou` (l'étape numérotée) était déjà dans la table : ce que cette fiche ajoute, c'est SA PRISE
 *    FLOUTÉE (C11-C2). `fenetresEtapesTutorielOutil` convertit chaque pose de l'étape en fenêtre de flou du DÉCOR par
 *    la pièce PURE `fondFlouSousEtape` (`briques/motion/titres-couverture/fond-etape.ts`), et `rythmeTutorielOutil` la
 *    rend avec ses poses et ses logos. La matrice fermant l'étape au tutoriel d'outil, la liste est vide aujourd'hui :
 *    la mécanique est en place, elle ne s'allumera qu'avec l'étape. La durée de la fenêtre (2,5 s) et ses valeurs
 *    viennent de la pièce : la pose ne dit que l'INSTANT de départ, comme la planche C11-T6b-c. Le flou vise le décor
 *    (`cible: "decor"`), jamais la personne.
 *
 * PUR : aucun réseau, aucune horloge, aucun `Math.random`, aucun import de service. Le seul hasard vient de la graine
 * FIXE du distributeur (`GRAINE_RYTHME_TUTORIEL_OUTIL`). Ne lève jamais : une entrée absurde rend `[]`.
 */
import type { FenetreFondFlou, OptionsFondFlouCarte } from "@/briques/motion/habillage-commun/fond-flou-carte";
import { resoudreLogo } from "@/briques/motion/logos-outils/resoudre";
import { DESSINS_LOGOS } from "@/briques/motion/logos-outils/dessins";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { fondFlouSousEtape } from "@/briques/motion/titres-couverture/fond-etape";
import { niveauParDefaut, type NiveauRythme } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { distribuerEffets, depuisPlanificateur, type MotAppui } from "@/briques/rythme-video/distributeur";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { DescripteurEffet, FamilleEffet, PoseEffet, RatioEffet } from "@/briques/rythme-video/effets/contrat";
import { effetsPermis } from "@/briques/rythme-video/effets/par-generateur";
import { planifierRythme } from "@/briques/rythme-video/planifier";
import { NOMS_OUTILS, type NomOutil } from "@/briques/sous-titres/noms-outils";
import { normaliser } from "@/briques/sous-titres/typographie";
import type { MotHorodate } from "@/domaine/types";
import { MODE_SANS_VOIX } from "@/formats/tutoriel-outil/mode-sans-voix";

/** Générateur du rythme-vidéo dont ce module branche les poses. */
export const GENERATEUR_RYTHME_TUTORIEL_OUTIL = "tutoriel-outil";

/** Graine fixe du distributeur (la même que les fiches 29 à 36) : le seul hasard du module. */
export const GRAINE_RYTHME_TUTORIEL_OUTIL = 2027;

/** Niveau retenu quand rien n'est demandé : le profil du générateur (« sobre »). */
export const NIVEAU_RYTHME_TUTORIEL_OUTIL: NiveauEffectif = niveauParDefaut(GENERATEUR_RYTHME_TUTORIEL_OUTIL);

/** Les familles de la fiche : le PLEIN-CADRE, le TEXTE (surlignage, listes), les IMAGES (capture) et la FORME (verre). */
export const FAMILLES_POSES_TUTORIEL_OUTIL: readonly FamilleEffet[] = Object.freeze(["P", "T", "V", "F"] as const);

/**
 * BORNE HAUTE des poses du tutoriel d'outil : les effets de la fiche, dans son ordre. La matrice B.3 décide ensuite
 * (`effetsPosesTutorielOutil`, `effetsPosablesTutorielOutil`) ; elle n'est jamais recopiée ici.
 */
export const EFFETS_POSES_TUTORIEL_OUTIL: readonly string[] = Object.freeze([
  "etape-fond-flou",
  "surlignage-groupe",
  "capture-fond-flou",
  "liste-construite",
  "liste-cascade",
  "verre",
] as const);

/** L'effet de l'étape numérotée : « Étape N » sur décor flouté, dont la prise floutée vient de `fond-etape.ts` (C11-C2). */
export const EFFET_ETAPE_TUTORIEL_OUTIL = "etape-fond-flou";

/** Effet de la table que la matrice B.3 ferme au tutoriel d'outil : il exige un visage filmé, ce format n'en a pas. */
export const EFFETS_FERMES_PAR_MATRICE_TUTORIEL_OUTIL: readonly string[] = Object.freeze([EFFET_ETAPE_TUTORIEL_OUTIL] as const);

/** Effets de la table que le distributeur ne pose jamais : `motsMax: 0`, ils ne couvrent aucun mot. */
export const EFFETS_SANS_MOT_TUTORIEL_OUTIL: readonly string[] = Object.freeze(["capture-fond-flou", "verre"] as const);

/** Effet du catalogue qui ouvre les logos d'outils dans la matrice B.3 (standard et dynamique). */
export const EFFET_LOGOS_OUTILS = "rangee-logos";

/** Durée visée d'une pose de logo d'outil (ms) : elle est bornée par la fin de la vidéo. */
export const DUREE_LOGO_MS = 1200;

/** Poses de logo au plus dans une vidéo (même plafond que l'étiquette autonome des sous-titres). */
export const LOGOS_OUTILS_MAX = 3;

/**
 * L'écran de l'outil occupe TOUT le cadre (le format est en « plein-écran ») : c'est la zone de l'écran filmé, que rien
 * ne recouvre. Exprimée en % du cadre, origine en haut à gauche, comme les rectangles du plan de scènes.
 */
export const ZONE_ECRAN_TUTORIEL = Object.freeze({ x: 0, y: 0, largeur: 100, hauteur: 100 });

/** Les deux ratios validés par le catalogue du rythme pour les effets de cette fiche. */
const RATIOS: readonly RatioEffet[] = Object.freeze(["9:16", "16:9"]);

const fini = (valeur: unknown): valeur is number => typeof valeur === "number" && Number.isFinite(valeur);

/** Un niveau du rythme : « aucun » ou l'un des trois crans. */
function estNiveau(valeur: unknown): valeur is NiveauEffectif {
  return valeur === "aucun" || valeur === "sobre" || valeur === "standard" || valeur === "dynamique";
}

const estRatio = (valeur: unknown): valeur is RatioEffet => typeof valeur === "string" && (RATIOS as readonly string[]).includes(valeur);

/** Ratio d'un format : 16:9 quand la toile est plus large que haute, 9:16 sinon (les deux ratios du catalogue). */
export function ratioDuFormatTutorielOutil(format: { largeur?: unknown; hauteur?: unknown } | undefined): RatioEffet {
  const largeur = format?.largeur;
  const hauteur = format?.hauteur;
  return fini(largeur) && fini(hauteur) && largeur > hauteur ? "16:9" : "9:16";
}

/**
 * Niveau du rythme d'une demande : un niveau explicite valide, sinon le cran du dosage traduit, sinon le profil du
 * générateur (« sobre »). Un cran absent suit le profil, jamais « standard » par accident. Ne lève jamais.
 */
export function niveauRythmeTutorielOutil(niveau?: unknown, cran?: unknown): NiveauEffectif {
  if (estNiveau(niveau)) return niveau;
  if (cran !== undefined) return niveauDepuisDosage(cran, GENERATEUR_RYTHME_TUTORIEL_OUTIL);
  return NIVEAU_RYTHME_TUTORIEL_OUTIL;
}

/** La zone de l'écran filmé pour un ratio connu, ou `null` (fonction totale). */
export function zoneEcranTutoriel(ratio: unknown): { x: number; y: number; largeur: number; hauteur: number } | null {
  return estRatio(ratio) ? { ...ZONE_ECRAN_TUTORIEL } : null;
}

/** Les poses de la table ouvertes par la matrice B.3 à ce niveau, dans l'ordre de la table. */
export function effetsPosesTutorielOutil(niveau: unknown): string[] {
  if (!estNiveau(niveau)) return [];
  const permis = new Set(effetsPermis(GENERATEUR_RYTHME_TUTORIEL_OUTIL, niveau));
  return EFFETS_POSES_TUTORIEL_OUTIL.filter((id) => permis.has(id));
}

/** Descripteur de chaque effet du catalogue, par identifiant. */
const DESCRIPTEURS: ReadonlyMap<string, DescripteurEffet> = new Map(CATALOGUE_EFFETS_RYTHME.map((d) => [d.id, d]));

/** Les poses de la table que la matrice ouvre ET que le distributeur peut poser (au moins un mot couvert). */
export function effetsPosablesTutorielOutil(niveau: unknown): string[] {
  return effetsPosesTutorielOutil(niveau).filter((id) => (DESCRIPTEURS.get(id)?.motsMax ?? 0) >= 1);
}

/**
 * Le catalogue du distributeur, réduit aux poses de la table et marquées « pret » DANS CETTE COPIE : leurs décisions
 * existent, alors que le catalogue partagé les porte encore « a-venir ». Le catalogue partagé n'est JAMAIS modifié.
 */
const CATALOGUE_POSES: readonly DescripteurEffet[] = Object.freeze(
  CATALOGUE_EFFETS_RYTHME.filter((d) => EFFETS_POSES_TUTORIEL_OUTIL.includes(d.id)).map((d) => Object.freeze({ ...d, etat: "pret" as const })),
);

/** Mots du montage en appuis du distributeur (ms), la liste gardant sa LONGUEUR et son ORDRE (illisible → NaN). */
function appuisDesMots(mots: readonly MotHorodate[] | undefined): MotAppui[] {
  const liste: readonly MotHorodate[] = Array.isArray(mots) ? (mots as readonly MotHorodate[]) : [];
  return liste.map((m) => ({
    mot: m && typeof m.mot === "string" ? m.mot : "",
    debutMs: m && fini(m.debutSec) && m.debutSec >= 0 ? Math.round(m.debutSec * 1000) : Number.NaN,
  }));
}

const motLisible = (m: MotAppui | undefined): m is MotAppui => !!m && m.mot !== "" && fini(m.debutMs);

/**
 * Ce qu'une demande lisible offre : sa durée en ms, son niveau, ses mots d'appui et son ratio. `null` quand elle est
 * éteinte, en mode sans voix, de durée illisible/nulle, de niveau « aucun » ou sans aucun mot lisible. PUR et TOTAL.
 */
function demandeLisible(d: DemandePosesTutorielOutil): { dureeMs: number; niveau: NiveauRythme; mots: MotAppui[]; ratio: RatioEffet } | null {
  if (!d || d.actif !== true) return null;
  if (d.modeVoix === MODE_SANS_VOIX) return null;
  const dureeSec = d.dureeSec;
  if (!fini(dureeSec) || dureeSec <= 0) return null;
  const niveau = niveauRythmeTutorielOutil(d.niveau, d.cran);
  if (niveau === "aucun") return null;
  const mots = appuisDesMots(d.mots);
  if (!mots.some((m) => motLisible(m))) return null;
  return { dureeMs: Math.round(dureeSec * 1000), niveau, mots, ratio: ratioDuFormatTutorielOutil(d.format) };
}

/** Une demande lisible ET ouverte à au moins une pose posable de la table (sinon le distributeur n'a rien à poser). */
function demandePosable(d: DemandePosesTutorielOutil): { dureeMs: number; niveau: NiveauRythme; mots: MotAppui[]; permis: string[]; ratio: RatioEffet } | null {
  const lisible = demandeLisible(d);
  if (!lisible) return null;
  const permis = effetsPosablesTutorielOutil(lisible.niveau);
  return permis.length ? { ...lisible, permis } : null;
}

/** Ce que la porte des poses reçoit : l'interrupteur, les mots dits, la durée, le cadre et le mode de voix. */
export interface DemandePosesTutorielOutil {
  /** Seul `true` exact allume ; toute autre valeur ne pose rien (la sortie d'avant la fiche). */
  actif: boolean;
  /** Mots de la vidéo montée (temps du montage, secondes). */
  mots: readonly MotHorodate[];
  /** Durée de la vidéo montée, en secondes. */
  dureeSec: number;
  /** Cadre de sortie : 1080 × 1920 (9:16) ou 1920 × 1080 (16:9). */
  format?: { largeur?: unknown; hauteur?: unknown };
  /** Niveau explicite (prioritaire sur le cran) ; absent : profil du générateur. */
  niveau?: unknown;
  /** Cran du dosage de l'animation ; absent : niveau par défaut. */
  cran?: unknown;
  /** Mode de voix : `"sans-voix"` exact retire tous les effets calés sur des mots. */
  modeVoix?: unknown;
  /** Graine du distributeur. Absente : la graine fixe du module. */
  graine?: number;
  /** Table des dessins de logos d'outils (défaut `DESSINS_LOGOS`, vide aujourd'hui : repli texte). */
  tableLogos?: Readonly<Record<string, DessinLogo>> | null;
}

/** Une pose du rythme : sa boîte est TOUJOURS nulle, l'écran filmé occupant tout le cadre. */
export interface PoseTutorielOutil extends PoseEffet {
  boite: null;
}

/**
 * Poses du rythme du tutoriel d'outil : les appuis du planificateur (`planifierRythme`, générateur « tutoriel-outil »),
 * distribués sur les poses permises à ce niveau, avec la graine fixe du module. `[]` quand l'interrupteur est éteint,
 * quand le mode est sans voix, quand la durée est illisible, quand aucun mot n'est lisible ou quand la matrice n'ouvre
 * aucune pose de la table. PUR et TOTAL : ne lève jamais.
 */
export function posesRythmeTutorielOutil(d: DemandePosesTutorielOutil): PoseTutorielOutil[] {
  try {
    const lisible = demandePosable(d);
    if (!lisible) return [];
    const { dureeMs, niveau, mots, permis, ratio } = lisible;
    const rythme = planifierRythme({
      dureeMs,
      format: ratio === "16:9" ? "horizontal" : "vertical",
      generateur: GENERATEUR_RYTHME_TUTORIEL_OUTIL,
      niveau,
      motsMs: mots.map((m) => m.debutMs).filter(fini),
    });
    const poses = distribuerEffets({
      instants: depuisPlanificateur(rythme),
      mots,
      dureeMs,
      niveau,
      ratio,
      permis,
      catalogue: CATALOGUE_POSES,
      graine: fini(d.graine) ? Math.trunc(d.graine) : GRAINE_RYTHME_TUTORIEL_OUTIL,
    });
    return poses.map((pose) => ({ ...pose, boite: null }));
  } catch {
    return [];
  }
}

/** Un outil reconnu dans les mots dits : son nom et l'instant de sa première mention. */
interface OutilTrouve {
  outil: NomOutil;
  debutMs: number;
}

/**
 * Outils connus nommés dans les mots, UNE fois chacun (première mention), dans l'ordre du temps, `LOGOS_OUTILS_MAX` au
 * plus. Un nom ambigu (« Claude », « Make », « Teams ») exige sa majuscule ET ne compte pas en début de phrase, la même
 * règle que les étiquettes d'outils des sous-titres. Fonction pure : aucune invention, aucun mot ajouté.
 */
function outilsDansLesMots(mots: readonly MotAppui[]): OutilTrouve[] {
  const formes = mots.map((m) => normaliser(m.mot));
  const trouves: OutilTrouve[] = [];
  const vus = new Set<string>();
  for (let k = 0; k < mots.length; k++) {
    const mot = mots[k];
    if (!motLisible(mot)) continue;
    for (const outil of NOMS_OUTILS) {
      if (vus.has(outil.id)) continue;
      for (const forme of outil.formes) {
        if (k + forme.length > mots.length) continue;
        if (!forme.every((x, j) => formes[k + j] === x)) continue;
        const debutPhrase = k === 0 || /[.!?…]["»”]?$/.test((mots[k - 1]?.mot ?? "").trim());
        if (outil.ambigu && (debutPhrase || !/^\P{L}*\p{Lu}/u.test(mot.mot))) continue;
        vus.add(outil.id);
        trouves.push({ outil, debutMs: Math.round(mot.debutMs) });
        break;
      }
    }
  }
  return trouves.sort((a, b) => a.debutMs - b.debutMs).slice(0, LOGOS_OUTILS_MAX);
}

/** Une pose de logo d'outil : son dessin s'il existe, sinon le nom en texte seul (jamais une image inventée). */
export interface PoseLogoOutil {
  /** Identifiant stable de l'outil (`NomOutil.id`). */
  outilId: string;
  /** Nom écrit de l'outil (« Excel », « Google Sheets »). */
  nom: string;
  /** Clé cherchée dans la table des dessins. */
  logoId: string;
  /** Dessin prêt à rendre, ou `null` : repli en texte seul. */
  dessin: DessinLogo | null;
  /** `logo` quand le dessin existe, `texte` sinon (repli). */
  repli: "logo" | "texte";
  debutMs: number;
  finMs: number;
  /** Aucune boîte : l'écran filmé occupe tout le cadre. */
  boite: null;
}

/**
 * Poses de logos d'outils : un logo par outil connu nommé dans les mots dits, à sa première mention, avec le dessin de
 * `tableLogos` (défaut `DESSINS_LOGOS`) ou le REPLI EN TEXTE SEUL quand il n'y a pas de dessin. `[]` quand l'interrupteur
 * est éteint, en mode sans voix, quand la matrice B.3 ne ouvre pas les logos à ce niveau (sobre), quand aucun mot n'est
 * lisible ou quand aucun outil connu n'est nommé. PUR et TOTAL : ne lève jamais.
 */
export function logosOutilsTutorielOutil(d: DemandePosesTutorielOutil): PoseLogoOutil[] {
  try {
    const lisible = demandeLisible(d);
    if (!lisible) return [];
    // Les logos sont ouverts par la matrice comme l'effet `rangee-logos` (standard et dynamique ; jamais sobre).
    if (!effetsPermis(GENERATEUR_RYTHME_TUTORIEL_OUTIL, lisible.niveau).includes(EFFET_LOGOS_OUTILS)) return [];
    const table = d.tableLogos === undefined ? DESSINS_LOGOS : d.tableLogos;
    const poses: PoseLogoOutil[] = [];
    for (const trouve of outilsDansLesMots(lisible.mots)) {
      const debutMs = trouve.debutMs;
      const finMs = Math.min(lisible.dureeMs, debutMs + DUREE_LOGO_MS);
      if (!(finMs > debutMs)) continue;
      const dessin = resoudreLogo(trouve.outil.id, table);
      poses.push({
        outilId: trouve.outil.id,
        nom: trouve.outil.affiche,
        logoId: trouve.outil.id,
        dessin,
        repli: dessin ? "logo" : "texte",
        debutMs,
        finMs,
        boite: null,
      });
    }
    return poses;
  } catch {
    return [];
  }
}

/** Les options de la prise floutée, réduites à un objet lisible : une valeur absurde rend les défauts de la pièce. */
function optionsFondFlou(options: OptionsFondFlouCarte | undefined): OptionsFondFlouCarte {
  return options && typeof options === "object" && !Array.isArray(options) ? options : {};
}

/**
 * Fenêtres de flou du DÉCOR sous les poses de l'étape numérotée (C11-C2) : une fenêtre par pose de
 * `EFFET_ETAPE_TUTORIEL_OUTIL`, dans l'ordre du temps, calculée par la pièce PURE `fondFlouSousEtape`.
 *
 * La durée (2,5 s : entrée 0,3 + tenue 2 + sortie 0,2) et les valeurs viennent de la pièce : la POSE ne dit que
 * l'INSTANT de départ de l'étape, exactement comme la planche C11-T6b-c. Chaque fenêtre porte `cible: "decor"` : le
 * flou ne peut atteindre que le décor, jamais la personne. Une pose d'un autre effet ne donne aucune fenêtre.
 *
 * `[]` quand aucune pose n'est une étape — c'est le cas aujourd'hui, la matrice B.3 fermant l'étape au tutoriel
 * d'outil (`EFFETS_FERMES_PAR_MATRICE_TUTORIEL_OUTIL`) : la mécanique est en place, elle attend l'étape. PUR et TOTAL :
 * ne lève jamais, une entrée illisible est ignorée.
 */
export function fenetresEtapesTutorielOutil(poses: readonly PoseEffet[], options: OptionsFondFlouCarte = {}): FenetreFondFlou[] {
  const liste: readonly PoseEffet[] = Array.isArray(poses) ? (poses as readonly PoseEffet[]) : [];
  const debutsMs = liste
    .filter((p) => !!p && p.effetId === EFFET_ETAPE_TUTORIEL_OUTIL && fini(p.debutMs) && p.debutMs >= 0)
    .map((p) => p.debutMs)
    .sort((a, b) => a - b);
  const reglages = optionsFondFlou(options);
  const fenetres: FenetreFondFlou[] = [];
  for (const debutMs of debutsMs) fenetres.push(...fondFlouSousEtape(debutMs / 1000, reglages));
  return fenetres;
}

/** Ce que le rythme du tutoriel d'outil décide quand l'interrupteur est allumé : ses poses, ses logos et ses étapes. */
export interface ResultatRythmeTutorielOutil {
  poses: PoseTutorielOutil[];
  logos: PoseLogoOutil[];
  /** Prise floutée de chaque pose de l'étape numérotée (C11-C2), dans l'ordre du temps. */
  fenetresEtapes: FenetreFondFlou[];
}

/** Le rythme complet (poses de la table, logos d'outils et étapes) : éteint ou sans voix, trois listes vides. Ne lève jamais. */
export function rythmeTutorielOutil(d: DemandePosesTutorielOutil): ResultatRythmeTutorielOutil {
  const poses = posesRythmeTutorielOutil(d);
  return { poses, logos: logosOutilsTutorielOutil(d), fenetresEtapes: fenetresEtapesTutorielOutil(poses) };
}
