/**
 * « DISCUTER AVEC MON MONTEUR » ET PARCOURS FACE CAMÉRA (plan facecam v4, lot D ; précision du 09/10). Serveur seulement.
 *
 * Le fil remplace « Une remarque ici » et « Vos demandes » sur « Votre vidéo » (format facecam). Chaque message :
 *  1. lit l'état de la version courante (`entrees.facecam` + `entrees.facecamMonteur`) et la transcription (R2) ;
 *  2. lance UN tour de l'agent monteur (module pur `moteurs/montage-facecam/monteur`) : un appel Claude par le chemin
 *     de dépense existant (`executerRolePourVideo` : plafond de la vidéo, limite du mois, réservation, coût réel), ou
 *     la VERSION SIMPLE sans aucun appel quand le plafond du mois est atteint ;
 *  3. dépose le code des cartes sur mesure sur R2 (le document Video ne garde que la clé) ;
 *  4. crée une NOUVELLE VERSION (`lancerRetouche` avec les entrées mises à jour, `parentVersionId`) : l'ancienne reste
 *     visible pendant le recalcul et accessible ensuite (« Revenir à la version d'avant ») ;
 *  5. s'applique SANS confirmation (format sans prix : aucun montant n'est montré).
 * Rien n'est effacé : le fil, les consignes annulées et les versions restent.
 */
import "server-only";
import { gunzipSync, gzipSync } from "node:zlib";
import { optionsPayantesDemandees } from "@/briques/options-payantes/monteur";
import type { VueCarteConfirmation } from "@/briques/options-payantes/carte";
import { MODELE_SCENE } from "@/domaine/scene-inventee";
import { heurePrete } from "@/domaine/facecam-parcours";
import { dimensionsSource, priseDe } from "@/moteurs/montage-facecam/chaine";
import { tailleMaxPermise, type PisteVisage } from "@/briques/realisation";
import { carteDepuisTextesTous, CONVENTION_TEXTES_TOUS, type IdModeleMotionTous } from "@/briques/motion";
import { ajustementsAuMontage, carteAvecTextes, cartesAutoDeLaVideo, garderMarqueurs, idCarteAuto, sansMarqueurs, type AjustementCarteAuto, type CarteAutoVue } from "@/moteurs/montage-facecam/cartes-video";
export { lireInstant } from "@/moteurs/montage-facecam/cartes-video";
import { cartesDesPassages } from "@/moteurs/montage-facecam/raccords";
import { avecRelectureDemandee, sansRelectureDemandee } from "@/moteurs/montage-facecam/relecture-deux-passes";
import { entreesPourLogos, ordreVersion, type OrdreVersion } from "@/moteurs/montage-facecam/monteur/ordres-version";
import { ordreImage, carteDeLImage, type OrdreImage } from "@/moteurs/montage-facecam/monteur/image-internet";
import { marqueAnimation } from "@/moteurs/montage-facecam/animation";
import { ordreScene } from "@/moteurs/montage-facecam/monteur/ordres-scene";
import { animationsVues, lireOrdreAnimation } from "@/moteurs/montage-facecam/monteur/ordres-animation";
import { appliquerRetouches, lireRetouches, type RetoucheAnimation } from "@/moteurs/montage-facecam/animation-retouches";
import { lireBlocAnimation, type PlaquetteAncree } from "@/domaine/facecam-animation";
import type { Ouverture } from "@/moteurs/montage-facecam/ouverture";
import { lireReprise } from "@/moteurs/montage-facecam/retouche";
import { cibleDuMontage, lireLook, lookAGarder, lookAValider, lookMesure, type LookWill, type MesuresLook } from "@/moteurs/montage-facecam/look";
import { EtatFacecam, lireEntreesFacecam, type CranImage, type ImageFacecam, type OuvertureFacecam } from "@/domaine/facecam";
import type { Id, MotHorodate, StatutVersion, CommandeFabrication, Video } from "@/domaine/types";
import { phraseCout } from "@/domaine/phrase-cout";
import { entreesAvecFormats, formatsDemandes, lireFormatsFacecam, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { styleDeLaCommande } from "@/domaine/facecam-style";
import { niveauDeLaCommande } from "@/domaine/facecam-style/niveau-animation";
import { ambianceConseillee, ambianceDeLut, lutPourAmbiance, type Ambiance } from "@/domaine/ambiance-image";
import { appliquerReglages, CHAMPS, CLES_GESTE, CRANS_VOLUME, lireGesteStyle, lireReglages, phraseReglages, seulement, type CleReglage, type ReglagesEcran } from "@/domaine/reglages-facecam-ecran";
import { garderDansLeStyle, ouvertureDesReglages, peutGarderLeTeint } from "./style-facecam";
import { usdVersEur } from "@/lib/montants";
import { nouvelId } from "@/lib/ids";
import {
  annulerConsigne,
  cartesAutoActives,
  coupesActives,
  estCarteAutoActive,
  effetDuPassage,
  exemplesDemandes,
  exemplesEffets,
  horloge,
  reponseInterdit,
  trierDemande,
  monteeVersPrise,
  motsPourMonteur,
  priseVersMontee,
  lireReglagesMonteur,
  piloterMonteur,
  recalerPassages,
  reessayerEffet,
  roleMonteurFacecam,
  roleRelectureDeuxPasses,
  roleRelectureFacecam,
  resumerCoupes,
  type CodeCarte,
  type EtatMonteur,
  type MessageFil,
  type PassageMonteur,
  type ReglagesMonteur,
  type SortieRelecture,
  couvertureSansTexte,
  codesInternes,
  demandeRenommage,
  type CouvertureMonteur,
} from "@/moteurs/montage-facecam/monteur";
import { depots, ecrireParametre, ErreurStudio, fournisseur, journaliser, lireParametre, maintenant } from "./_commun";
import { exigerSession } from "./auth";
import { coutReelVideo, reglerSeuilAlerte, seuilAlerteCentimes } from "./cout-reel-video";
import { listerLogos } from "./logos-outils";
import { chercherImages, imagesAcceptees, PREFIXE_IMAGE } from "./images-internet";
import { executerRolePourVideo } from "./depense-claude-video";
import { imagesPermises, modeImagesClaude } from "@/briques/regardeur/porte-visage";
import type { LectureRegard } from "@/briques/regardeur/types";
import { lancerRetouche } from "./fabrication";
import { roleRegle, surveillerCout } from "./modele-facecam";
import { lireReglageFacecam, ecrireReglageFacecam } from "./reglages-facecam";
import { AVIS_IMAGE_PLATE, AVIS_LOG } from "@/domaine/avant-de-filmer";
import { origineDuBudget } from "./mode-budget";
import { plafondClaudeDuMoisAtteint } from "./plafond-claude";
import { choisirMiniature, choisirVersion, renommerVideo } from "./videos";
import { appliquerDemandeFormats, arreterFormatsRepris, changerFormatsFacecam, comprendreDemandeFormats, reprendreFormatsEnCours, vueFormatsFacecam, type VueFormatsFacecam } from "./formats-facecam";
import { decouperDemande, morceauxEt } from "@/moteurs/montage-facecam/monteur/regles-simples";
import { corrigerMots, sousTitresMaisonDe } from "@/moteurs/montage-facecam/habillage";
import { appliquerHabillages, ordresSimples, reponseDirecte, separerPourToutes, type ContexteHabillages } from "@/moteurs/montage-facecam/monteur/ordres-habillage";
import { demandeGenerale } from "@/moteurs/montage-facecam/monteur/apprentissage";
import { roleMonteurHabillage, roleMonteurHabillageMontage, roleMonteurMontage } from "@/moteurs/montage-facecam/monteur/role";
import { lireJoursGarde } from "@/domaine/garde-prise";
import { demandeDePriseAuChat } from "./garde-prise-facecam";
import { choisirOuverture, proposerOuvertures } from "./ouverture-facecam";
import { ordresMontage, ordreTemoin, type OrdreMontage } from "@/moteurs/montage-facecam/monteur/ordres-montage";
import { separerQuestion, repondre, type DonneesReponse } from "@/moteurs/montage-facecam/monteur/questions-montage";
import { appliquerMontage } from "@/moteurs/montage-facecam/monteur/coupes-et-plans";
import { DISPONIBILITE_MONTAGE } from "@/moteurs/montage-facecam/monteur/disponibilite";
import { appliquerExpliquer, ordresExpliquer } from "@/moteurs/montage-facecam/monteur/expliquer";
import { ordreMot } from "@/moteurs/montage-facecam/monteur/ordres-mots";
import type { OperationMontage } from "@/moteurs/montage-facecam/monteur/operations";
import type { CarteExpliquer } from "@/briques/motion/expliquer";
import { finPriseDepuisMontee } from "@/moteurs/montage-facecam/monteur/deplacement";
import { aLancer, lignesDe, retirerLigne, type ChangementEntrees, type Proposition, type SuiteProposition } from "@/domaine/proposition-monteur";
import { reponseSansEquivalent } from "@/domaine/un-seul-chat-facecam";
import { constatsDeLaPrise } from "@/domaine/facecam-constats";
import { raisonDeRefus } from "@/domaine/version-choisissable";
import { capacitesDisponibles } from "./capacites-conteneurs";
import { annulerTravail } from "./travaux";
import { sousVerrouVideo } from "./fabrication";
import { ajouterMot, retirerMot } from "./vos-mots";
import { unSeulChatFacecam } from "@/services/retouche-chat/pont-monteur";
import { vueBilan, type VueBilan } from "@/domaine/bilan-facecam";
import type { CompteRendu } from "@/domaine/compte-rendu-montage";
import { compteRenduDeLaVersion } from "./compte-rendu-montage";
import { consignesDesRemarques, manquantes, type RemarqueFacecam } from "@/domaine/remarques-facecam";
import { appliquerOperations, tracerMontage, mettreDeCote, oublierDeCote } from "@/moteurs/montage-facecam/monteur/appliquer";
import type { DependancesMonteur } from "@/moteurs/montage-facecam/monteur/agent";
import type { PlanCamera } from "@/briques/realisation";
import type { ModeleCarte, OperationFacecam } from "@/moteurs/montage-facecam/monteur/operations";

/* ------------------------------------------------------------------ */
/* Fil de discussion                                                   */
/* ------------------------------------------------------------------ */

export interface EchangeMonteur {
  /** D-24c : « avant / après » demandé au chat. */
  voir?: "avant-apres";
  id: Id;
  le: string;
  de: "will" | "monteur";
  texte: string;
  /** Message de Will dicté au micro (affiché avec un petit micro). */
  dicte?: boolean;
  /** Réponse du monteur : version créée, ce qui a été fait, état à montrer. */
  versionId?: Id;
  travailId?: Id;
  resumes?: { consigneId: string; resume: string; comprise: boolean }[];
  etat?: EtatFacecam;
  versionSimple?: boolean;
  /** Cartes sur mesure posées par cet échange (« Garder ce modèle »). */
  cartes?: { passageId: string; contenuCle: string; description: string }[];
  /** Lot J : option payante demandée, à confirmer (la carte « Option payante — environ X € … »). */
  confirmation?: VueCarteConfirmation;
  /** D-25 : « voici ce que j'ai compris », en attente de « Lancer ». */
  proposition?: Proposition;
  /** Ce qu'il faut pour lancer : rangé sous la proposition en attente, jamais envoyé à l'écran. */
  suite?: SuiteProposition;
  /** Ce qui attend un « oui » au message SUIVANT. Jamais envoyé à l'écran. */
  aGarder?: AGarder;
  /** Ce qu'un « oui » vient de faire retenir (pour « oublie cette règle »). Jamais envoyé à l'écran. */
  retenu?: "style" | "habitude";
}

type AGarder = { sorte: "style"; question: "pour-toutes" | "retiens"; champs: CleReglage[]; valeurs: ReglagesEcran; numeroLu: number } | { sorte: "habitude"; question: "retiens"; texte: string };

export const ID_FORMAT_FACECAM = "facecam";

const CLE_FIL = (videoId: Id) => `facecam.fil.${videoId}`;
const filEntier = (videoId: Id) => lireParametre<EchangeMonteur[]>(CLE_FIL(videoId), []);
const sansSuite = ({ suite, aGarder, retenu, ...e }: EchangeMonteur): EchangeMonteur => {
  void [suite, aGarder, retenu];
  return e;
};
/** Comme `sansSuite`, mais ce qui attend un « oui » reste rangé. */
const sansLaSuite = ({ suite, ...e }: EchangeMonteur): EchangeMonteur => (suite ? e : { ...e });

/** Le fil reste petit dans la table chargée en mémoire : 120 messages au plus (les plus récents). */
export const FIL_MAX = 120;

export async function filMonteur(videoId: Id): Promise<EchangeMonteur[]> {
  return (await filEntier(videoId)).map(sansSuite);
}

async function ajouterAuFil(videoId: Id, ...echanges: EchangeMonteur[]): Promise<void> {
  // D-25 : une nouvelle proposition remplace celle qui attendait (une seule `suite` gardée, le fil reste petit).
  const nouvelle = echanges.some((e) => e.proposition);
  const avant = (await filEntier(videoId)).map((e) => (nouvelle && e.proposition?.etat === "prete" ? sansLaSuite({ ...e, proposition: { ...e.proposition, etat: "remplacee" as const } }) : e));
  await ecrireParametre(CLE_FIL(videoId), [...avant, ...echanges].slice(-FIL_MAX));
}

/* ------------------------------------------------------------------ */
/* Stockage des données lourdes (json.gz sur R2)                       */
/* ------------------------------------------------------------------ */

/* Repli en mémoire quand le stockage n'a pas d'adresses signées (simulation, essais). */
const cleMemoire = Symbol.for("studio-axion-ia.facecam-json");
type AvecMemoire = typeof globalThis & { [cleMemoire]?: Map<string, Uint8Array> };
const memoire = () => ((globalThis as AvecMemoire)[cleMemoire] ??= new Map());

/** Délais des échanges avec le stockage : une connexion pendue ne doit pas geler la face caméra. */
const DELAI_DEPOT_JSON_MS = 2 * 60_000;
const DELAI_LECTURE_JSON_MS = 2 * 60_000;

export async function deposerJsonGz(cle: string, objet: unknown): Promise<void> {
  const octets = gzipSync(Buffer.from(JSON.stringify(objet)));
  const s = await fournisseur("stockage");
  if (!s.urlDepotDuree) {
    memoire().set(cle, octets);
    return;
  }
  const url = await s.urlDepotDuree(cle, 600, "application/gzip");
  let r: Response;
  try {
    r = await fetch(url, { method: "PUT", body: new Uint8Array(octets), headers: { "content-type": "application/gzip" }, signal: AbortSignal.timeout(DELAI_DEPOT_JSON_MS) });
  } catch {
    throw new ErreurStudio("DEPOT_IMPOSSIBLE", "Le stockage ne répond pas. Réessayez dans un instant.");
  }
  if (!r.ok) throw new ErreurStudio("DEPOT_IMPOSSIBLE", "Le stockage n'a pas accepté l'animation. Réessayez dans un instant.");
}

export async function lireJsonGz<T>(cle: string): Promise<T | null> {
  const enMemoire = memoire().get(cle);
  if (enMemoire) return JSON.parse(gunzipSync(enMemoire).toString("utf8")) as T;
  const s = await fournisseur("stockage");
  if (!s.urlLectureDuree) return null;
  try {
    const r = await fetch(await s.urlLectureDuree(cle, 600), { signal: AbortSignal.timeout(DELAI_LECTURE_JSON_MS) });
    if (!r.ok) return null;
    const brut = Buffer.from(await r.arrayBuffer());
    const texte = brut[0] === 0x1f && brut[1] === 0x8b ? gunzipSync(brut).toString("utf8") : brut.toString("utf8");
    return JSON.parse(texte) as T;
  } catch {
    return null;
  }
}

/** Transcription au mot de la prise (clé posée par la chaîne vidéo, lot B). Absente : liste vide. */
async function transcription(cle: string | undefined): Promise<MotHorodate[]> {
  if (!cle) return [];
  const brut = await lireJsonGz<MotHorodate[] | { mots?: MotHorodate[] }>(cle);
  const mots = Array.isArray(brut) ? brut : (brut?.mots ?? []);
  return mots.filter((m) => typeof m?.mot === "string" && Number.isFinite(m.debutSec) && Number.isFinite(m.finSec));
}

/** Lot G : mots de la prise d'origine (transcription sur R2) et sa durée, pour convertir une correction en opérations. */
export async function motsDeLaPrise(entrees: Record<string, unknown>): Promise<{ mots: MotHorodate[]; dureePriseSec: number }> {
  const facecam = lireEntreesFacecam(entrees);
  const mots = await transcription(facecam.transcriptionCle);
  return { mots, dureePriseSec: mots.length ? mots[mots.length - 1].finSec : Math.max(0, ...facecam.coupes.auto.map((c) => c.finSec)) };
}

/* ------------------------------------------------------------------ */
/* Plafond, habitudes, look, animations                                */
/* ------------------------------------------------------------------ */

export interface HabitudeMonteur {
  id: Id;
  texte: string;
  le: string;
  /** X-34 : une règle refusée (`texte` est alors son identifiant). Jamais montrée au monteur. */
  refusee?: true;
}
const CLE_HABITUDES = "facecam.habitudes";

/** « Mes habitudes » (Réglages) : les demandes « Appliquer aux prochaines vidéos ». */
const HABITUDES_MAX = 50;
const toutesLesHabitudes = () => lireParametre<HabitudeMonteur[]>(CLE_HABITUDES, []);

/** Les habitudes ACCEPTÉES : tout ce qui est lu par le monteur passe par ici. */
export async function listerHabitudes(): Promise<HabitudeMonteur[]> {
  return (await toutesLesHabitudes()).filter((h) => !h.refusee);
}

/** 50 acceptées et 50 refusées, comptées à part : des refus n'effacent jamais une habitude. */
async function ecrireHabitudes(liste: HabitudeMonteur[]): Promise<void> {
  const garder = new Set([...liste.filter((h) => !h.refusee).slice(-HABITUDES_MAX), ...liste.filter((h) => h.refusee).slice(-HABITUDES_MAX)]);
  await ecrireReglageFacecam(CLE_HABITUDES, liste.filter((h) => garder.has(h)));
}

export async function listerRefus(): Promise<string[]> {
  return (await toutesLesHabitudes()).filter((h) => h.refusee).map((h) => h.texte);
}

export async function refuserRegle(regleId: string): Promise<void> {
  await exigerSession();
  const liste = await toutesLesHabitudes();
  if (!liste.some((h) => h.refusee && h.texte === regleId)) await ecrireHabitudes([...liste, { id: nouvelId("hab"), texte: regleId, le: maintenant(), refusee: true }]);
}

export async function ajouterHabitude(texte: string): Promise<HabitudeMonteur> {
  await exigerSession();
  const t = texte.trim().slice(0, 300);
  if (!t) throw new ErreurStudio("DEMANDE_VIDE", "Écrivez l'habitude à garder.");
  const h: HabitudeMonteur = { id: nouvelId("hab"), texte: t, le: maintenant() };
  const liste = await listerHabitudes();
  if (liste.some((x) => x.texte.toLowerCase() === t.toLowerCase())) return liste.find((x) => x.texte.toLowerCase() === t.toLowerCase())!;
  await ecrireHabitudes([...(await toutesLesHabitudes()), h]);
  return h;
}

export async function retirerHabitude(id: Id): Promise<void> {
  await exigerSession();
  await ecrireReglageFacecam(CLE_HABITUDES, (await toutesLesHabitudes()).filter((h) => h.id !== id));
}

/**
 * Look Will gardé (« Garder pour les prochaines vidéos ») : crans, teinte et référence mesurée (peau, mur) appliqués à
 * toutes les vidéos suivantes (V6 P0 n° 4 : `moteurs/montage-facecam/look.ts`).
 */
export type LookGarde = LookWill;
const CLE_LOOK = "facecam.look";

export async function lookGarde(): Promise<LookGarde | null> {
  return lireLook(await lireParametre<unknown>(CLE_LOOK, null));
}

/**
 * Fin de fabrication d'une version face caméra : si c'est la version gardée « pour les prochaines vidéos », la peau et
 * le mur mesurés par la passe image deviennent la référence du look. Rend vrai si la référence a été écrite.
 */
export async function memoriserMesureLook(versionId: Id, projetMontage: Record<string, unknown> | undefined): Promise<boolean> {
  const suivant = lookMesure(await lookGarde(), versionId, (projetMontage as { lookMesure?: MesuresLook } | undefined)?.lookMesure, maintenant());
  if (!suivant) return false;
  await ecrireReglageFacecam(CLE_LOOK, suivant);
  return true;
}

/** « Mes animations » (Bibliothèque) : index léger ; le code HTML / CSS / GSAP reste sur R2. */
export interface AnimationGardee {
  id: Id;
  nom: string;
  description: string;
  contenuCle: string;
  le: string;
  videoId?: Id;
}
const CLE_ANIMATIONS = "motion.animations-gardees";

export async function listerAnimations(): Promise<AnimationGardee[]> {
  return lireParametre<AnimationGardee[]>(CLE_ANIMATIONS, []);
}

/** « Garder ce modèle » : une carte sur mesure réussie devient réutilisable dans toutes les vidéos et tous les formats. */
export async function garderAnimation(videoId: Id, contenuCle: string, description: string): Promise<AnimationGardee> {
  await exigerSession();
  const liste = await listerAnimations();
  const deja = liste.find((a) => a.contenuCle === contenuCle);
  if (deja) return deja;
  const a: AnimationGardee = { id: nouvelId("anim"), nom: nomCourt(description), description: description.slice(0, 200), contenuCle, le: maintenant(), videoId };
  await ecrireParametre(CLE_ANIMATIONS, [...liste, a]);
  await journaliser("bibliotheque", `Animation gardée : « ${a.nom} »`, { type: "video", id: videoId });
  return a;
}

export async function renommerAnimation(id: Id, nom: string): Promise<void> {
  await exigerSession();
  const n = nom.trim().slice(0, 60);
  if (!n) throw new ErreurStudio("NOM_VIDE", "Donnez un nom à l'animation.");
  await ecrireParametre(CLE_ANIMATIONS, (await listerAnimations()).map((a) => (a.id === id ? { ...a, nom: n } : a)));
}

export async function retirerAnimation(id: Id): Promise<void> {
  await exigerSession();
  await ecrireParametre(CLE_ANIMATIONS, (await listerAnimations()).filter((a) => a.id !== id));
}

function nomCourt(description: string): string {
  const d = description.replace(/^[a-zA-Z]+ : /, "").trim();
  const mots = d.split(/\s+/).slice(0, 6).join(" ");
  return (mots.charAt(0).toUpperCase() + mots.slice(1)).replace(/[.,;:]$/, "") || "Animation";
}

/* ------------------------------------------------------------------ */
/* Version courante                                                    */
/* ------------------------------------------------------------------ */

/**
 * Version sur laquelle le monteur travaille. Vérif V1 (10/10) : quand une version demandée au monteur est encore en
 * fabrication, le message suivant repart d'ELLE (et non de la version choisie) : sinon, deux messages envoyés pendant
 * le recalcul donnaient une version où le premier changement était perdu.
 */
async function versionCourante(videoId: Id) {
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  const choisie = video?.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (!video || !choisie) throw new ErreurStudio("INTROUVABLE", "Aucune version de cette vidéo.");
  if (choisie.commande.formatId !== ID_FORMAT_FACECAM) throw new ErreurStudio("FORMAT", "Le monteur ne travaille que sur les vidéos face caméra.");
  const enCours = (await d.versions.lister((v) => v.videoId === videoId && v.statut === "en_fabrication" && v.numero > choisie.numero && v.commande.formatId === ID_FORMAT_FACECAM)).sort((a, b) => b.numero - a.numero);
  for (const v of enCours) {
    const t = v.travailId ? await d.travaux.obtenir(v.travailId) : null;
    if (t && (t.statut === "en_cours" || t.statut === "en_file")) return { video, courante: v, choisie };
  }
  return { video, courante: choisie, choisie };
}

function etatDe(entrees: Record<string, unknown>): EtatMonteur {
  return { facecam: lireEntreesFacecam(entrees), reglages: lireReglagesMonteur(entrees) };
}

function entreesAvec(entrees: Record<string, unknown>, etat: EtatMonteur): Record<string, unknown> {
  return { ...entrees, facecam: etat.facecam, facecamMonteur: etat.reglages satisfies ReglagesMonteur };
}

/** Nouvelle version avec ces entrées (une retouche, sans confirmation : format sans prix). */
async function nouvelleVersion(videoId: Id, entrees: Record<string, unknown>, consigne: string, change: { styles?: CommandeFabrication["styles"]; dosageMotion?: CommandeFabrication["dosageMotion"]; formats?: RatioFacecam[]; relire?: true } = {}): Promise<{ travailId: Id; versionId?: Id; pretVers?: string; formatsRepris?: string[] }> {
  // Un format ajouté en cours de fabrication est refait par la nouvelle version (constat prod 10/10).
  const repris = await reprendreFormatsEnCours(videoId, entrees);
  // Format sans prix : l'accord est donné d'office côté serveur (lot A), aucune confirmation n'est demandée.
  const { formats, relire, ...choix } = change;
  // D-24c : la relecture demandée ne vaut que pour SA version ; toute autre demande ôte la marque.
  if (!relire) repris.entrees = sansRelectureDemandee(repris.entrees);
  // Style et animations : ceux de la version sur laquelle on travaille (même encore en fabrication), sauf choix explicite.
  const { styles, dosageMotion } = (await versionCourante(videoId)).courante.commande;
  const commande = { ...choix, styles: choix.styles ?? styles, dosageMotion: choix.dosageMotion ?? dosageMotion };
  // Formats choisis (D-20a) : ils remplacent ceux repris, y compris un format retiré pendant qu'il se fabriquait.
  const r = await lancerRetouche(videoId, [], consigne, { ...commande, ...(relire ? { relecture: true as const } : {}), entrees: formats ? entreesAvecFormats(repris.entrees, formats) : repris.entrees });
  await arreterFormatsRepris(repris.travaux);
  const travail = await depots().travaux.obtenir(r.travailId);
  // Lot G : temps estimé en clair (seules les étapes touchées sont refaites) : « Prête vers 14 h 35 ».
  const pretVers = heurePrete(travail?.finEstimee) ?? undefined;
  return { travailId: r.travailId, versionId: travail?.versionId, ...(pretVers ? { pretVers } : {}), ...(repris.noms.length ? { formatsRepris: repris.noms } : {}) };
}

/**
 * Vérif V1 : la nouvelle version, ou la raison pour laquelle elle n'a pas pu partir (crédit, retouche indisponible…) :
 * le message et la raison restent dans le fil, rien n'est perdu ; Will peut renvoyer sa demande.
 */
async function nouvelleVersionOuRefus(videoId: Id, entrees: Record<string, unknown>, consigne: string, change: Parameters<typeof nouvelleVersion>[3] = {}): Promise<{ travailId?: Id; versionId?: Id; pretVers?: string; formatsRepris?: string[]; refus?: string }> {
  try {
    return await nouvelleVersion(videoId, entrees, consigne, change);
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return { refus: `Je n'ai pas pu lancer la nouvelle version : ${e.message} Votre demande est gardée ici ; renvoyez-la quand c'est réglé.` };
  }
}

/* ------------------------------------------------------------------ */
/* Réglages simples (D-20a)                                            */
/* ------------------------------------------------------------------ */

async function etatReglages(videoId: Id) {
  const video = await depots().videos.obtenir(videoId);
  if (!video || video.corbeilleLe || video.statut === "archivee") throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");
  return versionCourante(videoId);
}

/** D-20c : une couleur ou une fluidité qui ne correspond à aucun choix de l'écran n'est pas donnée. */
export async function valeursDeLaVersion(video: Video, commande: CommandeFabrication): Promise<ReglagesEcran> {
  return valeursDe(video, commande);
}

function valeursDe(video: Video, commande: CommandeFabrication): ReglagesEcran {
  const style = styleDeLaCommande(commande);
  // La couleur vue à l'image, pas seulement celle du style ; étalonnage coupé : aucune.
  const ambiance = commande.styles?.lut === null ? null : ambianceDeLut(commande.styles?.lut?.id ?? style.couleurs.lutId);
  const volume = CRANS_VOLUME.find((c) => c === style.bruitages.volume);
  return {
    lumiereStable: style.visage.stabiliserLumiere,
    // Sans leur interrupteur, les dents de la vidéo ne sont pas celles du style : aucune valeur à dire.
    ...(style.visage.dentsActives === true ? { dents: style.visage.dents } : {}),
    montrerVisage: style.visage.demanderValidation,
    ...(volume !== undefined ? { volumeBruitages: volume } : {}),
    rythmePlans: style.plans.plusieurs ? style.plans.densite : "un-seul",
    ...(ambiance && ambiance !== "avancee" ? { look: ambiance } : {}),
    ...(style.sortie.cadence !== undefined ? { cadence: style.sortie.cadence } : {}),
    niveauAnimation: niveauDeLaCommande(commande),
    retouche: style.visage.retouche,
    placeSousTitres: style.sousTitres.position,
    formats: formatsDemandes(lireFormatsFacecam(commande.entrees).ratios, video.ratios),
    rythmeCoupes: style.coupes.rythmeCoupes,
    profilSon: style.son.profilSon,
  };
}

/** Les choix faits pour la dernière autre vidéo face caméra (champs d'origine « video »). */
async function derniersChoix(videoId: Id): Promise<ReglagesEcran> {
  const d = depots();
  const autres = await d.videos.lister((v) => v.id !== videoId && v.formatId === ID_FORMAT_FACECAM && !v.corbeilleLe && !!v.versionChoisieId);
  const derniere = autres.sort((a, b) => b.creeLe.localeCompare(a.creeLe))[0];
  const version = derniere ? await d.versions.obtenir(derniere.versionChoisieId!) : null;
  if (!derniere || !version) return {};
  const valeurs = valeursDe(derniere, version.commande);
  const origine = version.commande.styles?.styleOrigine ?? {};
  return Object.fromEntries(CHAMPS.flatMap((c) => (origine[c.chemin] === "video" && c.cle in valeurs ? [[c.cle, valeurs[c.cle as keyof ReglagesEcran]]] : [])));
}

export async function vueReglagesVideo(videoId: Id): Promise<{ valeurs: ReglagesEcran; ouverts: CleReglage[]; derniers: ReglagesEcran; possible: boolean; conseilAmbiance?: Ambiance; teintDisponible?: true }> {
  await exigerSession();
  const { video, courante, choisie } = await etatReglages(videoId);
  const { courant, ouverts } = await ouvertureDesReglages();
  const teint = teintMesure(choisie) && (await peutGarderLeTeint());
  // D-20c : le conseil vient du mur déjà mesuré avec la version ; c'est une pastille, jamais un choix.
  const murLab = (courante.projetMontage as { lookMesure?: MesuresLook } | undefined)?.lookMesure?.murLab;
  const conseil = ambianceConseillee({ murLab });
  // « Me montrer le visage » est une préférence : elle se lit dans le style d'aujourd'hui, pas dans la vidéo.
  const valeurs = { ...valeursDe(video, courante.commande), montrerVisage: courant.visage.demanderValidation };
  return { valeurs, ouverts, derniers: await derniersChoix(videoId), possible: courante.statut === "prete" || courante.statut === "en_fabrication", ...(conseil ? { conseilAmbiance: conseil } : {}), ...(teint ? { teintDisponible: true as const } : {}) };
}

/** D-20d : la cible de teint lue sur la vidéo montée (`null` sans mesure : jamais de valeur par défaut). */
function teintMesure(version: { projetMontage?: unknown }) {
  return cibleDuMontage((lireReprise(version.projetMontage as never)?.travaux.cadrage?.resultat as { controles?: Parameters<typeof cibleDuMontage>[0] } | undefined)?.controles);
}

/* Un appel à la fois par vidéo : deux appels ensemble lisent sinon la même version, et le second efface le premier.
   (Pas `sousVerrouVideo` : `lancerRetouche` le prend déjà.) */
const reglagesEnCours = new Map<Id, Promise<unknown>>();
function unReglageALaFois<T>(videoId: Id, f: () => Promise<T>): Promise<T> {
  const suite = (reglagesEnCours.get(videoId) ?? Promise.resolve()).catch(() => undefined).then(f);
  reglagesEnCours.set(videoId, suite);
  const fin = () => {
    if (reglagesEnCours.get(videoId) === suite) reglagesEnCours.delete(videoId);
  };
  void suite.then(fin, fin);
  return suite;
}

type StyleGarde = { numero: number; phrase: string };
type Reglee = { rien: true } | { travailId?: Id; versionId?: Id; pretVers?: string; phrase: string; style?: StyleGarde };

/**
 * « Appliquer » : les seuls champs changés, en UNE nouvelle version au plus. Un champ faux : rien n'est appliqué.
 * D-20d : un geste sur « mon style » passe AVANT la version ; seul, il n'en fait aucune.
 */
export async function reglerVideoFacecam(videoId: Id, changements: unknown): Promise<Reglee> {
  await exigerSession();
  return unReglageALaFois(videoId, () => regler(videoId, changements));
}

/** Le début d'un réglage : lecture, champs ouverts, ce qui change. N'écrit rien. `courante` : la version de départ. */
async function lireChangements(videoId: Id, changements: unknown) {
  const { video, courante, choisie } = await etatReglages(videoId);
  const { valeurs, erreurs } = lireReglages(changements);
  const ouverture = await ouvertureDesReglages();
  const { ouverts } = ouverture;
  const { courant } = ouverture;
  const { geste, erreur: erreurGeste } = lireGesteStyle(changements);
  for (const cle of Object.keys(valeurs) as CleReglage[]) if (!ouverts.includes(cle)) erreurs[cle] = "Pas encore possible.";
  const inconnus = changements && typeof changements === "object" ? Object.keys(changements).filter((k) => !CHAMPS.some((c) => c.cle === k) && !(CLES_GESTE as readonly string[]).includes(k)) : [];
  const refus = [...CHAMPS.flatMap((c) => (erreurs[c.cle] ? [`${c.libelle} : ${erreurs[c.cle]}`] : [])), ...(inconnus.length ? ["Réglage inconnu."] : []), ...(erreurGeste ? [erreurGeste] : [])];
  if (refus.length) throw new ErreurStudio("REGLAGES_INVALIDES", refus.join(" "));

  const actuelles = { ...valeursDe(video, courante.commande), montrerVisage: courant.visage.demanderValidation };
  const changes = Object.fromEntries(Object.entries(valeurs).filter(([cle, v]) => JSON.stringify(v) !== JSON.stringify(actuelles[cle as keyof ReglagesEcran]))) as ReglagesEcran;
  // « Me montrer le visage » ne change pas l'image : il ne compte pas pour une version.
  const cles = Object.keys(changes).filter((k) => k !== "montrerVisage");
  const montrer = changes.montrerVisage;
  const { look, cadence } = changes;
  if (!cles.length && !geste && montrer === undefined) return { rien: true as const };

  // D-20c : la couleur est vérifiée avant tout ; archivée, supprimée ou étalonnage coupé : rien n'est appliqué.
  const couleur = look && look !== "aucune" ? await depots().elements.obtenir(lutPourAmbiance(look)) : undefined;
  if (look && courante.commande.styles.lut === null) throw new ErreurStudio("REGLAGES_INVALIDES", "Couleurs : Pas encore possible.");
  if (look && look !== "aucune" && (!couleur || couleur.type !== "lut" || couleur.archiveLe)) throw new ErreurStudio("REGLAGES_INVALIDES", "Couleurs : Cette couleur n'est plus disponible.");
  // Ce que le choix coûte en temps est dit avec lui, hors de la consigne (qui ne dit que les valeurs).
  const valeursDites = phraseReglages(seulement(changes, cles as CleReglage[]));
  const nominale = (lireReprise(courante.projetMontage)?.travaux.visages?.resultat as { cadenceNominale?: number } | undefined)?.cadenceNominale;
  const phrase = [
    valeursDites,
    ...(look || cadence ? ["L'image entière est refaite, comptez plusieurs minutes."] : []),
    ...(cadence === 30 && nominale === 25 ? ["Votre film est à 25 : 30 ne le rendra pas plus fluide."] : []),
  ].join(" ");
  return { video, courante, choisie, ouverts, courant, geste, changes, cles, montrer, couleur, valeursDites, phrase };
}

/** Les styles de la nouvelle version : les changements posés, avec le fichier de la couleur choisie. */
function stylesChanges(l: Pick<Exclude<Awaited<ReturnType<typeof lireChangements>>, { rien: true }>, "courante" | "changes" | "couleur">, courant: Parameters<typeof appliquerReglages>[0]["courant"]): CommandeFabrication["styles"] {
  const styles = appliquerReglages({ styles: l.courante.commande.styles, valeurs: l.changes, courant });
  const { couleur } = l;
  if (couleur?.type === "lut" && styles.lut) styles.lut = { ...styles.lut, nom: couleur.nom, valeur: couleur.valeur as NonNullable<typeof styles.lut>["valeur"], fichierId: couleur.fichierId };
  return styles;
}

/**
 * X-22d : ce que l'aperçu doit fabriquer pour ces changements, par le même chemin que « Faire la vidéo ». N'écrit rien :
 * un geste sur « mon style » ou « me montrer le visage » seul ne change pas l'image, c'est « rien ».
 */
export async function preparerReglages(videoId: Id, changements: unknown): Promise<{ rien: true } | { changes: ReglagesEcran; styles: CommandeFabrication["styles"]; entrees: Record<string, unknown>; phrase: string }> {
  await exigerSession();
  const l = await lireChangements(videoId, changements);
  if ("rien" in l || !l.cles.length) return { rien: true };
  const entrees = l.courante.commande.entrees ?? {};
  return { changes: l.changes, styles: stylesChanges(l, l.courant), entrees: l.changes.formats ? entreesAvecFormats(entrees, l.changes.formats) : entrees, phrase: l.phrase };
}

async function regler(videoId: Id, changements: unknown): Promise<Reglee> {
  const l = await lireChangements(videoId, changements);
  if ("rien" in l) return { rien: true };
  const { video, courante, choisie, ouverts, geste, changes, cles, montrer, valeursDites, phrase } = l;
  const { niveauAnimation, formats } = changes;
  let { courant } = l;

  let style: StyleGarde | undefined;
  const garder = geste?.garderPourMesVideos === true;
  if (geste) {
    if (geste.garderCeTeint && !(await peutGarderLeTeint())) throw new ErreurStudio("REGLAGES_INVALIDES", "Ce teint ne peut pas encore être gardé.");
    const origine = courante.commande.styles.styleOrigine ?? {};
    // Gardés : les choix de CETTE vidéo, ceux d'avant et ceux qui partent avec le geste.
    const apres = appliquerReglages({ styles: courante.commande.styles, valeurs: changes, courant });
    const deLaVideo = structuredClone(styleDeLaCommande({ ...courante.commande, styles: apres }));
    if (montrer !== undefined) deLaVideo.visage.demanderValidation = montrer;
    const champs = !garder ? [] : CHAMPS.filter((c) => (c.cle === "montrerVisage" ? montrer !== undefined : ouverts.includes(c.cle) && (c.cle in changes || origine[c.chemin] === "video"))).map((c) => c.cle);
    style = await garderDansLeStyle({ geste, deLaVideo, champs, teint: geste.garderCeTeint ? teintMesure(choisie) : null });
    ({ courant } = await ouvertureDesReglages());
  }
  if (montrer !== undefined && !garder) {
    const deLaVideo = structuredClone(courant);
    deLaVideo.visage.demanderValidation = montrer;
    const ecrit = await garderDansLeStyle({ geste: { garderPourMesVideos: true, numeroLu: courant.numero }, deLaVideo, champs: ["montrerVisage"], teint: null });
    style ??= ecrit;
    ({ courant } = await ouvertureDesReglages());
  }
  if (!cles.length) return { phrase: style?.phrase ?? phrase, ...(style ? { style } : {}) };

  // Seuls les formats : le chemin existant, qui ne fabrique que ce qui manque.
  if (cles.length === 1 && formats) {
    const { travaux } = await changerFormatsFacecam(videoId, formats);
    const travailId = travaux[0] ?? (courante.statut === "en_fabrication" ? courante.travailId : undefined);
    return { ...(travailId ? { travailId } : {}), phrase, ...(style ? { style } : {}) };
  }

  const styles = stylesChanges(l, courant);
  // Pendant une fabrication, la consigne dit aussi d'où l'on part : revenir à un choix d'avant n'est pas un double clic.
  const consigne = courante.id === choisie.id ? valeursDites : `${valeursDites} (après la version ${courante.numero})`;
  const r = await nouvelleVersion(videoId, courante.commande.entrees ?? {}, consigne, {
    styles,
    ...(niveauAnimation ? { dosageMotion: { cran: niveauAnimation, choisiPar: "video" as const } } : {}),
    ...(formats ? { formats } : {}),
  });
  if (niveauAnimation || formats) {
    await depots().videos.modifier(videoId, { ...(niveauAnimation ? { styles: { ...video.styles, dosageMotion: niveauAnimation } } : {}), ...(formats ? { ratios: formats } : {}) });
  }
  return { travailId: r.travailId, versionId: r.versionId, ...(r.pretVers ? { pretVers: r.pretVers } : {}), phrase, ...(style ? { style } : {}) };
}

/* ------------------------------------------------------------------ */
/* Gestes de « Votre vidéo »                                           */
/* ------------------------------------------------------------------ */

/**
 * Toute demande comprise qui change l'état du montage fait une version : l'état ENTIER est comparé, hors consignes (leur
 * seule trace ne change rien à la vidéo) et hors traces d'annulation (la même demande redite ne change rien).
 */
export function changementDeMontage(avant: EtatMonteur, apres: EtatMonteur): boolean {
  const sansConsignes = (e: EtatMonteur) => JSON.stringify({ ...e, facecam: { ...e.facecam, consignes: [] }, reglages: { ...e.reglages, traces: [] } });
  return sansConsignes(avant) !== sansConsignes(apres);
}

export interface ReponseFil {
  will: EchangeMonteur;
  monteur: EchangeMonteur;
}

/**
 * Un message du fil (clavier ou micro). S'applique sans confirmation : une nouvelle version part, l'ancienne reste
 * visible pendant le recalcul.
 */
export async function discuterAvecMonteur(videoId: Id, texte: string, options: { dicte?: boolean; garderPourLesProchaines?: boolean; remarques?: readonly RemarqueFacecam[] } = {}): Promise<ReponseFil> {
  await exigerSession();
  if (options.remarques?.length) return remarquesAuMonteur(videoId, options.remarques);
  const allume = async (cle: string) => (await lireReglageFacecam(cle).catch(() => false)) === true;
  // D-25 : réglage allumé, un message trop long est refusé au lieu d'être coupé en silence.
  const confirmation = await allume("facecam.chat.confirmation");
  const signes = texte.trim().length;
  if (confirmation && signes > 1000) throw new ErreurStudio("DEMANDE_TROP_LONGUE", `Votre message fait ${signes.toLocaleString("fr-FR")} signes : 1 000 au plus.`);
  const demande = texte.trim().slice(0, 1000);
  if (!demande) throw new ErreurStudio("DEMANDE_VIDE", "Écrivez ou dictez ce que vous voulez changer.");
  const { video, courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  let etat = etatDe(entrees);
  const fil = await filMonteur(videoId);
  const [mots, plafondAtteint, habitudes, animations] = await Promise.all([transcription(etat.facecam.transcriptionCle), plafondClaudeDuMoisAtteint(origineDuBudget(courante.commande.formatId, courante.commande.origine)), listerHabitudes(), listerAnimations()]);
  const will: EchangeMonteur = { id: nouvelId("fil"), le: maintenant(), de: "will", texte: demande, ...(options.dicte ? { dicte: true } : {}) };
  // D-22, contrôle 1 (groupé, avant tout appel) : les points interdits sont dits et sortent de la demande. Plus rien de
  // permis : réponse immédiate, aucun appel Claude, aucune carte payante. `will.texte`, journal et libellés : `demande`.
  const tri = trierDemande(demande);
  const dits = [...tri.refus, ...tri.ajustes].map(reponseInterdit);
  // D-25 : les réponses aux questions se LISENT, elles ne vont pas sous « Je ne peux pas ».
  const reponses: string[] = [];
  if (tri.permis === null) {
    const monteur: EchangeMonteur = { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: dits.join(" ") };
    await ajouterAuFil(videoId, will, monteur);
    return { will, monteur };
  }
  let demandePermise = tri.permis;
  /** Une réponse faite sans Claude : écrite au fil, après les points interdits. */
  const finir = async (x: IssueLocale): Promise<ReponseFil> => {
    const { proposer, texte: dit, apres, aGarder, retenu, ...reste } = x;
    const proposition: Proposition | undefined = proposer ? { id: nouvelId("prop"), versionDepart: courante.id, message: demande, lignes: lignesDe({ dits, resumes: [], refus: proposer.refus ?? [], demandes: [], ...proposer.lignes }), etat: "prete" } : undefined;
    const monteur: EchangeMonteur = { id: nouvelId("fil"), le: maintenant(), de: "monteur", ...reste, texte: (proposition ? [...reponses, COMPRIS, apres] : [...dits, ...reponses, dit, apres]).filter(Boolean).join(" ") };
    const suite: SuiteProposition | undefined = proposer ? { aDeposer: [], garderPourLesProchaines: false, ...(proposer.etat ? { etatApres: proposer.etat } : {}) } : undefined;
    await ajouterAuFil(videoId, will, { ...monteur, ...(proposition ? { proposition, suite } : {}), ...(aGarder ? { aGarder } : {}), ...(retenu ? { retenu } : {}) });
    return { will, monteur: { ...monteur, ...(proposition ? { proposition } : {}) } };
  };
  // D-23 et X-34 : le « oui » ne vaut qu'en réponse à la DERNIÈRE question du monteur.
  const attendu = OUI.exec(demandePermise)?.[1];
  if (attendu) {
    const aGarder = (await filEntier(videoId)).findLast((m) => m.de === "monteur")?.aGarder;
    if (aGarder && aGarder.question === (/toutes/i.test(attendu) ? "pour-toutes" : "retiens") && (await allume(aGarder.question === "pour-toutes" ? "facecam.chat.ordresHabillage" : "facecam.styleApprend"))) return finir(await garderApresOui(aGarder));
  }
  // X-18b : « garde ma prise » / « efface ma prise ». Durée non réglée : rien. Le chat n'efface jamais.
  if (lireJoursGarde(await lireReglageFacecam("facecam.gardeJours.prises").catch(() => null)) !== null) {
    const prise = await demandeDePriseAuChat(videoId, demandePermise);
    if (prise) return finir({ texte: prise });
  }
  // D-25 : « annule » et « reviens à avant » ne partent plus chez Claude.
  if (confirmation) {
    const o = ordresMontage(demandePermise, { mots: [] });
    if (o?.[0].sorte === "annuler" || o?.[0].sorte === "avant") return finir({ texte: await annulerDepuisLeFil(videoId, o[0].sorte) });
  }
  // X-37 : l'animation témoin. Réglages du chat éteints : la phrase suit son chemin habituel.
  const surTemoin = ordreTemoin(demandePermise);
  if (surTemoin) {
    const texte = await temoinDepuisLeFil(videoId, surTemoin);
    if (texte) return finir({ texte });
  }
  // X-36 : « ajoute le mot … à ma liste ».
  if (await allume("facecam.vosMots")) {
    const m = ordreMot(demandePermise);
    if (m) return finir({ texte: await motDepuisLeFil(m) });
  }
  // D-24 : les questions sont répondues AVANT tout appel ; elles ne changent jamais la vidéo.
  const montageAllume = await allume("facecam.chat.ordresMontage");
  if (montageAllume) {
    const q = separerQuestion(demandePermise);
    if (q.questions.length) {
      const donnees = await donneesReponse(videoId, courante, (await versionCourante(videoId)).choisie);
      reponses.push(...q.questions.map((x) => repondre(x, donnees)));
      demandePermise = q.reste;
      if (!demandePermise) return finir({ texte: "" });
    }
  }
  // X-33 et X-34. Tout éteint : la demande suit son chemin habituel.
  const regle = await regleDepuisLeFil(videoId, courante, fil, demandePermise, montageAllume);
  if (regle) return finir(regle);
  // D-23 : réglage allumé, les demandes simples d'habillage sont faites ici, sans appel Claude (éteint : rien ne change).
  const ordresAllumes = await allume("facecam.chat.ordresHabillage");
  if (ordresAllumes) {
    const h = await habillageDepuisLeFil(video, courante.commande, etat, demandePermise, mots, confirmation, will);
    if (h) return finir(h);
  }
  // D-24 : réglages, versions et coupes dits au chat.
  if (montageAllume) {
    const m = await montageDepuisLeFil(video, courante, etat, demandePermise, mots, confirmation);
    if (m) return finir(m);
  }
  // D-24c : « relis la vidéo », les logos, le seuil et l'avant / après, sans Claude.
  if (montageAllume) {
    const o = ordreVersion(demandePermise);
    const v = o && (await versionDepuisLeFil(courante, o, demande, plafondAtteint, confirmation, videoId));
    if (v) return finir(v);
  }
  // X-25b : les images d'Internet. Réglage éteint : la demande suit son chemin.
  if (await allume("facecam.imagesInternet")) {
    const o = ordreImage(demandePermise, {});
    if (o) return finir(await imageDepuisLeFil(videoId, o, fil));
  }
  // Lot F1 : « fais-moi aussi une version carrée » : le format part tout de suite, sans appel Claude.
  const formats = comprendreDemandeFormats(demandePermise);
  if (formats && confirmation) {
    const voulus = new Set(valeursDe(video, courante.commande).formats);
    formats.ajouter.forEach((r) => voulus.add(r));
    formats.retirer.forEach((r) => voulus.delete(r));
    const reglages: ReglagesEcran = { formats: [...voulus] };
    return finir({ texte: "", proposer: { lignes: { reglages } } });
  }
  if (formats) {
    const f = await appliquerDemandeFormats(videoId, formats);
    const monteur: EchangeMonteur = { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: [...dits, ...reponses, f.reponse].join(" "), ...(f.travailId ? { travailId: f.travailId } : {}) };
    await ajouterAuFil(videoId, will, monteur);
    return { will, monteur };
  }

  // Test en prod du 11/10 : renommer la vidéo (son nom dans le studio) ou retirer un texte que Will voit sur la
  // COUVERTURE seulement : fait tout de suite, sans Claude et sans montage (aucune nouvelle version de la vidéo).
  const couverture = await couvertureDe(video.miniatureChoisieId);
  const direct = await demandeHorsMontage(videoId, demandePermise, { couverture, nomVideo: video.titre, precedentWill: fil.filter((m) => m.de === "will").at(-1)?.texte, textesVideo: textesDeLaVideo(etat, mots) });
  if (direct) {
    const monteur: EchangeMonteur = { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: [...dits, ...reponses, direct].join(" ") };
    await ajouterAuFil(videoId, will, monteur);
    return { will, monteur };
  }

  // X-23 : « montre ma capture en grand », le téléphone, la jauge.
  const explication = await expliquerDepuisLeFil(videoId, courante.commande, etat, demandePermise, mots, fil, confirmation);
  if (explication) return finir(explication);
  // X-43 : ce que l'ancien chat savait faire et pas le monteur.
  if (await unSeulChatFacecam(lireParametre)) {
    const phrase = reponseSansEquivalent(demandePermise, { ouverture: await allume("facecam.ouvertureForte") });
    if (phrase) return finir({ texte: phrase });
  }

  // Lot J : une option payante (décor IA, 3 caméras, ultra réaliste) n'est jamais exécutée sans « Confirmer » : le
  // monteur répond avec la carte de confirmation ; sans réponse, rien n'est fait et la version gratuite reste.
  // Lot K : « plutôt à 0:42 » pendant qu'un effet réaliste attend sa confirmation → la carte est refaite à ce moment.
  // Vérif V1 : une demande à plusieurs points garde ses points gratuits (la carte payante part, le reste est fait), et
  // les sous-titres se corrigent ici, sans Claude (recalque gratuit).
  const separe = separerDemande(demandePermise, ordresAllumes);
  let message = separe.reste;
  const avant: { texte: string; confirmation?: VueCarteConfirmation }[] = [];
  avant.push(...[...dits, ...reponses].map((texte) => ({ texte })));
  const coupesVues = coupesActives(etat.facecam, etat.reglages.coupesDemandees);
  let corrections: ReglagesMonteur["correctionsSousTitres"] | undefined;
  let phraseSousTitres: string | undefined;
  const correctionsAvant = etat.reglages.correctionsSousTitres;
  if (separe.sousTitres.length) {
    const montes = mots.filter((m) => !coupesVues.some((c) => (m.debutSec + m.finSec) / 2 >= c.debutSec && (m.debutSec + m.finSec) / 2 < c.finSec));
    const st = sousTitresDepuisLeFil(separe.sousTitres, montes, etat.reglages);
    avant.push({ texte: st.texte });
    corrections = st.corrections;
    phraseSousTitres = st.texte;
  }
  if (corrections) etat = { ...etat, reglages: { ...etat.reglages, correctionsSousTitres: corrections } };
  const motsVus = motsPourMonteur(mots, coupesVues);
  const priseCle = priseDe(courante.commande)?.cle;
  const effets = await import("./effet-realiste-ia");
  if (message && effets.estChangementDeMoment(message)) {
    const c = await effets.changerMomentEffet({ videoId, versionId: courante.id, message, mots: motsVus, dureePriseSec: mots.length ? mots[mots.length - 1].finSec : video.dureeCibleSec, passages: etat.facecam.passages as PassageMonteur[], versMontee: (x) => priseVersMontee(x, coupesVues), ...(priseCle ? { priseCle } : {}) });
    if (c) {
      const monteur: EchangeMonteur = { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: c.texte, ...(c.confirmation ? { confirmation: c.confirmation } : {}) };
      await ajouterAuFil(videoId, will, monteur);
      return { will, monteur };
    }
  }

  // Lot K : l'effet réaliste par IA passe par le monteur (Claude choisit le bon endroit et écrit la consigne vidéo
  // dans son appel unique) ; il n'est pas posé : la carte de confirmation part avec l'aperçu (plus bas).
  const payantes = optionsPayantesDemandees(separe.payantes.length ? separe.payantes.join(". ") : message).filter((x) => x !== "effet-realiste-ia");
  if (payantes.length) {
    const { reponseMonteurOptionPayante } = await import("./options-payantes");
    const p = await reponseMonteurOptionPayante(payantes, { videoId, versionId: courante.id, dureeSec: mots.length ? mots[mots.length - 1].finSec : video.dureeCibleSec, message: separe.payantes.length ? separe.payantes.join(". ") : message });
    if (p) {
      avant.push(p);
      // Tout le message était l'option payante : rien d'autre à faire.
      if (!separe.payantes.length) message = "";
    }
  }
  if (!message) {
    const confirmationPayante = avant.find((x) => x.confirmation)?.confirmation;
    // D-25 : les sous-titres seuls sont proposés comme le reste.
    if (confirmation && corrections) {
      const proposition: Proposition = { id: nouvelId("prop"), versionDepart: courante.id, message: demande, lignes: lignesDe({ dits, resumes: [], refus: [], demandes: [], sousTitres: phraseSousTitres }), etat: "prete" };
      const monteur: EchangeMonteur = { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: [...reponses, COMPRIS].join(" "), ...(confirmationPayante ? { confirmation: confirmationPayante } : {}), proposition };
      await ajouterAuFil(videoId, will, { ...monteur, suite: { etatApres: etat, aDeposer: [], garderPourLesProchaines: false, correctionsAvant } });
      return { will, monteur };
    }
    const v = corrections ? await nouvelleVersionOuRefus(videoId, entreesAvec(entrees, etat), `Sous-titres corrigés : ${demande}`) : null;
    const texteMonteur = [...avant.map((x) => x.texte), v?.refus, v?.pretVers ? `Seuls les sous-titres sont refaits ; nouvelle version ${v.pretVers.charAt(0).toLowerCase()}${v.pretVers.slice(1)}.` : undefined, v?.formatsRepris ? `Le format ${v.formatsRepris.join(", ")} en cours sera refait avec elle.` : undefined].filter(Boolean).join(" ");
    const monteur: EchangeMonteur = { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: texteMonteur || "Rien à changer.", ...(confirmationPayante ? { confirmation: confirmationPayante } : {}), ...(v?.versionId ? { versionId: v.versionId } : {}), ...(v?.travailId ? { travailId: v.travailId } : {}) };
    await ajouterAuFil(videoId, will, monteur);
    return { will, monteur };
  }

  // D-23 : réglage allumé, Claude a aussi l'habillage dans son vocabulaire (phrases mêlées).
  const tour = await preparerTour({ videoId, video, courante, etat, mots, motsVus, habillage: ordresAllumes, montage: montageAllume, plafondAtteint, habitudes, animations, couverture, depuis: will.le });
  const { cumul, retouches, phrasesAnimation } = tour;
  const r = await piloterMonteur({ ...tour.entree, message, fil: fil.slice(-12).map((m): MessageFil => ({ de: m.de, texte: m.texte, le: m.le })) }, tour.deps);
  // Vidéo supprimée définitivement pendant l'appel : rien n'est déposé ni écrit (fil, journal, cartes).
  if (!(await depots().videos.obtenir(videoId))) throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");
  const changementEtat = changementDeMontage(etat, r.etat);
  // Un niveau, une place ou un volume changent la vidéo sans changer l'état du montage.
  const changementLibre = changementEtat || Object.keys(cumul).length > 0 || retouches.length > 0;
  // D-25 : ce qui fabriquerait une version est seulement proposé : rien n'est déposé ni retenu avant « Lancer ».
  const aProposer = confirmation && ((r.comprises && changementLibre) || !!corrections);
  if (!aProposer) {
    for (const { cle, contenu } of r.aDeposer) await deposerJsonGz(cle, contenu satisfies CodeCarte);
    if (options.garderPourLesProchaines && r.comprises) await ajouterHabitude(message);
  }

  const cartes = r.etat.facecam.passages
    .filter((p): p is PassageMonteur => !!(p as PassageMonteur).contenuCle && !etat.facecam.passages.some((x) => x.id === p.id))
    .map((p) => ({ passageId: p.id, contenuCle: p.contenuCle!, description: sansMarqueurs((p.operation as { description?: string }).description ?? p.texte ?? "Animation") }));
  let versionId: Id | undefined;
  let travailId: Id | undefined;
  let pretVers: string | undefined;
  let formatsRepris: string[] | undefined;
  // Lot K : un effet réaliste préparé seul ne change rien tant que Will n'a pas confirmé : pas de nouvelle version.
  // Test réel du 11/10 : une carte pas posée (elle effacerait la carte de fin) non plus : rien n'a changé.
  let refus: string | undefined;
  if (!aProposer && ((r.comprises && changementLibre) || corrections)) {
    const suivantes = entreesAvec(entrees, r.etat);
    const v = await nouvelleVersionOuRefus(videoId, retouches.length ? avecChangement(suivantes, { animations: retouches }) : suivantes, `Monteur : ${demande}`, Object.keys(cumul).length ? await choixDeStyles(courante.commande, cumul) : {});
    if (cumul.niveauAnimation && !v.refus) await garderNiveau(videoId, cumul.niveauAnimation);
    versionId = v.versionId;
    travailId = v.travailId;
    pretVers = v.pretVers;
    refus = v.refus;
    formatsRepris = v.formatsRepris;
  }
  // Test en prod du 11/10 : le titre de couverture se change sur l'image, sans montage ; la réponse dit ce qui est
  // VRAIMENT affiché (ou pourquoi rien n'a changé). Seule demande du message : c'est toute la réponse.
  // D-25 : proposé, le titre attend « Lancer » comme le reste.
  const texteCouverture = r.titreCouverture && !aProposer ? await changerTitreCouverture(videoId, r.titreCouverture) : undefined;
  const reponseMonteur = texteCouverture && !changementLibre ? texteCouverture : [r.reponse, texteCouverture].filter(Boolean).join(" ");
  // Lot K : la carte « Effet réaliste par IA — option payante… » (aperçu du moment), sur la version la plus récente.
  const effet = r.aConfirmer[0] ? await effets.carteEffet({ videoId, versionId: versionId ?? courante.id, aConfirmer: r.aConfirmer[0], message, ...(priseCle ? { priseCle } : {}) }) : null;
  const confirmationPayante = effet?.confirmation ?? avant.find((x) => x.confirmation)?.confirmation;
  const monteur: EchangeMonteur = {
    id: nouvelId("fil"),
    le: maintenant(),
    de: "monteur",
    ...(confirmationPayante ? { confirmation: confirmationPayante } : {}),
    texte: [...avant.map((x) => x.texte), refus ?? reponseMonteur, effet?.texte, r.mention, pretVers ? `Nouvelle version ${pretVers.charAt(0).toLowerCase()}${pretVers.slice(1)} ; l'actuelle reste visible d'ici là.` : undefined, formatsRepris ? `Le format ${formatsRepris.join(", ")} en cours sera refait avec elle.` : undefined].filter(Boolean).join(" "),
    ...(r.resumes ? { resumes: r.resumes.map(({ sansReglages: _, ...x }) => x) } : { resumes: r.resumes }),
    ...(versionId ? { versionId } : {}),
    ...(travailId ? { travailId } : {}),
    ...(r.etatFacecam ? { etat: r.etatFacecam } : {}),
    ...(r.version === "simple" ? { versionSimple: true } : {}),
    ...(cartes.length ? { cartes } : {}),
  };
  if (aProposer) {
    // Le résumé d'une consigne ne redit pas un réglage : il a sa ligne.
    const resumes = (r.resumes ?? []).flatMap(({ sansReglages, ...x }) => (sansReglages === undefined ? [x] : sansReglages ? [{ ...x, resume: sansReglages }] : []));
    // Une consigne qui n'a changé qu'un réglage a déjà sa ligne de réglage.
    const reglagesSeuls = Object.keys(cumul).length > 0 && !changementEtat;
    const sansConsigne = !corrections && !reglagesSeuls && !(r.resumes ?? []).some((x) => x.comprise);
    // Une consigne qui n'a retiré que des animations a sa ligne de changement.
    const animation = phrasesAnimation.join(" ");
    const lignes = lignesDe({ dits, ...(retouches.length ? { changement: { texte: animation, source: { animations: retouches } } } : {}), resumes: (reglagesSeuls ? resumes.filter((x) => !x.comprise) : resumes).filter((x) => !retouches.length || x.resume !== animation), refus: [], demandes: [], sousTitres: phraseSousTitres, ...(sansConsigne ? { montage: [r.reponse] } : {}), ...(Object.keys(cumul).length ? { reglages: cumul } : {}), ...(r.titreCouverture ? { couverture: r.titreCouverture } : {}) });
    const proposition: Proposition = { id: nouvelId("prop"), versionDepart: courante.id, message: demande, lignes, etat: "prete" };
    const propose: EchangeMonteur = { id: monteur.id, le: monteur.le, de: "monteur", texte: [...reponses, COMPRIS, effet?.texte].filter(Boolean).join(" "), ...(monteur.confirmation ? { confirmation: monteur.confirmation } : {}), proposition };
    const suite: SuiteProposition = { etatApres: r.comprises && changementLibre ? r.etat : etat, aDeposer: r.aDeposer, garderPourLesProchaines: !!(options.garderPourLesProchaines && r.comprises), correctionsAvant, ...(r.titreCouverture ? { titreCouverture: r.titreCouverture } : {}) };
    await ajouterAuFil(videoId, will, { ...propose, suite });
    return { will, monteur: propose };
  }
  await ajouterAuFil(videoId, will, monteur);
  await journaliser("retouche", `Monteur : « ${demande.slice(0, 80)} »${r.comprises ? "" : " (non comprise)"}`, { type: "video", id: videoId });
  return { will, monteur };
}

/* ------------------------------------------------------------------ */
/* Les remarques envoyées d'un coup (X-19b, étape 5)                  */
/* ------------------------------------------------------------------ */

const OPTION_A_PART = "option payante : demandez-la dans un message à part.";

/** UN appel pour toutes, puis la porte de D-25 : rien n'est fabriqué avant « Lancer ». */
async function remarquesAuMonteur(videoId: Id, remarques: readonly RemarqueFacecam[]): Promise<ReponseFil> {
  const allume = async (cle: string) => (await lireReglageFacecam(cle).catch(() => false)) === true;
  if (!(await allume("facecam.chat.confirmation"))) throw new ErreurStudio("INDISPONIBLE", "L'envoi des remarques demande la confirmation du chat.");
  const { video, courante } = await versionCourante(videoId);
  const etat = etatDe(courante.commande.entrees ?? {});
  const [mots, plafondAtteint, habitudes, animations, couverture] = await Promise.all([
    transcription(etat.facecam.transcriptionCle),
    plafondClaudeDuMoisAtteint(origineDuBudget(courante.commande.formatId, courante.commande.origine)),
    listerHabitudes(),
    listerAnimations(),
    couvertureDe(video.miniatureChoisieId),
  ]);
  const motsVus = motsPourMonteur(mots, coupesActives(etat.facecam, etat.reglages.coupesDemandees));

  // D-22 : les interdits sont triés remarque par remarque, avant tout appel ; une option payante ne part pas non plus.
  const dits: string[] = [];
  const aEnvoyer: RemarqueFacecam[] = [];
  for (const r of remarques) {
    const tri = trierDemande(r.texte);
    dits.push(...[...tri.refus, ...tri.ajustes].map((x) => `« ${r.texte} » : ${reponseInterdit(x)}`));
    if (tri.permis === null) continue;
    if (optionsPayantesDemandees(tri.permis).some((x) => x !== "effet-realiste-ia")) dits.push(`« ${r.texte} » : ${OPTION_A_PART}`);
    else aEnvoyer.push({ ...r, texte: tri.permis });
  }

  const tour = await preparerTour({ videoId, video, courante, etat, mots, motsVus, habillage: await allume("facecam.chat.ordresHabillage"), montage: await allume("facecam.chat.ordresMontage"), plafondAtteint, habitudes, animations, couverture, depuis: maintenant() });
  const consignes = consignesDesRemarques(aEnvoyer);
  const r = consignes.length ? await piloterMonteur({ ...tour.entree, consignes }, tour.deps) : null;
  if (!(await depots().videos.obtenir(videoId))) throw new ErreurStudio("INTROUVABLE", "Cette vidéo n'existe plus.");

  const resumes = r?.resumes ?? [];
  const animation = tour.phrasesAnimation.join(" ");
  const lignes = lignesDe({
    dits,
    resumes: resumes.map(({ sansReglages, ...x }) => (sansReglages ? { ...x, resume: sansReglages } : x)).filter((x) => !tour.retouches.length || x.resume !== animation),
    refus: [],
    // Aucune remarque ne disparaît : celle dont la réponse ne dit rien est à préciser.
    demandes: manquantes(aEnvoyer, resumes).map((x) => `« ${x.texte} » : à préciser.`),
    ...(tour.retouches.length ? { changement: { texte: animation, source: { animations: tour.retouches } } } : {}),
    ...(Object.keys(tour.cumul).length ? { reglages: tour.cumul } : {}),
    ...(r?.titreCouverture ? { couverture: r.titreCouverture } : {}),
  });
  const n = remarques.length;
  const will: EchangeMonteur = { id: nouvelId("fil"), le: maintenant(), de: "will", texte: `${n > 1 ? `${n} remarques envoyées` : "1 remarque envoyée"} : ${remarques.map((x) => `« ${x.texte} »`).join(" · ")}` };
  const proposition: Proposition = { id: nouvelId("prop"), versionDepart: courante.id, message: will.texte, lignes, etat: "prete" };
  const effets = await import("./effet-realiste-ia");
  const priseCle = priseDe(courante.commande)?.cle;
  const effet = r?.aConfirmer[0] ? await effets.carteEffet({ videoId, versionId: courante.id, aConfirmer: r.aConfirmer[0], message: will.texte, ...(priseCle ? { priseCle } : {}) }) : null;
  const monteur: EchangeMonteur = {
    id: nouvelId("fil"),
    le: maintenant(),
    de: "monteur",
    texte: [COMPRIS, r?.mention, effet?.texte].filter(Boolean).join(" "),
    proposition,
    ...(effet?.confirmation ? { confirmation: effet.confirmation } : {}),
  };
  const suite: SuiteProposition = { etatApres: r?.etat ?? etat, aDeposer: r?.aDeposer ?? [], garderPourLesProchaines: false, remarques: [...remarques], ...(r?.titreCouverture ? { titreCouverture: r.titreCouverture } : {}) };
  await ajouterAuFil(videoId, will, { ...monteur, suite });
  await journaliser("retouche", `Monteur : ${n} remarque(s)`, { type: "video", id: videoId });
  return { will, monteur };
}

/* ------------------------------------------------------------------ */
/* Un tour du monteur : ce qu'il reçoit et qui applique quoi           */
/* ------------------------------------------------------------------ */

/** Les plans de la version, un par ligne de <plans> ; `undefined` : réglage éteint ou plans inconnus. */
function lignesDePlans(plans: readonly PlanCamera[] | null, mots: readonly MotHorodate[]) {
  return plans?.map((p) => ({ debutMot: Math.max(0, mots.findIndex((m) => (m.debutSec + m.finSec) / 2 >= p.priseDebutSec)), plan: p.taille === 100 ? ("large" as const) : ("serre" as const) }));
}

async function preparerTour(x: {
  videoId: Id;
  video: Video;
  courante: { id: Id; commande: CommandeFabrication; projetMontage?: unknown };
  etat: EtatMonteur;
  mots: MotHorodate[];
  motsVus: ReturnType<typeof motsPourMonteur>;
  habillage: boolean;
  montage: boolean;
  plafondAtteint: boolean;
  habitudes: HabitudeMonteur[];
  animations: AnimationGardee[];
  couverture: CouvertureMonteur | null;
  /** Le tour commence là : la dépense du monteur est comparée à son plafond depuis cet instant. */
  depuis: string;
}) {
  const { videoId, video, courante, mots, motsVus } = x;
  const dureePriseSec = mots.length ? mots[mots.length - 1].finSec : video.dureeCibleSec;
  const contexte = x.habillage ? await contexteHabillages(courante.commande, motsVus) : null;
  const version = x.montage ? await plansDeLaVersion(courante) : null;
  const vue = x.habillage ? await animationsDeLaVersion(video, courante.commande, motsVus) : null;
  const vues = vue ? animationsVues(vue.actuel, vue.mots) : [];
  const cumul: ReglagesEcran = {};
  const retouches: RetoucheAnimation[] = [];
  const phrasesAnimation: string[] = [];
  const role = contexte ? (x.montage ? roleMonteurHabillageMontage : roleMonteurHabillage) : x.montage ? roleMonteurMontage : roleMonteurFacecam;
  const effets = await import("./effet-realiste-ia");
  const entree = {
    ...(sousTitresMaisonDe(courante.commande).cartesIvoire ? { cartesIvoire: true } : {}),
    titre: video.titre,
    mots,
    dureePriseSec,
    etat: x.etat,
    animations: x.animations.map((a) => ({ id: a.id, nom: a.nom, description: a.description })),
    habitudes: x.habitudes.map((h) => h.texte),
    plafondAtteint: x.plafondAtteint,
    couverture: x.couverture,
    ...(version?.plans ? { plans: lignesDePlans(version.plans, mots) } : {}),
    ...(vues.length ? { animationsPosees: vues } : {}),
  };
  const deps: DependancesMonteur = {
    // Lot G : plafond propre au monteur pour cette version (le tour commence avec ce message).
    appeler: async (e) => surveillerCout("monteur", videoId, await executerRolePourVideo(videoId, await roleRegle("monteur", role), e, { etape: "Monteur · discussion", facecam: { depuis: x.depuis }, parWill: true })),
    nouvelId,
    cleCarte: (passageId) => `facecam/${videoId}/cartes/${passageId}.json.gz`,
    imageReference: await effets.resolveurImagesReference(),
    renvoyerCartes: (await lireReglageFacecam("facecam.animation.exemples").catch(() => false)) === true,
    ...(contexte
      ? {
          habillage: (depart, ops, consigneId) => {
            const i = appliquerHabillages(depart, ops, { ...contexte, actuel: { ...contexte.actuel, ...cumul } }, consigneId);
            Object.assign(cumul, i.reglages);
            return i;
          },
        }
      : {}),
    ...(x.montage
      ? {
          montage: (depart, ops, consigneId) => {
            const rendues = ops.filter((op) => DISPONIBILITE_MONTAGE[op.type].rendu);
            const pasRendues = ops.flatMap((op) => {
              const d = DISPONIBILITE_MONTAGE[op.type];
              return d.rendu ? [] : [d.phrase];
            });
            const i = appliquerMontage(depart, rendues, { motsPrise: mots, dureePriseSec, plans: null, ...version });
            return { etat: tracerMontage(depart, i.etat, consigneId), faits: i.faits, refus: [...pasRendues, ...i.refus] };
          },
        }
      : {}),
    ...(vues.length
      ? {
          animations: (ids) => {
            const faits: string[] = [];
            const refus: string[] = [];
            for (const id of ids) {
              const v = vues.find((a) => a.id === id);
              if (!v) {
                refus.push("Je ne vois pas cette animation dans la vidéo.");
                continue;
              }
              if (!retouches.some((r) => r.type === "retirer" && r.id === id)) retouches.push({ type: "retirer", id });
              faits.push(`J'ai retiré l'animation « ${v.nom} » à ${horloge(v.debutSec)}.`);
            }
            phrasesAnimation.push(...faits);
            return { faits, refus };
          },
        }
      : {}),
  };
  return { entree, deps, cumul, retouches, phrasesAnimation };
}

/* ------------------------------------------------------------------ */
/* Habillage demandé au fil (D-23)                                     */
/* ------------------------------------------------------------------ */

/** Les styles d'une version avec ces réglages de plus, comme l'écran les écrit (D-20a). */
async function choixDeStyles(commande: CommandeFabrication, reglages: ReglagesEcran) {
  const cran = reglages.niveauAnimation;
  return { styles: appliquerReglages({ styles: commande.styles, valeurs: reglages, courant: (await ouvertureDesReglages()).courant }), ...(cran ? { dosageMotion: { cran, choisiPar: "video" as const } } : {}) };
}

async function garderNiveau(videoId: Id, cran: NonNullable<ReglagesEcran["niveauAnimation"]>): Promise<void> {
  const video = await depots().videos.obtenir(videoId);
  if (video) await depots().videos.modifier(videoId, { styles: { ...video.styles, dosageMotion: cran } });
}

async function contexteHabillages(commande: CommandeFabrication, mots: ContexteHabillages["mots"]): Promise<ContexteHabillages> {
  const style = styleDeLaCommande(commande);
  const volume = CRANS_VOLUME.find((c) => c === style.bruitages.volume);
  return {
    mots,
    maison: !!sousTitresMaisonDe(commande).sousTitresMaison,
    actuel: { niveauAnimation: niveauDeLaCommande(commande), placeSousTitres: style.sousTitres.position, ...(volume !== undefined ? { volumeBruitages: volume } : {}) },
    ouverts: (await ouvertureDesReglages()).ouverts,
  };
}

const BRUITAGES_PAS_POUR_TOUTES = "Les bruitages ne se coupent et ne se remettent pas encore pour toutes vos vidéos.";
const GARDABLES = ["niveauAnimation", "placeSousTitres", "volumeBruitages"] as const;
const PAS_POUR_TOUTES = "La taille, la couleur et les passages retirés ne se gardent pas encore pour toutes vos vidéos.";

/**
 * Une demande comprise en entier sans Claude : sous-titres, niveau, bruitages, en UNE version au plus, avec une consigne
 * qu'on peut « Annuler ». `null` : le message suit le chemin habituel.
 */
async function habillageDepuisLeFil(video: Video, commande: CommandeFabrication, depart: EtatMonteur, demande: string, mots: MotHorodate[], confirmation: boolean, will: EchangeMonteur): Promise<IssueLocale | null> {
  const direct = reponseDirecte(demande);
  if (direct) return { texte: direct };
  const vus = motsPourMonteur(mots, coupesActives(depart.facecam, depart.reglages.coupesDemandees));
  const scene = await sceneDepuisLeFil(video, commande, demande, confirmation);
  if (scene) return scene;
  const animation = await animationDepuisLeFil(video, commande, demande, vus, confirmation);
  if (animation) return animation;
  const { demande: sansPortee, pourToutes } = separerPourToutes(demande);
  const ops = ordresSimples(sansPortee, { mots: vus });
  if (!ops) return null;
  const bruit = await bruitagesDepuisLeFil(video, commande, ops, demande, confirmation);
  if (bruit) return pourToutes ? { ...bruit, texte: `${bruit.texte} ${BRUITAGES_PAS_POUR_TOUTES}` } : bruit;

  const consigneId = nouvelId("cons");
  const issue = appliquerHabillages(depart, ops, await contexteHabillages(commande, vus), consigneId);
  const { reglages, faits, refus } = issue;
  const texte = issue.phrases.join(" ");
  const etatChange = changementDeMontage(depart, issue.etat);
  const reglagesChanges = Object.keys(reglages).length > 0;

  // « Pour toutes mes vidéos » : cette vidéo d'abord, puis la question ; rien n'est écrit dans le style ici.
  const champs = GARDABLES.filter((c) => c in reglages);
  const garder: Pick<IssueLocale, "apres" | "aGarder"> = !pourToutes
    ? {}
    : {
        apres: [etatChange ? PAS_POUR_TOUTES : "", champs.length ? "Je le garde aussi pour vos prochaines vidéos ? Répondez « oui, pour toutes »." : ""].filter(Boolean).join(" "),
        ...(champs.length ? { aGarder: { sorte: "style" as const, question: "pour-toutes" as const, champs, valeurs: reglages, numeroLu: (await ouvertureDesReglages()).courant.numero } } : {}),
      };
  if (!etatChange && !reglagesChanges) return { texte, ...garder };

  const consigne = { id: consigneId, origine: "ecrite" as const, texte: demande, etat: "appliquee" as const, le: will.le };
  const etat = { ...issue.etat, facecam: { ...issue.etat.facecam, consignes: [...issue.etat.facecam.consignes, consigne] } };
  const resumes = [{ consigneId, resume: faits.join(" "), comprise: true }];
  const sansReglages = issue.faitsEtat.length ? [{ consigneId, resume: issue.faitsEtat.join(" "), comprise: true }] : [];
  if (confirmation) return { texte, ...garder, proposer: { etat, refus, lignes: { ...(etatChange ? { resumes: sansReglages } : {}), ...(reglagesChanges ? { reglages } : {}) } } };

  const v = await nouvelleVersionOuRefus(video.id, entreesAvec(commande.entrees ?? {}, etat), `Monteur : ${demande}`, reglagesChanges ? await choixDeStyles(commande, reglages) : {});
  if (v.refus) return { texte: v.refus };
  if (reglages.niveauAnimation) await garderNiveau(video.id, reglages.niveauAnimation);
  return { texte: [texte, quandPrete(v.pretVers)].filter(Boolean).join(" "), resumes, ...garder, ...(v.versionId ? { versionId: v.versionId } : {}), ...(v.travailId ? { travailId: v.travailId } : {}) };
}

/* ------------------------------------------------------------------ */
/* Ouverture forte (X-33), règles retenues (X-34)                      */
/* ------------------------------------------------------------------ */

const OUI = /^\s*oui\s*,?\s*(pour toutes|retiens(?:-le)?)[\s.!]*$/i;

async function ouvertureDepuisLeFil(videoId: Id, geste: "proposer" | "origine" | "titre"): Promise<string> {
  if ((await lireReglageFacecam("facecam.ouvertureForte").catch(() => false)) !== true) return "Pas encore possible.";
  if (geste === "titre") return "Pas encore possible par message : choisissez une autre proposition.";
  try {
    if (geste === "origine") {
      await choisirOuverture(videoId, "origine");
      return "Votre début est gardé.";
    }
    const vue = await proposerOuvertures(videoId);
    if (!vue.propositions.length) return "Rien de plus fort que votre début.";
    const liste = vue.propositions.map((o, i) => `${i + 1}. « ${o.phrase} » (titre : ${o.titre})`).join(" ");
    return `Débuts possibles : ${liste} Votre vidéo garde son début.`;
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return e.message;
  }
}

/** « Retiens ça pour la suite » : la règle est nommée et attend un oui. Rien n'est écrit ici. */
async function regleARetenir(videoId: Id, courante: { id: Id; creeLe: string; parentVersionId?: Id; commande: CommandeFabrication }, fil: EchangeMonteur[]): Promise<IssueLocale> {
  const video = (await depots().videos.obtenir(videoId))!;
  let demande: { texte: string; reponse: EchangeMonteur } | undefined;
  for (let i = fil.length - 2; i >= 0 && !demande; i--) {
    const [m, r] = [fil[i]!, fil[i + 1]!];
    if (m.de === "will" && r.de === "monteur" && (r.versionId || (r.resumes?.length && r.resumes.every((x) => x.comprise)))) demande = { texte: m.texte, reponse: r };
  }
  // Le dernier réglage de l'écran : ce qui a changé depuis la version d'avant, parmi les choix faits pour cette vidéo.
  const parent = courante.parentVersionId ? await depots().versions.obtenir(courante.parentVersionId) : null;
  const valeurs = valeursDe(video, courante.commande);
  const avant: ReglagesEcran = parent ? valeursDe(video, parent.commande) : {};
  const origine = courante.commande.styles?.styleOrigine ?? {};
  const champs = CHAMPS.filter((c) => c.cle !== "montrerVisage" && origine[c.chemin] === "video" && JSON.stringify(valeurs[c.cle as keyof ReglagesEcran]) !== JSON.stringify(avant[c.cle as keyof ReglagesEcran])).map((c) => c.cle);
  const reglagePlusRecent = champs.length > 0 && (!demande || (courante.id !== demande.reponse.versionId && courante.creeLe > demande.reponse.le));
  if (reglagePlusRecent) {
    const choisis = seulement(valeurs, champs);
    return { texte: `Je peux retenir pour vos prochaines vidéos : ${phraseReglages(choisis)} Répondez « oui, retiens » pour le garder.`, aGarder: { sorte: "style", question: "retiens", champs, valeurs: choisis, numeroLu: (await ouvertureDesReglages()).courant.numero } };
  }
  if (!demande) return { texte: "Je n'ai rien à retenir : faites d'abord une demande ou un réglage sur cette vidéo." };
  if (!demandeGenerale(demande.texte)) return { texte: "Votre dernière demande ne vaut que pour cette vidéo : je ne la retiens pas." };
  return { texte: `Je peux retenir pour vos prochaines vidéos : « ${demande.texte} ». Répondez « oui, retiens » pour la garder.`, aGarder: { sorte: "habitude", question: "retiens", texte: demande.texte } };
}

/** X-37. `null` : la phrase suit son chemin (chat des ordres ou témoin éteint, ou « autre style » sans témoin). */
async function temoinDepuisLeFil(videoId: Id, geste: "voir" | "annuler" | "autre-style"): Promise<string | null> {
  if ((await lireReglageFacecam("facecam.chat.ordresMontage").catch(() => false)) !== true) return null;
  const apercus = await import("./apercu-facecam");
  const vu = await apercus.apercuDeLaVideo(videoId);
  // « Autre style » et « annule » ne parlent du témoin que s'il y en a un.
  if (geste === "autre-style" && !vu.temoin) return null;
  const allumes = (await lireReglageFacecam("facecam.apercuRapide").catch(() => false)) === true && (await lireReglageFacecam("facecam.animation.temoin").catch(() => false)) === true;
  // Témoin éteint : la phrase suit son chemin habituel.
  if (!allumes) return null;
  try {
    if (geste === "annuler") {
      if (!vu.temoin || (vu.etat !== "en-file" && vu.etat !== "en-cours")) return "Aucune animation témoin en préparation.";
      await apercus.annulerApercu(videoId);
      return "J'ai arrêté l'animation témoin.";
    }
    if (geste === "voir") await apercus.lancerApercu(videoId, {}, { temoin: true });
    else await apercus.autreStyle(videoId);
    return "Je prépare une animation, pour voir. Votre vidéo n'est pas touchée.";
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return e.message;
  }
}

async function oublierRegle(videoId: Id): Promise<string> {
  if ((await filEntier(videoId)).findLast((m) => m.retenu)?.retenu === "style") return "Revenez au style d'avant dans Mon style.";
  const derniere = (await listerHabitudes()).at(-1);
  if (!derniere) return "Aucune demande retenue. Pour un réglage, revenez au style d'avant dans Mon style.";
  await retirerHabitude(derniere.id);
  return `Je ne retiens plus « ${derniere.texte} ».`;
}

async function regleDepuisLeFil(videoId: Id, courante: Parameters<typeof regleARetenir>[1], fil: EchangeMonteur[], demande: string, montageAllume: boolean): Promise<IssueLocale | null> {
  const ordres = ordresMontage(demande, { mots: [] });
  if (ordres?.length !== 1) return null;
  const o = ordres[0]!;
  const allume = async (cle: string) => (await lireReglageFacecam(cle).catch(() => false)) === true;
  if (o.sorte === "ouverture") return montageAllume || (await allume("facecam.ouvertureForte")) ? { texte: await ouvertureDepuisLeFil(videoId, o.geste) } : null;
  if (o.sorte === "extraits") return montageAllume || (await allume("facecam.extraitsCourts")) ? { texte: await extraitsDepuisLeFil(videoId, o.geste) } : null;
  if (o.sorte !== "retenir" && o.sorte !== "oublier") return null;
  if (!(await allume("facecam.styleApprend"))) return montageAllume ? { texte: "Pas encore possible." } : null;
  return o.sorte === "retenir" ? regleARetenir(videoId, courante, fil) : { texte: await oublierRegle(videoId) };
}

async function garderApresOui(a: AGarder): Promise<IssueLocale> {
  try {
    if (a.sorte === "habitude") {
      await ajouterHabitude(a.texte);
      return { texte: "C'est retenu pour vos prochaines vidéos. Cette vidéo ne change pas.", retenu: "habitude" };
    }
    const { courant } = await ouvertureDesReglages();
    const deLaVideo = appliquerReglages({ styles: { styleVerrouille: courant, styleOrigine: {} } as CommandeFabrication["styles"], valeurs: a.valeurs, courant }).styleVerrouille!;
    const { phrase } = await garderDansLeStyle({ geste: { garderPourMesVideos: true, numeroLu: a.numeroLu }, deLaVideo, champs: a.champs, teint: null });
    return { texte: phrase, retenu: "style" };
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return { texte: e.message };
  }
}

/* ------------------------------------------------------------------ */
/* Montage dit au fil (D-24, X-23, X-36) et « Lancer » (D-25)          */
/* ------------------------------------------------------------------ */

const COMPRIS = "Voici ce que j'ai compris.";

/** Réponse faite sans Claude ; `proposer` : réglage de confirmation allumé, rien n'est encore fabriqué. */
interface IssueLocale {
  texte: string;
  /** D-24c : un bouton descend au bloc « avant / après » de la page ; jamais une adresse d'image dans le fil. */
  voir?: "avant-apres";
  /** Dit après le texte, et aussi sous « Voici ce que j'ai compris ». */
  apres?: string;
  aGarder?: AGarder;
  retenu?: "style" | "habitude";
  resumes?: EchangeMonteur["resumes"];
  versionId?: Id;
  travailId?: Id;
  proposer?: { etat?: EtatMonteur; refus?: string[]; lignes: { reglages?: ReglagesEcran; montage?: string[]; resumes?: NonNullable<EchangeMonteur["resumes"]>; changement?: { texte: string; source: ChangementEntrees } } };
}

type Action = { etat?: EtatMonteur; reglages?: ReglagesEcran; formats?: RatioFacecam[]; changements?: ChangementEntrees[] };
type Lancee = { travailId?: Id; versionId?: Id; pretVers?: string };

const quandPrete = (pretVers?: string) => (pretVers ? `Nouvelle version ${pretVers.charAt(0).toLowerCase()}${pretVers.slice(1)} ; l'actuelle reste visible d'ici là.` : "");

/** UNE version au plus : réglages seuls par l'écran (D-20a), formats seuls par leur chemin, le reste d'un bloc. */
async function lancerAction(videoId: Id, { etat, reglages, formats, changements = [] }: Action, consigne: string): Promise<Lancee> {
  if (!etat && !changements.length && reglages && !formats) {
    const r = await reglerVideoFacecam(videoId, reglages);
    return "rien" in r ? {} : { travailId: r.travailId, versionId: r.versionId, pretVers: r.pretVers };
  }
  if (!etat && !changements.length && !reglages && formats) return { travailId: (await changerFormatsFacecam(videoId, formats)).travaux[0] };
  const { video, courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const bruitages = changements.find((c) => "bruitages" in c);
  if (bruitages && "bruitages" in bruitages) {
    const commande = { ...courante.commande, entrees };
    const { choix } = await choixBruitages(commande, bruitages.bruitages);
    return nouvelleVersion(videoId, changements.reduce(avecChangement, etat ? entreesAvec(entrees, etat) : entrees), consigne, choix);
  }
  const styles = reglages ? appliquerReglages({ styles: courante.commande.styles, valeurs: reglages, courant: (await ouvertureDesReglages()).courant }) : undefined;
  const cran = reglages?.niveauAnimation;
  const voulus = formats ?? reglages?.formats;
  const changees = changements.reduce(avecChangement, etat ? entreesAvec(entrees, etat) : entrees);
  const relire = changements.some((c) => "entrees" in c && c.entrees === "relire");
  const v = await nouvelleVersion(videoId, changees, consigne, { ...(relire ? { relire: true as const } : {}), ...(styles ? { styles } : {}), ...(cran ? { dosageMotion: { cran, choisiPar: "video" as const } } : {}), ...(voulus ? { formats: voulus } : {}) });
  if (cran || voulus) await depots().videos.modifier(videoId, { ...(cran ? { styles: { ...video.styles, dosageMotion: cran } } : {}), ...(voulus ? { ratios: voulus } : {}) });
  return v;
}

/* D-24 : les crans voisins, du plus bas au plus haut. */
const CRANS = {
  retouche: ["aucun", "naturel", "soigne"],
  rythmePlans: ["un-seul", "calme", "normal", "vif"],
  rythmeCoupes: ["pose", "naturel", "actuel", "serre"],
} as const;

async function revenirAVersion(videoId: Id, numero: number): Promise<IssueLocale> {
  const versions = await depots().versions.lister((v) => v.videoId === videoId && v.commande.formatId === ID_FORMAT_FACECAM);
  const version = versions.find((v) => v.numero === numero);
  if (!version) return { texte: `Je ne trouve pas la version ${numero}.` };
  const refus = raisonDeRefus(version);
  if (refus) return { texte: refus };
  try {
    await choisirVersion(videoId, version.id);
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return { texte: e.message };
  }
  const enFabrication = versions.some((v) => v.statut === "en_fabrication");
  return { texte: [`La version ${numero} redevient la vidéo choisie.`, enFabrication ? "Une nouvelle version est en fabrication : elle prendra la place à la fin." : ""].filter(Boolean).join(" ") };
}

/** D-24b : les plans de la version et de quoi vérifier le visage, comme la chaîne ; version sans plans : `null`. */
async function plansDeLaVersion(courante: { commande: CommandeFabrication; projetMontage?: unknown }) {
  const reprise = lireReprise(courante.projetMontage as never);
  if (!reprise?.plans?.length) return { plans: null };
  const cle = (reprise.travaux.visages?.resultat as { pisteVisageCle?: string } | undefined)?.pisteVisageCle;
  const piste = cle ? await lireJsonGz<PisteVisage>(cle).catch(() => null) : null;
  const source = piste?.largeurSource && piste.hauteurSource ? { largeur: piste.largeurSource, hauteur: piste.hauteurSource } : dimensionsSource(reprise);
  const tailleMaxPct = tailleMaxPermise(courante.commande.styles?.styleVerrouille?.plans?.agrandissementMaxPct ?? 115, source, { largeur: 1080, hauteur: 1920 });
  return { plans: reprise.plans, visage: { source, piste, tailleMaxPct } };
}

/** D-24 : `null` : le message suit le chemin habituel. */
async function montageDepuisLeFil(video: Video, courante: { commande: CommandeFabrication; projetMontage?: unknown }, etat: EtatMonteur, demande: string, mots: MotHorodate[], confirmation: boolean): Promise<IssueLocale | null> {
  const vus = motsPourMonteur(mots, coupesActives(etat.facecam, etat.reglages.coupesDemandees));
  const ordres = ordresMontage(demande, { mots: vus, etat });
  // Les ordres des autres fiches (début de vidéo, règles retenues, « annule ») ne sont pas traités ici.
  const ici = (o: OrdreMontage) => ["regler", "voisin", "version", "format", "montage", "demander", "renvoi"].includes(o.sorte);
  if (!ordres || !ordres.every(ici)) return null;
  const questions = ordres.flatMap((o) => (o.sorte === "demander" ? [o.phrase] : []));
  if (questions.length) return { texte: questions.join(" ") };
  const premier = ordres[0];
  if (ordres.some((o) => o.sorte === "version")) {
    return premier.sorte === "version" && ordres.length === 1 ? revenirAVersion(video.id, premier.numero) : { texte: "Demandez le retour à une version dans un message à part." };
  }

  const actuelles = valeursDe(video, courante.commande);
  const voulues: Record<string, unknown> = {};
  const operations: OperationMontage[] = [];
  const remarques: string[] = [];
  const refus: string[] = [];
  for (const o of ordres) {
    if (o.sorte === "renvoi") refus.push(o.phrase);
    else if (o.sorte === "regler") Object.assign(voulues, o.valeurs);
    else if (o.sorte === "format") voulues.formats = ((voulues.formats ?? actuelles.formats) as RatioFacecam[]).filter((r) => !o.retirer.includes(r));
    else if (o.sorte === "voisin") {
      const crans: readonly string[] = CRANS[o.champ];
      const actuel = (voulues[o.champ] ?? actuelles[o.champ]) as string;
      const suivant = crans[crans.indexOf(actuel) + (o.sens === "plus" ? 1 : -1)];
      if (suivant) voulues[o.champ] = suivant;
      else refus.push(o.champ === "retouche" && actuel === "aucun" ? "C'est déjà « Aucun » sur le visage." : "C'est déjà le cran le plus loin dans ce sens.");
    } else if (o.sorte === "montage") {
      for (const op of o.operations) {
        const d = DISPONIBILITE_MONTAGE[op.type];
        if (d.rendu) operations.push(op);
        else refus.push(d.phrase);
      }
      if (o.remarque) remarques.push(o.remarque);
    }
  }

  // Un champ fermé à l'écran est refusé ici avec la même phrase ; une valeur déjà là n'est pas un changement.
  const { ouverts } = await ouvertureDesReglages();
  for (const cle of Object.keys(voulues) as CleReglage[]) {
    if (!ouverts.includes(cle)) refus.push(`${CHAMPS.find((c) => c.cle === cle)!.libelle} : Pas encore possible.`);
    else if (JSON.stringify(voulues[cle]) !== JSON.stringify(actuelles[cle])) continue;
    else refus.push("C'est déjà le cas.");
    delete voulues[cle];
  }
  const reglages = Object.keys(voulues).length ? (voulues as ReglagesEcran) : undefined;

  const r = appliquerMontage(etat, operations, { motsPrise: mots, dureePriseSec: mots.length ? mots[mots.length - 1].finSec : video.dureeCibleSec, ...(operations.some((o) => "debutMot" in o) ? await plansDeLaVersion(courante) : { plans: null }) });
  refus.push(...r.refus);
  const faits = r.faits.length ? [...r.faits, ...remarques] : [];
  const change = r.faits.length ? recalerPassages(r.etat) : undefined;
  const texte = [...faits, reglages ? phraseReglages(reglages) : "", ...refus].filter(Boolean).join(" ");
  if (!change && !reglages) return { texte };
  // D-24 : visage ou couleurs changés, et la planche avant / après possible (C-07).
  const apres = (reglages?.retouche || reglages?.look) && ouverts.includes("montrerVisage") ? "Regardez l'image avant / après dans « Ma vidéo »." : undefined;
  if (confirmation) return { texte, apres, proposer: { ...(change ? { etat: change } : {}), refus, lignes: { ...(reglages ? { reglages } : {}), ...(faits.length ? { montage: faits } : {}) } } };
  try {
    const v = await lancerAction(video.id, { etat: change, reglages }, `Monteur : ${demande}`);
    return { texte: [texte, quandPrete(v.pretVers)].filter(Boolean).join(" "), apres, ...(v.versionId ? { versionId: v.versionId } : {}), ...(v.travailId ? { travailId: v.travailId } : {}) };
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return { texte: `Je n'ai pas pu lancer la nouvelle version : ${e.message}` };
  }
}

/** Les seules données que les six questions lisent ; une donnée absente reste absente. */
/** C-10 : l'avis de couleurs donné à la réception de CETTE prise (Apple Log, image très plate) ; réglage `facecam.avisLog`. */
async function avisDeCouleurs(videoId: Id, prises: CommandeFabrication["prises"]): Promise<string | null> {
  if ((await lireReglageFacecam("facecam.avisLog").catch(() => false)) !== true || !prises?.length) return null;
  const d = depots();
  const cles = new Set(prises.map((p) => p.cle));
  for (const t of await d.travaux.lister((x) => x.cibleId === videoId)) {
    const avis = (t.parametres as { avisEnvoi?: string } | undefined)?.avisEnvoi;
    if ((avis !== AVIS_LOG && avis !== AVIS_IMAGE_PLATE) || !t.versionId) continue;
    const version = await d.versions.obtenir(t.versionId);
    if (version?.commande?.prises?.some((p) => cles.has(p.cle))) return avis;
  }
  return null;
}

async function donneesReponse(videoId: Id, courante: { statut: StatutVersion; travailId?: Id }, choisie: { commande: CommandeFabrication; projetMontage?: unknown; travailId?: Id }): Promise<DonneesReponse> {
  const d = depots();
  const enCours = courante.statut === "en_fabrication" && courante.travailId ? await d.travaux.obtenir(courante.travailId) : null;
  const fait = choisie.travailId ? await d.travaux.obtenir(choisie.travailId) : null;
  const verifiee = Array.isArray((fait?.parametres as { chaine?: { constatsPrise?: unknown } } | undefined)?.chaine?.constatsPrise);
  const constats = fait ? constatsDeLaPrise(fait.parametres).map((c) => c.message) : [];
  const projet = choisie.projetMontage as (Record<string, unknown> & { controleFin?: { lignes?: DonneesReponse["lignes"] } }) | undefined;
  const heure = heurePrete(enCours?.finEstimee);
  return {
    avisLog: await avisDeCouleurs(videoId, choisie.commande.prises),
    enCours: enCours ? { etape: enCours.etapes.find((e) => e.statut === "en_cours")?.nom ?? "préparation", ...(heure ? { heure: heure.replace(/^Prête vers /, "") } : {}) } : null,
    constatsPrise: verifiee || constats.length ? constats : null,
    lignes: projet?.controleFin?.lignes ?? null,
    compteRendu: projet?.moteur === "montage-facecam" ? ({ entrees: choisie.commande.entrees ?? {}, projet, effetsRates: [], phraseCout: null } as NonNullable<DonneesReponse["compteRendu"]>) : null,
  };
}

const SORTES_EXPLIQUER = [["facecam.expliquer.ecranEnGrand", "ecran-en-grand"], ["facecam.expliquer.captureTelephone", "capture-telephone"], ["facecam.expliquer.jaugeChiffre", "jauge-chiffre"]] as const;

/** X-23 : tout éteint, rien n'est lu et la demande part chez Claude. */
async function expliquerDepuisLeFil(videoId: Id, commande: CommandeFabrication, etat: EtatMonteur, demande: string, mots: MotHorodate[], fil: EchangeMonteur[], confirmation: boolean): Promise<IssueLocale | null> {
  const allumees: CarteExpliquer["sorte"][] = [];
  for (const [cle, sorte] of SORTES_EXPLIQUER) if ((await lireReglageFacecam(cle).catch(() => false)) === true) allumees.push(sorte);
  if (!allumees.length) return null;
  const capacites = await capacitesDisponibles(allumees.map((s) => `carte.${s}`), "rendu");
  const possibles = new Set(allumees.filter((_, i) => capacites[i].etat === "disponible"));
  const miennes = await (await import("./captures-facecam")).capturesPourVideo(videoId);
  // X-25b : réglage éteint, `imagesAcceptees` ne lit rien et rend une liste vide.
  const images = await imagesAcceptees(videoId).catch(() => []);
  const captures = images.length ? [...miennes, ...(images as unknown as typeof miennes)] : miennes;
  const vus = motsPourMonteur(mots, coupesActives(etat.facecam, etat.reglages.coupesDemandees));
  const lu = ordresExpliquer(demande, { mots: vus, captures, passages: etat.facecam.passages as PassageMonteur[], possibles, fil: fil.slice(-12).map((m) => ({ de: m.de, texte: m.texte, le: m.le })) });
  if (!lu) return null;
  if ("dire" in lu) return { texte: lu.dire };
  const a = appliquerExpliquer(etat, lu.ordre, { mots: vus, nouvelId });
  if ("refus" in a) return { texte: a.refus };
  if (confirmation) return { texte: a.phrase, proposer: { etat: a.etat, lignes: { montage: [a.phrase] } } };
  const v = await nouvelleVersionOuRefus(videoId, entreesAvec(commande.entrees ?? {}, a.etat), `Monteur : ${demande}`);
  if (v.refus) return { texte: v.refus };
  return { texte: [a.phrase, quandPrete(v.pretVers)].filter(Boolean).join(" "), ...(v.versionId ? { versionId: v.versionId } : {}), ...(v.travailId ? { travailId: v.travailId } : {}) };
}

async function motDepuisLeFil({ geste, mot }: { geste: "ajouter" | "retirer"; mot: string }): Promise<string> {
  try {
    if (geste === "ajouter") {
      await ajouterMot(mot);
      return `${mot} est dans votre liste. Il servira à partir de la prochaine vidéo.`;
    }
    await retirerMot(mot);
    return `${mot} n'est plus dans votre liste.`;
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return e.message;
  }
}

/* D-25 : un geste à la fois par vidéo sur ses propositions (double clic, deux onglets). */
const propositionsEnCours = new Map<Id, Promise<unknown>>();
function unePropositionALaFois<T>(videoId: Id, f: () => Promise<T>): Promise<T> {
  const suite = (propositionsEnCours.get(videoId) ?? Promise.resolve()).catch(() => undefined).then(f);
  propositionsEnCours.set(videoId, suite);
  const fin = () => {
    if (propositionsEnCours.get(videoId) === suite) propositionsEnCours.delete(videoId);
  };
  void suite.then(fin, fin);
  return suite;
}

async function changerEchange(videoId: Id, echangeId: Id, change: (e: EchangeMonteur) => EchangeMonteur): Promise<void> {
  await ecrireParametre(CLE_FIL(videoId), (await filEntier(videoId)).map((e) => (e.id === echangeId ? change(e) : e)));
}

/** La proposition appartient au fil de CETTE vidéo. */
async function propositionDuFil(videoId: Id, propositionId: Id): Promise<EchangeMonteur & { proposition: Proposition }> {
  const e = (await filEntier(videoId)).find((x) => x.proposition?.id === propositionId);
  if (!e?.proposition) throw new ErreurStudio("INTROUVABLE", "Cette proposition n'existe plus.");
  return e as EchangeMonteur & { proposition: Proposition };
}

export async function retirerLigneProposition(videoId: Id, propositionId: Id, ligneId: string): Promise<Proposition> {
  await exigerSession();
  return unePropositionALaFois(videoId, async () => {
    const e = await propositionDuFil(videoId, propositionId);
    if (e.proposition.etat !== "prete") throw new ErreurStudio("DEJA_TRAITEE", "Cette proposition n'attend plus.");
    const proposition = retirerLigne(e.proposition, ligneId);
    await changerEchange(videoId, e.id, (x) => ({ ...x, proposition }));
    return proposition;
  });
}

/** « Oublier » : la proposition ne se lance plus ; rien n'est changé. */
export async function oublierProposition(videoId: Id, propositionId: Id): Promise<Proposition> {
  await exigerSession();
  return unePropositionALaFois(videoId, async () => {
    const e = await propositionDuFil(videoId, propositionId);
    if (e.proposition.etat !== "prete") throw new ErreurStudio("DEJA_TRAITEE", "Cette proposition n'attend plus.");
    const proposition: Proposition = { ...e.proposition, etat: "remplacee" };
    await changerEchange(videoId, e.id, (x) => sansLaSuite({ ...x, proposition }));
    return proposition;
  });
}

const RELUE = "La vidéo a changé, je relis votre demande.";

/** « Lancer » : UNE version, sans nouvel appel à Claude ; la vidéo a changé entre-temps : le message est relu. */
export async function lancerProposition(videoId: Id, propositionId: Id): Promise<(Lancee & { couverture?: string }) | { relue: Proposition }> {
  await exigerSession();
  if ((await lireReglageFacecam("facecam.chat.confirmation").catch(() => false)) !== true) throw new ErreurStudio("INDISPONIBLE", "La confirmation n'est plus active : redites votre demande.");
  return unePropositionALaFois(videoId, async () => {
    const e = await propositionDuFil(videoId, propositionId);
    const p = e.proposition;
    if (p.etat === "lancee") return { ...(e.travailId ? { travailId: e.travailId } : {}), ...(e.versionId ? { versionId: e.versionId } : {}) };
    if (p.etat !== "prete" || !e.suite) throw new ErreurStudio("PERIMEE", "Cette proposition n'attend plus.");
    const { courante } = await versionCourante(videoId);
    if (courante.id !== p.versionDepart) {
      await changerEchange(videoId, e.id, (x) => sansLaSuite({ ...x, proposition: { ...p, etat: "perimee" } }));
      const { monteur } = await discuterAvecMonteur(videoId, p.message, e.suite.remarques ? { remarques: e.suite.remarques } : {});
      await changerEchange(videoId, monteur.id, (x) => ({ ...x, texte: `${RELUE} ${x.texte}` }));
      const relue = monteur.proposition;
      if (!relue) throw new ErreurStudio("PERIMEE", "La vidéo a changé : redites votre demande.");
      return { relue };
    }
    const action = aLancer(p, e.suite);
    if (!action) throw new ErreurStudio("RIEN_A_LANCER", "Plus rien à lancer.");
    // Un échec du lancement (crédit, place) laisse la proposition prête, avec sa raison.
    for (const { cle, contenu } of e.suite.aDeposer) await deposerJsonGz(cle, contenu);
    const v: Lancee = action.etat || action.reglages || action.formats || action.changements ? await lancerAction(videoId, action, `Monteur : ${p.message}`) : {};
    // Le titre de couverture ne change qu'ici, après la version : un lancement refusé ne touche à rien.
    const couverture = action.couverture && e.suite.titreCouverture ? await changerTitreCouverture(videoId, e.suite.titreCouverture) : undefined;
    const ids = { ...(v.travailId ? { travailId: v.travailId } : {}), ...(v.versionId ? { versionId: v.versionId } : {}) };
    await changerEchange(videoId, e.id, (x) => sansLaSuite({ ...x, ...ids, ...(couverture ? { texte: `${x.texte} ${couverture}` } : {}), proposition: { ...p, etat: "lancee", ...(v.versionId ? { versionId: v.versionId } : {}) } }));
    if (e.suite.garderPourLesProchaines) await ajouterHabitude(p.message);
    return { ...ids, ...(v.pretVers ? { pretVers: v.pretVers } : {}), ...(couverture ? { couverture } : {}) };
  });
}

/** D-16c : « non » à la scène. Toute proposition qui attendait « Lancer » pour la poser est périmée. */
export async function perimerPropositionsDeScene(videoId: Id): Promise<void> {
  await exigerSession();
  await unePropositionALaFois(videoId, async () => {
    for (const e of await filEntier(videoId)) {
      const pose = e.proposition?.etat === "prete" && e.proposition.lignes.some((l) => l.source && "animations" in l.source && l.source.animations.some((r) => r.type === "ajouter" && r.plaquette.modele === MODELE_SCENE));
      if (!pose) continue;
      await changerEchange(videoId, e.id, (x) => sansLaSuite({ ...x, proposition: { ...x.proposition!, etat: "perimee" } }));
    }
  });
}

/** « annule » : la proposition en attente, sinon la fabrication en cours, sinon la version d'avant. */
async function annulerDepuisLeFil(videoId: Id, sorte: "annuler" | "avant"): Promise<string> {
  const attente = (await filEntier(videoId)).findLast((e) => e.proposition?.etat === "prete");
  if (attente && sorte === "annuler") {
    await changerEchange(videoId, attente.id, (x) => sansLaSuite({ ...x, proposition: { ...x.proposition!, etat: "remplacee" } }));
    return "C'est oublié : rien n'est changé.";
  }
  try {
    const { courante, choisie } = await versionCourante(videoId);
    if (courante.statut === "en_fabrication" && courante.travailId) {
      await annulerTravail(courante.travailId);
      // L'arrêt marque la VIDÉO « annulée », même pour une retouche d'une vidéo prête : elle redevient prête.
      if (choisie.statut === "prete") await sousVerrouVideo(videoId, async () => void (await depots().videos.modifier(videoId, { statut: "prete" })));
      return "J'arrête. Votre vidéo reste comme elle est.";
    }
    await revenirVersionAvant(videoId);
    return "Je reviens à la version d'avant.";
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return e.message;
  }
}

/* ------------------------------------------------------------------ */
/* Ce qui change les entrées sans passer par l'état du montage         */
/* ------------------------------------------------------------------ */

const PAS_ENCORE = "Pas encore possible.";
const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

function avecChangement(entrees: Record<string, unknown>, c: ChangementEntrees): Record<string, unknown> {
  if ("animations" in c) return { ...entrees, facecamAnimationRetouches: [...lireRetouches(entrees), ...c.animations] };
  if ("ouverture" in c) return avecOuverture(entrees, c.ouverture);
  if ("bruitages" in c) {
    if (c.bruitages === "remettre") {
      const { facecamBruitagesAvant: _avant, ...reste } = entrees;
      void _avant;
      return reste;
    }
    return { ...entrees, facecamBruitagesAvant: c.niveauAvant };
  }
  return c.entrees === "relire" ? avecRelectureDemandee(entrees) : entreesPourLogos(entrees, c.entrees === "sans-logos" ? "aucun" : "remettre");
}

/** La porte de D-25 : proposé quand la confirmation est allumée, sinon UNE version. */
async function changerEntrees(videoId: Id, entrees: Record<string, unknown>, c: ChangementEntrees, x: { texte: string; ligne: string; consigne: string; confirmation: boolean; choix?: Parameters<typeof nouvelleVersion>[3] }): Promise<IssueLocale> {
  if (x.confirmation) return { texte: x.texte, proposer: { lignes: { changement: { texte: x.ligne, source: c } } } };
  const v = await nouvelleVersionOuRefus(videoId, avecChangement(entrees, c), `Monteur : ${x.consigne}`, x.choix);
  if (v.refus) return { texte: v.refus };
  return { texte: [x.texte, quandPrete(v.pretVers)].filter(Boolean).join(" "), ...(v.versionId ? { versionId: v.versionId } : {}), ...(v.travailId ? { travailId: v.travailId } : {}) };
}

/** D-24c. `null` : le réglage de cet ordre est éteint, la demande suit son chemin. Aucune réponse n'écrit un montant. */
async function versionDepuisLeFil(courante: { commande: CommandeFabrication; projetMontage?: unknown }, o: OrdreVersion, demande: string, plafondAtteint: boolean, confirmation: boolean, videoId: Id): Promise<IssueLocale | null> {
  const allume = async (cle: string) => (await lireReglageFacecam(cle).catch(() => false)) === true;
  const entrees = courante.commande.entrees ?? {};
  const porte = { consigne: demande, confirmation };
  try {
    switch (o.sorte) {
      case "relire": {
        if (!(await allume("facecam.relectureDeuxPasses"))) return { texte: PAS_ENCORE };
        const deja = (courante.projetMontage as { relecture?: { passes?: number; corriges?: number; retires?: number; raison?: string } } | undefined)?.relecture;
        if (deja?.passes && deja.raison !== "sans-reponse") {
          const faits = [deja.corriges ? pluriel(deja.corriges, "défaut corrigé", "défauts corrigés") : "", deja.retires ? pluriel(deja.retires, "élément retiré", "éléments retirés") : ""].filter(Boolean).join(", ");
          return { texte: `Cette version est déjà relue : ${faits || "rien à corriger"}.` };
        }
        if (plafondAtteint) return { texte: "Le budget du mois est atteint : je ne peux pas la relire maintenant." };
        const sansImage = modeImagesClaude(await lireReglageFacecam("facecam.imagesClaude").catch(() => null)) === "aucune";
        const ligne = sansImage ? "Relire la vidéo avec mes mesures seulement : aucune image ne part." : "Relire la vidéo et corriger ce qui cloche.";
        return changerEntrees(videoId, entrees, { entrees: "relire" }, { ...porte, ligne, texte: ligne, choix: { relire: true } });
      }
      case "logos": {
        if (!(await allume("logosOutils.actif"))) return { texte: PAS_ENCORE };
        const aucun = o.geste === "aucun";
        const ligne = aucun ? "Enlever tous les logos de cette vidéo." : "Remettre les logos permis.";
        return changerEntrees(videoId, entrees, { entrees: aucun ? "sans-logos" : "avec-logos" }, { ...porte, ligne, texte: ligne });
      }
      case "logo": {
        if (!(await allume("logosOutils.actif"))) return { texte: PAS_ENCORE };
        if (o.geste === "enlever") return { texte: "Pour cette vidéo, je peux enlever tous les logos : dites « aucun logo ». Pour ne plus jamais montrer celui-ci, refusez-le dans « Mon style »." };
        const nu = (t: string) => sansAccents(t).replace(/[^a-z0-9]/g, "");
        const logo = (await listerLogos()).find((l) => nu(l.nom) === nu(o.nom));
        if (logo && (logo.etat === "accepte" || logo.etat === "deja-accepte")) return { texte: `Il s'affiche quand vous dites ${logo.nom}.` };
        return { texte: logo && (logo.etat === "a-valider" || logo.etat === "dessin-change" || logo.etat === "refuse") ? "Il attend votre accord dans « Mon style »." : "Cette marque ne le permet pas." };
      }
      case "seuil":
        if (!(await allume("facecam.coutNonBloquant"))) return { texte: PAS_ENCORE };
        await reglerSeuilAlerte(o.centimes);
        return { texte: "C'est noté : je vous préviens au-delà, sans jamais arrêter une vidéo." };
      case "avant-apres": {
        const possible = (await ouvertureDesReglages()).ouverts.includes("montrerVisage");
        return possible ? { texte: "Le voici, dans la page.", voir: "avant-apres" } : { texte: "Je n'ai pas ces images pour cette vidéo." };
      }
    }
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return { texte: e.message };
  }
}

/* X-25b : le chat cherche ; la réponse « oui » ou « non » se donne sur la carte, jamais par message. */
async function imageDepuisLeFil(videoId: Id, o: OrdreImage, fil: EchangeMonteur[]): Promise<IssueLocale> {
  if (o.type === "dire") return { texte: o.phrase };
  // « Une autre » : les derniers mots cherchés, relus dans le fil de cette vidéo. Jamais les mots de la vidéo.
  const mots = o.type === "proposer" ? o.mots : fil.filter((m) => m.de === "will").map((m) => ordreImage(m.texte, {})).findLast((x) => x?.type === "proposer")?.mots;
  if (!mots) return { texte: "Une image de quoi ? Un à cinq mots." };
  try {
    const { etat } = await chercherImages(videoId, mots);
    if (etat === "controle") return { texte: `J'ai cherché « ${mots} ». Rien n'entre dans la vidéo sans votre oui, sur la carte de l'image.` };
    if (etat === "echec") return { texte: "La recherche n'a pas abouti : réessayez plus tard." };
    const { BANQUES_IMAGES, banqueOuverte } = await import("@/fournisseurs/illustration/images-libres");
    return { texte: BANQUES_IMAGES.some((b) => banqueOuverte(b)) ? "Je n'ai rien trouvé. Essayez d'autres mots." : "Les conditions des banques d'images ne sont pas encore relues." };
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return { texte: e.message };
  }
}

/**
 * X-25b, étape 6 : le « oui » donné sur la carte pose l'image, à l'instant dit, par la même porte qu'une capture (carte
 * « écran en grand »). Jamais avant la première version ; passage pris : l'image reste acceptée, la phrase le dit.
 * À appeler par l'action qui enregistre le « oui ».
 */
export async function poserImageAcceptee(videoId: Id, imageId: string, instantSec?: number): Promise<{ phrase: string; travailId?: Id }> {
  await exigerSession();
  const image = (await imagesAcceptees(videoId)).find((i) => i.id === `${PREFIXE_IMAGE}${imageId}`);
  if (!image) return { phrase: PAS_ENCORE };
  if (!(await capacitesDisponibles(["carte.ecran-en-grand"], "rendu")).every((c) => c.etat === "disponible")) return { phrase: "Image acceptée. Elle ne peut pas encore entrer dans la vidéo." };
  if (instantSec === undefined || !Number.isFinite(instantSec) || instantSec < 0) return { phrase: "Image acceptée. Où la mettre ? Placez le lecteur au moment voulu, puis répondez de nouveau." };
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  const vus = motsPourMonteur(await transcription(etat.facecam.transcriptionCle), coupesActives(etat.facecam, etat.reglages.coupesDemandees));
  const montes = vus.filter((m) => m.monteeSec !== null).sort((a, b) => a.monteeSec! - b.monteeSec!);
  const premier = montes.find((m) => m.monteeSec! + (m.finPriseSec - m.debutPriseSec) > instantSec) ?? montes.at(-1);
  if (!premier) return { phrase: "Image acceptée. Je n'ai pas les mots de cette vidéo pour la placer." };
  const dernier = montes.findLast((m) => m.monteeSec! < premier.monteeSec! + 3 && m.monteeSec! >= premier.monteeSec!)!;
  const a = appliquerExpliquer(etat, carteDeLImage(image, { debutMot: vus.indexOf(premier), finMot: vus.indexOf(dernier) }), { mots: vus, nouvelId });
  if ("refus" in a) return { phrase: `Image acceptée. ${a.refus}` };
  if ((await lireReglageFacecam("facecam.chat.confirmation").catch(() => false)) === true) {
    const proposition: Proposition = { id: nouvelId("prop"), versionDepart: courante.id, message: "Image d'Internet acceptée", lignes: lignesDe({ dits: [], resumes: [], refus: [], demandes: [], montage: [a.phrase] }), etat: "prete" };
    await ajouterAuFil(videoId, { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: COMPRIS, proposition, suite: { etatApres: a.etat, aDeposer: [], garderPourLesProchaines: false } });
    return { phrase: "Image acceptée : il reste à appuyer sur « Lancer »." };
  }
  const v = await nouvelleVersionOuRefus(videoId, entreesAvec(entrees, a.etat), "Image d'Internet acceptée");
  return v.refus ? { phrase: v.refus } : { phrase: [a.phrase, quandPrete(v.pretVers)].filter(Boolean).join(" "), ...(v.travailId ? { travailId: v.travailId } : {}) };
}

/**
 * D-16c : la porte des autres ordres, pour la scène acceptée ou retirée. Confirmation allumée : proposée à « Lancer »
 * (`posee` faux) ; sinon UNE version, l'ancienne reste.
 */
export async function poserAnimationAcceptee(videoId: Id, retouches: RetoucheAnimation[], phrase: string): Promise<{ phrase: string; posee: boolean }> {
  await exigerSession();
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const changement: ChangementEntrees = { animations: retouches };
  if ((await lireReglageFacecam("facecam.chat.confirmation").catch(() => false)) === true) {
    const proposition: Proposition = { id: nouvelId("prop"), versionDepart: courante.id, message: phrase, lignes: lignesDe({ dits: [], resumes: [], refus: [], demandes: [], changement: { texte: phrase, source: changement } }), etat: "prete" };
    await ajouterAuFil(videoId, { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: COMPRIS, proposition, suite: { etatApres: etatDe(entrees), aDeposer: [], garderPourLesProchaines: false } });
    return { phrase: "Il reste à appuyer sur « Lancer ».", posee: false };
  }
  const v = await nouvelleVersionOuRefus(videoId, avecChangement(entrees, changement), `Monteur : ${phrase}`);
  return v.refus ? { phrase: v.refus, posee: false } : { phrase: [phrase, quandPrete(v.pretVers)].filter(Boolean).join(" "), posee: true };
}

/** D-16c : les phrases sur la scène inventée. « proposer » ne cherche rien : une dépense part d'un bouton. */
async function sceneDepuisLeFil(video: Video, commande: CommandeFabrication, demande: string, confirmation: boolean): Promise<IssueLocale | null> {
  const ordre = ordreScene(demande);
  if (!ordre) return null;
  // Chargé à la demande : le service de la scène appelle le monteur (pas de cycle au chargement).
  const service = await import("./scene-inventee-facecam");
  if (!(await service.scenesOuvertes())) return null;
  if ("type" in ordre && ordre.type === "proposer") return { texte: "Le bouton « Inventer une scène » est sous votre vidéo." };
  const retouches = await service.retouchesDeRetrait(video.id);
  if ("dire" in ordre) return retouches ? { texte: ordre.dire } : null;
  if (!retouches) return { texte: "Il n'y a pas de scène inventée dans cette vidéo." };
  return changerEntrees(video.id, commande.entrees ?? {}, { animations: retouches }, { texte: "J'ai enlevé la scène.", ligne: "J'ai enlevé la scène.", consigne: demande, confirmation });
}

/** X-38 : la recherche, et rien d'autre : les vidéos se créent depuis la page, cases cochées. */
async function extraitsDepuisLeFil(videoId: Id, geste: "proposer" | "modifier"): Promise<string> {
  if ((await lireReglageFacecam("facecam.extraitsCourts").catch(() => false)) !== true) return PAS_ENCORE;
  if (geste === "modifier") return "Pas encore possible par message : cochez ceux que vous voulez, puis corrigez chaque vidéo à part.";
  try {
    const vue = await (await import("./extraits-facecam")).proposerExtraits(videoId);
    if (vue.etat === "prise-courte") return "Votre prise fait moins de 3 minutes : je n'en tire pas d'extraits.";
    if (!vue.propositions.length) return "Rien d'assez clair, seul, pour en faire un extrait.";
    return `Extraits possibles : ${vue.propositions.map((e, i) => `${i + 1}. « ${e.debut} » (${e.raison})`).join(" ")} Rien n'est créé.`;
  } catch (e) {
    if (!(e instanceof ErreurStudio)) throw e;
    return e.message;
  }
}

/** D-23b, étape 6 : « coupe les bruitages », « remets-les ». Réglage éteint ou autre demande : `null`. */
async function bruitagesDepuisLeFil(video: Video, commande: CommandeFabrication, ops: NonNullable<ReturnType<typeof ordresSimples>>, demande: string, confirmation: boolean): Promise<IssueLocale | null> {
  const [op] = ops;
  if (ops.length !== 1 || op?.type !== "volumeBruitages" || (op.sens !== "couper" && op.sens !== "remettre")) return null;
  if (!(await ouvertureDesReglages()).ouverts.includes("volumeBruitages")) return null;
  const entrees = commande.entrees ?? {};
  const coupes = commande.styles.styleVerrouille?.bruitages?.niveau === "aucun";
  if (op.sens === "couper" && (coupes || !commande.styles.styleVerrouille?.bruitages)) return { texte: "Les bruitages sont déjà coupés." };
  if (op.sens === "remettre" && !entrees.facecamBruitagesAvant) return { texte: coupes ? "Je n'ai pas de bruitages à remettre pour cette vidéo." : "Les bruitages sont déjà là." };
  const phrase = op.sens === "couper" ? "Je coupe les bruitages de cette vidéo." : "Je remets les bruitages de cette vidéo.";
  const changement = op.sens === "couper" ? { bruitages: "couper" as const, niveauAvant: commande.styles.styleVerrouille!.bruitages!.niveau } : { bruitages: "remettre" as const };
  return changerEntrees(video.id, entrees, changement, { texte: phrase, ligne: phrase, consigne: demande, confirmation, ...(await choixBruitages(commande, op.sens)) });
}

/** Le niveau de CETTE vidéo : « aucun », ou celui d'avant ; seul le mixage est refait. */
async function choixBruitages(commande: CommandeFabrication, geste: "couper" | "remettre"): Promise<{ choix: Parameters<typeof nouvelleVersion>[3] }> {
  const style = commande.styles.styleVerrouille!;
  const niveau = geste === "couper" ? ("aucun" as const) : (commande.entrees?.facecamBruitagesAvant as NonNullable<typeof style.bruitages>["niveau"]);
  const styles = { ...commande.styles, styleVerrouille: { ...style, bruitages: { ...style.bruitages!, niveau } }, styleOrigine: { ...commande.styles.styleOrigine, "bruitages.niveau": "video" as const } };
  return { choix: { styles } };
}

/** D-23b : ce qui est à l'écran (bloc gardé, retouches pas encore jouées) ; `null` : réglage éteint ou pas d'animations. */
async function animationsDeLaVersion(video: Video, commande: CommandeFabrication, vus: ReturnType<typeof motsPourMonteur>) {
  if ((await lireReglageFacecam("facecam.animation.etape").catch(() => false)) !== true) return null;
  const { courante } = await versionCourante(video.id);
  const gardee = (lireReprise(courante.projetMontage as never) as { animation?: { bloc?: unknown; rejouees?: number; retirees?: PlaquetteAncree[] } } | undefined)?.animation;
  const bloc = lireBlocAnimation(gardee?.bloc);
  if (!bloc) return null;
  const mots = vus.filter((m) => m.monteeSec !== null).sort((a, b) => a.monteeSec! - b.monteeSec!).map((m) => ({ mot: m.mot, debutSec: m.monteeSec!, finSec: m.monteeSec! + (m.finPriseSec - m.debutPriseSec), priseSec: m.debutPriseSec }));
  const entrees = commande.entrees ?? {};
  const faites = lireRetouches(entrees);
  // Les retouches que le bloc gardé a déjà reçues ne sont pas rejouées.
  const actuel = appliquerRetouches({ bloc, reserve: [], retouches: faites.slice(gardee?.rejouees ?? 0), mots }).bloc;
  // Retirées par les versions d'avant (gardées dans l'état), puis par les ordres pas encore joués.
  const neuves = faites.slice(gardee?.rejouees ?? 0);
  const retirees = [...(gardee?.retirees ?? []), ...bloc.plaquettes.filter((p) => neuves.some((r: RetoucheAnimation) => r.type === "retirer" && r.id === p.id))].filter(
    (p) => !actuel.plaquettes.some((q) => q.modele === p.modele && q.motDebut === p.motDebut),
  );
  return { bloc, mots, actuel, retirees };
}

/**
 * D-23b : « enlève l'animation à 0:20 ». Réglages éteints, version sans animations, ou autre demande : `null`.
 * Aucune consigne : l'état change dans les entrées, « annule » rend la version d'avant.
 */
async function animationDepuisLeFil(video: Video, commande: CommandeFabrication, demande: string, vus: ReturnType<typeof motsPourMonteur>, confirmation: boolean): Promise<IssueLocale | null> {
  const vue = await animationsDeLaVersion(video, commande, vus);
  if (!vue) return null;
  const { mots, actuel, retirees } = vue;
  const entrees = commande.entrees ?? {};
  const etat = etatDe(entrees);
  const occupes = etat.facecam.passages.map((p) => ({ debutSec: p.debutSec, finSec: p.finSec }));
  const lu = lireOrdreAnimation(demande, { vues: animationsVues(actuel, mots), mots, niveau: niveauDeLaCommande(commande), dureeSec: mots.at(-1)?.finSec ?? 0, occupes, retirees, mouvementUni: marqueAnimation(entrees)?.mouvementUni === 1 });
  if (!lu) return null;
  if ("dire" in lu) return { texte: lu.dire };
  return changerEntrees(video.id, entrees, { animations: lu.retouches }, { texte: lu.phrase, ligne: lu.phrase, consigne: demande, confirmation });
}

/* ------------------------------------------------------------------ */
/* La phrase passée au début (X-33b)                                   */
/* ------------------------------------------------------------------ */

const TITRE_OUVERTURE = "ouverture-";
const TITRE_SEC = 3;

/** Les entrées avec (ou sans) la phrase devant, son titre posé (ou retiré), et les passages recalés. */
function avecOuverture(entrees: Record<string, unknown>, ouverture: OuvertureFacecam | "origine"): Record<string, unknown> {
  const etat = etatDe(entrees);
  const { ouverture: _avant, ...coupes } = etat.facecam.coupes;
  void _avant;
  const facecam = {
    ...etat.facecam,
    coupes: ouverture === "origine" ? coupes : { ...coupes, ouverture },
    passages: etat.facecam.passages.filter((p) => !p.id.startsWith(TITRE_OUVERTURE)),
  };
  return entreesAvec(entrees, recalerPassages({ ...etat, facecam }));
}

/** La carte « titre » de trois secondes sur le premier mot de la phrase ; `null` : une carte est déjà là. */
function titrer(entrees: Record<string, unknown>, ouverture: OuvertureFacecam, dits: MotHorodate[]): Record<string, unknown> | null {
  const etat = etatDe(entrees);
  const vus = motsPourMonteur(dits, coupesActives(etat.facecam, etat.reglages.coupesDemandees));
  const montes = vus.filter((m) => m.monteeSec !== null && m.debutPriseSec >= ouverture.debutSec - 0.05 && m.finPriseSec <= ouverture.finSec + 0.05);
  const premier = montes[0];
  if (!premier) return null;
  const dernier = montes.findLast((m) => m.monteeSec! <= premier.monteeSec! + TITRE_SEC) ?? premier;
  const op: OperationFacecam = { type: "ajouterCarte", debutMot: vus.indexOf(premier), finMot: vus.indexOf(dernier), modele: "titre" as ModeleCarte, textes: [ouverture.titre], html: null, disposition: "plein-ecran", description: `Titre du début : ${ouverture.titre}`, animationGardeeId: null };
  const a = appliquerOperations(etat, [op], { mots: vus, dureePriseSec: dits.at(-1)!.finSec, origine: "demande", nouvelId: (p) => `${TITRE_OUVERTURE}${nouvelId(p)}`, cleCarte: () => "" });
  return a.etat.facecam.passages.length > etat.facecam.passages.length ? entreesAvec(entrees, a.etat) : null;
}

/**
 * X-33b : le choix refait la vidéo. Même choix qu'à l'écran : aucune version. Lancement refusé : l'ancien choix reste.
 * `versionId` absent : rien à refaire ou seulement proposé dans le fil.
 */
export async function appliquerOuverture(videoId: Id, choix: Ouverture | "origine"): Promise<{ versionId?: Id; propose?: true; phrase?: string }> {
  await exigerSession();
  if ((await lireReglageFacecam("facecam.ouvertureForte").catch(() => false)) !== true) return {};
  return unePropositionALaFois(videoId, async () => {
    const { courante } = await versionCourante(videoId);
    const entrees = courante.commande.entrees ?? {};
    const actuelle = lireEntreesFacecam(entrees).coupes.ouverture;
    const voulue = choix === "origine" ? ("origine" as const) : { debutSec: choix.debutPriseSec, finSec: choix.finPriseSec, titre: choix.titre };
    if (voulue === "origine" ? !actuelle : actuelle?.debutSec === voulue.debutSec && actuelle.finSec === voulue.finSec && actuelle.titre === voulue.titre) return {};
    let changees = avecOuverture(entrees, voulue);
    let phrase: string | undefined;
    if (voulue !== "origine" && niveauDeLaCommande(courante.commande) !== "aucun") {
      const titrees = titrer(changees, voulue, (await motsDeLaPrise(entrees)).mots);
      if (titrees) changees = titrees;
      else phrase = "Une carte est déjà à cet endroit : je n'ai pas posé de titre.";
    }
    const dit = voulue === "origine" ? "Reprendre votre début." : `Commencer par « ${(choix as Ouverture).phrase} ».`;
    if ((await lireReglageFacecam("facecam.chat.confirmation").catch(() => false)) === true) {
      const proposition: Proposition = { id: nouvelId("prop"), versionDepart: courante.id, message: dit, lignes: lignesDe({ dits: [], resumes: [], refus: [], demandes: [], changement: { texte: [dit, phrase].filter(Boolean).join(" "), source: { ouverture: voulue } } }), etat: "prete" };
      await ajouterAuFil(videoId, { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: COMPRIS, proposition, suite: { aDeposer: [], garderPourLesProchaines: false } });
      return { propose: true as const, ...(phrase ? { phrase } : {}) };
    }
    const v = await nouvelleVersion(videoId, changees, `Monteur : ${dit}`);
    return { versionId: v.versionId, ...(phrase ? { phrase } : {}) };
  });
}

/* ------------------------------------------------------------------ */
/* Couverture et nom de la vidéo (test en prod du 11/10)               */
/* ------------------------------------------------------------------ */

/** La couverture que Will voit : titre de la miniature choisie, écrit ou non sur l'image ; null : aucune. */
async function couvertureDe(miniatureId: Id | undefined): Promise<CouvertureMonteur | null> {
  const m = miniatureId ? await depots().miniatures.obtenir(miniatureId) : null;
  return m ? { titre: m.titre, ecrite: !!m.incrustee } : null;
}

/** Tout ce que la vidéo montée affiche ou dit (éléments posés, cartes automatiques, mots) : pour savoir où est un texte. */
function textesDeLaVideo(etat: EtatMonteur, mots: MotHorodate[]): string {
  return [JSON.stringify(etat.facecam.passages), JSON.stringify(cartesAutoActives(etat)), mots.map((m) => m.mot).join(" ")].join(" ");
}

/**
 * Change le titre de la couverture : l'image de la miniature choisie est refaite (service miniatures existant,
 * l'ancienne image reste), SANS montage. Rend la phrase pour Will : ce qui est affiché, ou pourquoi rien n'a changé.
 */
async function changerTitreCouverture(videoId: Id, texte: string): Promise<string> {
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  const m = video?.miniatureChoisieId ? await d.miniatures.obtenir(video.miniatureChoisieId) : null;
  if (!m) return "Cette vidéo n'a pas encore d'image de couverture : rien à changer. Elle se choisit dans l'onglet Miniature.";
  try {
    await choisirMiniature(videoId, m.id, texte);
  } catch (e) {
    // Par son nom : l'erreur vient du service miniatures (chargé à part, par import dynamique dans `videos.ts`).
    if (!(e instanceof ErreurStudio || (e instanceof Error && e.name === "ErreurStudio"))) throw e;
    return `Je n'ai pas changé la couverture : ${e.message.charAt(0).toLowerCase()}${e.message.slice(1)} Vous la retrouvez dans l'onglet Miniature.`;
  }
  const apres = await d.miniatures.obtenir(m.id);
  return `La couverture affiche maintenant « ${apres?.titre ?? texte} ».`;
}

/**
 * Demandes faites sans Claude et sans montage : renommer la vidéo dans le studio ; retirer un texte (code interne,
 * texte cité) que Will voit sur la couverture et qui n'est pas dans la vidéo montée. Null : le monteur s'en occupe.
 */
async function demandeHorsMontage(videoId: Id, demande: string, ctx: { couverture: CouvertureMonteur | null; nomVideo: string; precedentWill?: string; textesVideo: string }): Promise<string | null> {
  const renommage = demandeRenommage(demande);
  if (renommage) {
    if (!renommage.nom) return "Le nom de la vidéo dans le studio se change dans sa fiche : menu en haut, « Renommer ». Ou dites « renomme la vidéo en … ». La couverture et la vidéo montée ne changent pas.";
    await renommerVideo(videoId, renommage.nom);
    return `La vidéo s'appelle maintenant « ${renommage.nom} » dans le studio. La couverture et la vidéo montée ne changent pas.`;
  }
  const nouveau = couvertureSansTexte(demande, ctx.precedentWill, ctx.couverture, ctx.textesVideo);
  if (!nouveau) return null;
  const texte = await changerTitreCouverture(videoId, nouveau);
  // Le nom dans le studio garde le code : Will sait comment le changer (jamais fait à sa place).
  const nomAvecCode = codesInternes(ctx.couverture!.titre).some((c) => ctx.nomVideo.includes(c));
  return [`Ce texte est sur la couverture (l'image affichée avant la lecture), pas dans la vidéo montée.`, texte, nomAvecCode ? `Le nom de la vidéo dans le studio reste « ${ctx.nomVideo} » : dites « renomme la vidéo en … » pour le changer.` : undefined].filter(Boolean).join(" ");
}

/**
 * Vérif V1 : les points d'une demande qui ne vont PAS au monteur (Claude) — options payantes (carte de confirmation)
 * et sous-titres (correction directe) — et le reste du message. Une demande d'un seul point payant garde son ancien
 * chemin (`payantes` vide, tout le message est lu comme avant).
 */
export function separerDemande(message: string, ordresAllumes = false): { reste: string; payantes: string[]; sousTitres: string[] } {
  const points = decouperDemande(message).flatMap((p) => (morceauxEt(p).length > 1 && morceauxEt(p).some((m) => optionsPayantesDemandees(m).some((x) => x !== "effet-realiste-ia")) ? morceauxEt(p) : [p]));
  // D-23 : réglage allumé, seul le remplacement d'un mot garde la voie directe ; le reste va au monteur.
  const sousTitres = points.filter((p) => estDemandeSousTitres(p) && (!ordresAllumes || !!remplacementSousTitres(p)));
  const payantes = points.filter((p) => !sousTitres.includes(p) && optionsPayantesDemandees(p).some((x) => x !== "effet-realiste-ia"));
  const autres = points.filter((p) => !sousTitres.includes(p) && !payantes.includes(p));
  if (!sousTitres.length && (!payantes.length || !autres.length)) return { reste: message, payantes: [], sousTitres: [] };
  // Sans autre point, les points payants restent le message (lus comme avant : carte de confirmation).
  return { reste: (autres.length ? autres : payantes).join(". "), payantes: autres.length ? payantes : [], sousTitres };
}

/* ------------------------------------------------------------------ */
/* Sous-titres depuis le fil (vérif V1)                                */
/* ------------------------------------------------------------------ */

const sansAccents = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const estDemandeSousTitres = (t: string) => /\bsous[- ]?titres?\b|\bsous[- ]?titrage\b/.test(sansAccents(t));
const motNu = (m: string) => sansAccents(m).replace(/[^a-z0-9]/g, "");

/** « écris Certifexemple et pas Calliopi », « remplace Calliopi par Certifexemple » → { ancien, nouveau } ; null sinon. */
export function remplacementSousTitres(point: string): { ancien: string; nouveau: string } | null {
  const t = point.replace(/\b(?:dans|sur|pour)\s+(?:les|le|mes|tes)\s+sous[- ]?titr\w*\s*,?/gi, " ").replace(/\bsous[- ]?titr\w*\s*:?/gi, " ");
  const g = "[«“\"']?\\s*([^«»“”\"]+?)\\s*[»”\"']?";
  const ecris = new RegExp(`(?:^|\\s)(?:[ée]cris|[ée]crit|[ée]crire|mets|met|marque)\\s+${g}\\s+(?:et pas|et non|au lieu de|[àa] la place de|pas)\\s+${g}\\s*(?:[.,;!?]|$)`, "i").exec(t);
  if (ecris) return { nouveau: ecris[1].trim(), ancien: ecris[2].trim() };
  const remplace = new RegExp(`(?:^|\\s)(?:remplace[rz]?|corrige[rz]?|change[rz]?)\\s+${g}\\s+(?:par|en)\\s+${g}\\s*(?:[.,;!?]|$)`, "i").exec(t);
  if (remplace) return { ancien: remplace[1].trim(), nouveau: remplace[2].trim() };
  return null;
}

/**
 * Points « sous-titres » du fil : « écris Certifexemple et pas Calliopi » devient une correction rangée dans la version
 * (`facecamMonteur.correctionsSousTitres`) : chaque habillage la réapplique, une retouche suivante ne la perd pas, et
 * seul l'habillage est refait. Le style des sous-titres face caméra n'est pas réglable ici : réponse claire.
 */
function sousTitresDepuisLeFil(points: string[], mots: MotHorodate[], reglages: ReglagesMonteur): { texte: string; corrections?: ReglagesMonteur["correctionsSousTitres"] } {
  const remplacements = points.map(remplacementSousTitres).filter((x): x is { ancien: string; nouveau: string } => !!x);
  if (!remplacements.length) {
    return { texte: "Le style des sous-titres (taille, couleur, place) reste celui du face caméra, réglé pour rester lisible sous votre bouche. Pour corriger un mot, dites par exemple « dans les sous-titres, écris Certifexemple et pas Calliopi », ou touchez le mot dans « Sous-titres »." };
  }
  const trouves = remplacements.filter((r) => corrigerMots(mots, [r]).remplaces > 0);
  const absents = remplacements.filter((r) => !trouves.includes(r));
  const pasTrouve = absents.length ? `Je n'ai pas trouvé « ${absents.map((r) => r.ancien).join(" », « ")} » dans ce que vous dites : touchez le mot dans « Sous-titres » pour le corriger.` : "";
  if (!trouves.length) return { texte: pasTrouve };
  const n = corrigerMots(mots, trouves).remplaces;
  const autres = reglages.correctionsSousTitres.filter((c) => !trouves.some((t) => motNu(t.ancien) === motNu(c.ancien)));
  return {
    texte: [`Dans les sous-titres : ${trouves.map((r) => `« ${r.nouveau} »`).join(", ")} (${n} fois).`, pasTrouve].filter(Boolean).join(" "),
    corrections: [...autres, ...trouves],
  };
}

/** « Annuler » une consigne comprise (« J'ai compris N consignes ») : nouvelle version sans elle. */
export async function annulerConsigneMonteur(videoId: Id, consigneId: string): Promise<{ travailId: Id }> {
  await exigerSession();
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  const c = etat.facecam.consignes.find((x) => x.id === consigneId);
  if (!c) throw new ErreurStudio("INTROUVABLE", "Cette consigne n'existe plus.");
  if (c.etat === "annulee") throw new ErreurStudio("DEJA_TRAITEE", "Cette consigne est déjà annulée.");
  const traces = etat.reglages.traces;
  const i = traces.findIndex((t) => t.consigneId === consigneId);
  // D-23 : un réglage changé depuis par une autre consigne n'est pas écrasé.
  const avant = Object.fromEntries(Object.entries(traces[i]?.reglagesAvant ?? {}).filter(([cle]) => !traces.slice(i + 1).some((t) => t.reglagesAvant && cle in t.reglagesAvant))) as ReglagesEcran;
  const change = Object.keys(avant).length ? await choixDeStyles(courante.commande, avant) : {};
  const v = await nouvelleVersion(videoId, entreesAvec(entrees, annulerConsigne(etat, consigneId)), `Consigne annulée : ${c.texte}`, change);
  if (avant.niveauAnimation) await garderNiveau(videoId, avant.niveauAnimation);
  return { travailId: v.travailId };
}

/** Feuille « Coupes » : rétablir ou retirer de nouveau un passage coupé par le studio. */
export async function basculerCoupe(videoId: Id, coupeId: string, retablir: boolean): Promise<{ travailId: Id }> {
  await exigerSession();
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  const coupe = etat.facecam.coupes.auto.find((c) => c.id === coupeId);
  if (!coupe) throw new ErreurStudio("INTROUVABLE", "Ce passage n'existe plus.");
  const retablies = new Set(etat.facecam.coupes.retablies);
  if (retablir) retablies.add(coupeId);
  else retablies.delete(coupeId);
  // B-11b : « rétablir » retire aussi la demande faite à la main sur ce passage, sinon rien ne reviendrait. Elle est
  // mise de côté : « retirer » la reprend, avec ses bornes.
  const liees = etat.reglages.coupesDemandees.filter((x) => x.coupeId === coupeId);
  const rendues = !retablir && !liees.length ? (etat.reglages.demandesMisesDeCote ?? []).filter((x) => x.coupeId === coupeId) : [];
  // Des bornes à la main remplacent celles du studio : le passage reste « rétabli » sous elles.
  if (rendues.some((x) => x.exacte)) retablies.add(coupeId);
  const coupesDemandees = retablir ? etat.reglages.coupesDemandees.filter((x) => x.coupeId !== coupeId) : [...etat.reglages.coupesDemandees, ...rendues];
  const reglages = retablir ? mettreDeCote(etat.reglages, coupeId, liees) : rendues.length ? oublierDeCote(etat.reglages, coupeId) : etat.reglages;
  const suivant = recalerPassages({ facecam: { ...etat.facecam, coupes: { ...etat.facecam.coupes, retablies: [...retablies] } }, reglages: { ...reglages, coupesDemandees } });
  const v = await nouvelleVersion(videoId, entreesAvec(entrees, suivant), `${retablir ? "Passage rétabli" : "Passage retiré"} : ${coupe.libelle ?? coupe.type}`);
  return { travailId: v.travailId };
}

/** Feuille « Retoucher l'image » : 3 crans, « Garder pour les prochaines vidéos » en option. */
export async function retoucherImage(videoId: Id, image: Partial<ImageFacecam>, options: { garder?: boolean } = {}): Promise<{ travailId: Id }> {
  await exigerSession();
  const { courante, choisie } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  const crans: CranImage[] = ["moins", "juste", "plus"];
  const nouvelle: ImageFacecam = { ...etat.facecam.image };
  for (const k of ["lumiere", "couleurs", "mine", "dents"] as const) {
    const cran = image[k];
    if (cran === undefined) continue;
    if (!crans.includes(cran)) throw new ErreurStudio("VALEUR_INCONNUE", "Ce réglage d'image n'existe pas.");
    nouvelle[k] = cran;
  }
  // Crans déjà ceux de la version en fabrication : son travail est rendu. Sinon la consigne les dit tous, et d'où l'on part.
  const enCours = courante.id !== choisie.id && JSON.stringify(nouvelle) === JSON.stringify(etat.facecam.image) ? courante.travailId : undefined;
  const consigne = `Image retouchée : lumière ${nouvelle.lumiere}, couleurs ${nouvelle.couleurs}, mine ${nouvelle.mine}, dents ${nouvelle.dents} (après la version ${courante.numero})`;
  const v = enCours ? { travailId: enCours, versionId: courante.id } : await nouvelleVersion(videoId, entreesAvec(entrees, { ...etat, facecam: { ...etat.facecam, image: nouvelle } }), consigne);
  // V6 : crans ET teinte gardés ; la version qui part sera mesurée (référence de la peau et du mur, `facecamLookWill`).
  if (options.garder) await ecrireReglageFacecam(CLE_LOOK, lookAGarder(await lookGarde(), nouvelle, etat.reglages.teinte, { videoId, versionId: v.versionId }, maintenant()));
  return { travailId: v.travailId };
}

/**
 * V6 P0 n° 5 « C'est mon look » (premier usage) : le look de la version affichée (crans, teinte) est gardé pour toutes
 * les vidéos suivantes, SANS nouvelle version ; sa peau et son mur déjà mesurés deviennent la référence tout de suite
 * (sinon à la prochaine fabrication de cette version). Rend vrai si la référence est posée.
 */
export async function validerMonLook(videoId: Id): Promise<{ reference: boolean }> {
  await exigerSession();
  const { courante } = await versionCourante(videoId);
  const etat = etatDe(courante.commande.entrees ?? {});
  await ecrireReglageFacecam(CLE_LOOK, lookAGarder(await lookGarde(), etat.facecam.image, etat.reglages.teinte, { videoId, versionId: courante.id }, maintenant()));
  const reference = await memoriserMesureLook(courante.id, courante.projetMontage as Record<string, unknown> | undefined);
  await journaliser("facecam", reference ? "Look validé : référence de la peau et du mur posée" : "Look validé : référence mesurée à la prochaine fabrication", { type: "video", id: videoId }).catch(() => undefined);
  return { reference };
}

/** Feuille « Cartes » : retirer un élément posé (carte, zoom, écran partagé, titre…), sans appel Claude. */
export async function retirerPassage(videoId: Id, passageId: string): Promise<{ travailId: Id }> {
  await exigerSession();
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  const p = etat.facecam.passages.find((x) => x.id === passageId);
  // Vérif V1 : une carte automatique (posée d'après le texte) se retire aussi, sans appel Claude.
  const auto = !p && estCarteAutoActive(etat.facecam, etat.reglages, passageId) ? etat.facecam.cartesAuto!.find((c) => c.id === passageId)! : null;
  if (!p && !auto) throw new ErreurStudio("INTROUVABLE", "Cet élément n'est plus dans la vidéo.");
  const suivant: EtatMonteur = auto
    ? { ...etat, reglages: { ...etat.reglages, cartesAutoRetirees: [...etat.reglages.cartesAutoRetirees, passageId] } }
    : { ...etat, facecam: { ...etat.facecam, passages: etat.facecam.passages.filter((x) => x.id !== passageId) } };
  const v = await nouvelleVersion(videoId, entreesAvec(entrees, suivant), `Élément retiré : ${sansMarqueurs(p ? (p.texte ?? p.type) : auto!.texte)}`);
  return { travailId: v.travailId };
}

/* ------------------------------------------------------------------ */
/* Feuille « Cartes et effets » : TOUTES les cartes (10/10)            */
/* ------------------------------------------------------------------ */

/** Une carte (ou un effet) de la vidéo, telle que la feuille la montre, avec ce qu'on peut y faire. */
export interface VueCarteVideo {
  /** Identifiant du passage (monteur) ou clé stable de la carte automatique. */
  id: string;
  origine: "auto" | "monteur";
  /** Type de passage (carte, écran partagé, zoom, titre…) ; « carte » pour une carte automatique. */
  type: string;
  modele?: string;
  textes: string[];
  debutSec: number;
  finSec: number;
  /** Carte automatique : retirée par Will (« Remettre »), ou masquée par une carte du monteur au même moment. */
  etat: "posee" | "retiree" | "masquee";
  deplacable: boolean;
  /** Le texte se change sur place (carte d'un modèle) ; une carte sur mesure se redemande au monteur. */
  texteModifiable: boolean;
  effetRate?: boolean;
  effetRealiste?: boolean;
}

type ProjetFacecam = { cartesAuto?: CarteAutoVue[]; motsMontesCle?: string; reprise?: unknown };

/** Mots de la vidéo montée (déposés sur R2 par la chaîne) : liste vide s'ils sont absents. */
async function motsMontes(cle: string | undefined): Promise<MotHorodate[]> {
  if (!cle) return [];
  const brut = await lireJsonGz<MotHorodate[] | { mots?: MotHorodate[] }>(cle).catch(() => null);
  const mots = Array.isArray(brut) ? brut : (brut?.mots ?? []);
  return mots.filter((m) => typeof m?.mot === "string" && Number.isFinite(m.debutSec) && Number.isFinite(m.finSec));
}

/**
 * Cartes automatiques de la version : celles que la chaîne a posées (rangées dans le projet de montage), sinon
 * replanifiées comme elle le fait (mots montés sur R2, gestes de Will, cartes du monteur) — versions d'avant le 10/10.
 */
async function cartesAutoDeLaVersion(projet: ProjetFacecam | undefined, etat: EtatMonteur): Promise<CarteAutoVue[]> {
  if (Array.isArray(projet?.cartesAuto)) return projet.cartesAuto;
  const mots = await motsMontes(projet?.motsMontesCle);
  const reprise = lireReprise(projet as Record<string, unknown> | undefined);
  const dureeSec = reprise?.dureeSec || (mots.length ? mots[mots.length - 1].finSec + 1 : 0);
  if (!mots.length || !dureeSec) return [];
  const coupes = coupesActives(etat.facecam, etat.reglages.coupesDemandees);
  const ajustements = ajustementsAuMontage(etat.reglages.cartesAuto, (x) => priseVersMontee(x, coupes));
  return cartesAutoDeLaVideo(mots, dureeSec, ajustements, cartesDesPassages(etat.facecam.passages as PassageMonteur[]), etat.reglages.cartesAutoRetirees).vues;
}

const TYPES_CARTE = new Set(["ajouterCarte", "ecranPartage"]);

/** Toutes les cartes et tous les effets de la vidéo, par ordre d'apparition (temps de la vidéo montée). */
function vueCartes(etat: EtatMonteur, auto: CarteAutoVue[], effetsRates: Set<string>): VueCarteVideo[] {
  const monteur: VueCarteVideo[] = etat.facecam.passages.map((p) => {
    const op = (p as PassageMonteur).operation as { type?: string; textes?: string[]; modele?: string | null } | undefined;
    const carte = !!op?.type && TYPES_CARTE.has(op.type);
    return {
      id: p.id,
      origine: "monteur",
      type: p.type,
      ...(p.modele ? { modele: p.modele } : {}),
      // Test réel du 11/10 : jamais de `*mot*` montré à Will (la carte rendue garde le mot en couleur).
      textes: (carte && op?.textes?.length ? op.textes : p.texte ? [p.texte] : []).map(sansMarqueurs),
      debutSec: p.debutSec,
      finSec: p.finSec,
      etat: "posee",
      deplacable: !!(p as PassageMonteur).ancre && !effetDuPassage(p),
      texteModifiable: carte && (op?.type === "ecranPartage" || !!op?.modele),
      // Lot K : un effet réaliste par IA raté (« Effet non réussi — Réessayer » : nouvelle confirmation).
      ...((p as PassageMonteur).sansDetourage === true || effetsRates.has(p.id) ? { effetRate: true } : {}),
      ...(effetDuPassage(p) ? { effetRealiste: true } : {}),
    };
  });
  const autos: VueCarteVideo[] = auto.map((c) => ({ id: c.cle, origine: "auto", type: "carte", modele: c.modele, textes: c.textes, debutSec: c.debutSec, finSec: c.finSec, etat: c.etat, deplacable: c.etat !== "retiree", texteModifiable: c.etat !== "retiree" }));
  return [...monteur, ...autos].sort((a, b) => a.debutSec - b.debutSec);
}

/** Retouche d'une carte automatique : les autres gestes sur elle sont gardés, rien n'est appelé chez Claude. */
function avecAjustement(etat: EtatMonteur, cle: string, change: (a: AjustementCarteAuto) => AjustementCarteAuto): EtatMonteur {
  const avant = etat.reglages.cartesAuto.find((a) => a.cle === cle) ?? { cle };
  const apres = change({ ...avant });
  const garde = apres.retiree || apres.debutPriseSec !== undefined || apres.textes?.length;
  const cartesAuto = [...etat.reglages.cartesAuto.filter((a) => a.cle !== cle), ...(garde ? [apres] : [])];
  return { ...etat, reglages: { ...etat.reglages, cartesAuto } };
}

async function carteAuto(videoId: Id, cle: string): Promise<{ courante: Awaited<ReturnType<typeof versionCourante>>["courante"]; etat: EtatMonteur; carte: CarteAutoVue }> {
  const { courante } = await versionCourante(videoId);
  const etat = etatDe(courante.commande.entrees ?? {});
  const carte = (await cartesAutoDeLaVersion(courante.projetMontage as ProjetFacecam | undefined, etat)).find((c) => c.cle === cle);
  if (!carte) throw new ErreurStudio("INTROUVABLE", "Cette carte n'est plus dans la vidéo.");
  return { courante, etat, carte };
}

const resumeCarte = (textes: string[]) => sansMarqueurs(textes[0] ?? "carte").slice(0, 60);

/** Retirer une carte AUTOMATIQUE (elle ne revient pas aux retouches suivantes) ; seule la piste habillée est refaite. */
export async function retirerCarteAuto(videoId: Id, cle: string): Promise<{ travailId: Id }> {
  await exigerSession();
  const { courante, etat, carte } = await carteAuto(videoId, cle);
  const v = await nouvelleVersion(videoId, entreesAvec(courante.commande.entrees ?? {}, avecAjustement(etat, cle, (a) => ({ ...a, retiree: true }))), `Carte retirée : ${resumeCarte(carte.textes)}`);
  return { travailId: v.travailId };
}

/** Remettre une carte automatique retirée. */
export async function remettreCarteAuto(videoId: Id, cle: string): Promise<{ travailId: Id }> {
  await exigerSession();
  const { courante, etat, carte } = await carteAuto(videoId, cle);
  if (carte.etat !== "retiree") throw new ErreurStudio("DEJA_TRAITEE", "Cette carte est déjà dans la vidéo.");
  const remise = avecAjustement(etat, cle, (a) => ({ ...a, retiree: undefined }));
  // Vérif V1 : une carte retirée depuis le chat (identifiant stable) revient aussi.
  const idStable = carte.idStable ?? (carte.carte ? idCarteAuto(carte.carte) : undefined);
  const suivant: EtatMonteur = idStable ? { ...remise, reglages: { ...remise.reglages, cartesAutoRetirees: remise.reglages.cartesAutoRetirees.filter((id) => id !== idStable) } } : remise;
  const v = await nouvelleVersion(videoId, entreesAvec(courante.commande.entrees ?? {}, suivant), `Carte remise : ${resumeCarte(carte.textes)}`);
  return { travailId: v.travailId };
}

/**
 * « Déplacer à 0:32 » (temps de la vidéo montée) une carte automatique ou un élément du monteur : même durée, ancré dans
 * la prise (il suit les coupes rétablies ensuite). Seule la piste habillée est refaite.
 */
export async function deplacerCarte(videoId: Id, origine: "auto" | "monteur", id: string, monteeSec: number): Promise<{ travailId: Id }> {
  await exigerSession();
  if (!Number.isFinite(monteeSec) || monteeSec < 0) throw new ErreurStudio("INSTANT", "Indiquez un moment de la vidéo, par exemple 0:32.");
  if (origine === "auto") {
    const { courante, etat, carte } = await carteAuto(videoId, id);
    const coupes = coupesActives(etat.facecam, etat.reglages.coupesDemandees);
    const v = await nouvelleVersion(videoId, entreesAvec(courante.commande.entrees ?? {}, avecAjustement(etat, id, (a) => ({ ...a, retiree: undefined, debutPriseSec: +monteeVersPrise(monteeSec, coupes).toFixed(3) }))), `Carte déplacée à ${horloge(monteeSec)} : ${resumeCarte(carte.textes)}`);
    return { travailId: v.travailId };
  }
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  const p = etat.facecam.passages.find((x) => x.id === id) as PassageMonteur | undefined;
  if (!p?.ancre) throw new ErreurStudio("INTROUVABLE", "Cet élément n'est plus dans la vidéo.");
  const coupes = coupesActives(etat.facecam, etat.reglages.coupesDemandees);
  const debutPriseSec = monteeVersPrise(monteeSec, coupes);
  const ecart = debutPriseSec - p.ancre.debutPriseSec;
  // X-33b : la phrase passée au début fait sauter les temps de prise : la fin ne sort pas du bloc où la carte commence.
  const finPriseSec = coupes.ouverture ? finPriseDepuisMontee(monteeSec, monteeSec + (p.finSec - p.debutSec), coupes) : p.ancre.finPriseSec + ecart;
  const deplace: PassageMonteur = { ...p, ancre: { debutPriseSec: +debutPriseSec.toFixed(3), finPriseSec: +finPriseSec.toFixed(3) } };
  const suivant = recalerPassages({ ...etat, facecam: { ...etat.facecam, passages: etat.facecam.passages.map((x) => (x.id === id ? deplace : x)) } });
  const v = await nouvelleVersion(videoId, entreesAvec(entrees, suivant), `Élément déplacé à ${horloge(monteeSec)} : ${sansMarqueurs(p.texte ?? p.type)}`);
  return { travailId: v.travailId };
}

/** « Changer le texte » d'une carte (convention du modèle : une ligne par texte). Seule la piste habillée est refaite. */
export async function changerTexteCarte(videoId: Id, origine: "auto" | "monteur", id: string, textes: string[]): Promise<{ travailId: Id }> {
  await exigerSession();
  if (origine === "auto") {
    const { courante, etat, carte } = await carteAuto(videoId, id);
    // Contrôlé sur la carte posée : un texte qui ne tient pas est refusé tout de suite, rien n'est lancé.
    const r = carte.carte ? carteAvecTextes(carte.carte, textes) : null;
    if (r && "message" in r) throw new ErreurStudio("TEXTE_CARTE", r.message);
    const v = await nouvelleVersion(videoId, entreesAvec(courante.commande.entrees ?? {}, avecAjustement(etat, id, (a) => ({ ...a, textes: textes.map((t) => t.trim()).slice(0, 8) }))), `Texte de carte changé : ${resumeCarte(textes)}`);
    return { travailId: v.travailId };
  }
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  const p = etat.facecam.passages.find((x) => x.id === id) as PassageMonteur | undefined;
  const op = p?.operation;
  if (!p || !op || (op.type !== "ajouterCarte" && op.type !== "ecranPartage")) throw new ErreurStudio("INTROUVABLE", "Cette carte n'est plus dans la vidéo.");
  // La fiche montre les textes sans `*mot*` : une ligne gardée telle quelle garde son mot en couleur.
  const propres = garderMarqueurs(op.textes, textes.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8));
  if (!propres.length) throw new ErreurStudio("TEXTE_CARTE", "Écrivez le texte de la carte.");
  if (op.type === "ajouterCarte") {
    if (!op.modele) throw new ErreurStudio("TEXTE_CARTE", "Cette carte est faite sur mesure : demandez le changement au monteur.");
    if (!carteDepuisTextesTous(op.modele as IdModeleMotionTous, propres)) throw new ErreurStudio("TEXTE_CARTE", `Ce texte ne tient pas dans cette carte. Elle attend : ${CONVENTION_TEXTES_TOUS[op.modele as IdModeleMotionTous]}.`);
  }
  const change: PassageMonteur = { ...p, texte: propres.join(" · "), operation: { ...op, textes: propres } };
  const suivant: EtatMonteur = { ...etat, facecam: { ...etat.facecam, passages: etat.facecam.passages.map((x) => (x.id === id ? change : x)) } };
  const v = await nouvelleVersion(videoId, entreesAvec(entrees, suivant), `Texte de carte changé : ${resumeCarte(propres)}`);
  return { travailId: v.travailId };
}

/** « Changer l'animation » d'une carte du monteur (S-09b) : même carte (id, ancre, textes), autre modèle ; 0 € et sans Claude. */
export async function changerAnimationCarte(videoId: Id, id: string, modele: ModeleCarte): Promise<{ travailId: Id }> {
  await exigerSession();
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  const p = etat.facecam.passages.find((x) => x.id === id) as PassageMonteur | undefined;
  if (!p?.operation) throw new ErreurStudio("INTROUVABLE", "Cette carte n'est plus dans la vidéo, ou elle est automatique : son animation ne change pas encore ici.");
  const r = appliquerOperations(etat, [{ type: "modifierCarte", passageId: id, modele }], { mots: [], dureePriseSec: 0, origine: "demande", nouvelId });
  if (!r.appliquees.length) throw new ErreurStudio("TEXTE_CARTE", r.alertes[0] ?? "Cette animation ne convient pas à cette carte.");
  const v = await nouvelleVersion(videoId, entreesAvec(entrees, r.etat), `Animation de carte changée : ${modele}`);
  return { travailId: v.travailId };
}

/** « Effet non réussi — Réessayer » : l'effet à détourage est redemandé (nouvelle segmentation, nouvelle version). */
export async function reessayerEffetPassage(videoId: Id, passageId: string): Promise<{ travailId?: Id; aConfirmer?: boolean }> {
  await exigerSession();
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  // Lot K : un effet réaliste par IA raté se réessaie avec une NOUVELLE confirmation (la carte part dans le fil).
  const { reessayerEffetRealiste } = await import("./effet-realiste-ia");
  const priseCle = priseDe(courante.commande)?.cle;
  const carte = await reessayerEffetRealiste({ videoId, versionId: courante.id, passages: etat.facecam.passages as PassageMonteur[], passageId, ...(priseCle ? { priseCle } : {}) });
  if (carte) {
    // Sans carte de confirmation (refus, plafond) : la phrase seule, rien à confirmer.
    const texte = carte.confirmation ? `On réessaie l'effet ? ${carte.texte}` : carte.texte;
    await ajouterAuFil(videoId, { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte, ...(carte.confirmation ? { confirmation: carte.confirmation } : {}) });
    return carte.confirmation ? { aConfirmer: true } : {};
  }
  const p = etat.facecam.passages.find((x) => x.id === passageId) as PassageMonteur | undefined;
  if (!p?.detourage) throw new ErreurStudio("INTROUVABLE", "Cet effet n'est plus dans la vidéo.");
  const suivant: EtatMonteur = { ...etat, facecam: { ...etat.facecam, passages: reessayerEffet(etat.facecam.passages as PassageMonteur[], passageId) } };
  const v = await nouvelleVersion(videoId, entreesAvec(entrees, suivant), "Effet réessayé");
  return { travailId: v.travailId };
}

/** « Revenir à la version d'avant » (`parentVersionId`) : rien n'est effacé, la version quittée reste dans l'historique. */
export async function revenirVersionAvant(videoId: Id): Promise<{ versionId: Id }> {
  await exigerSession();
  const { courante } = await versionCourante(videoId);
  if (!courante.parentVersionId) throw new ErreurStudio("PAS_DE_VERSION", "C'est la première version : il n'y a rien avant.");
  await choisirVersion(videoId, courante.parentVersionId);
  return { versionId: courante.parentVersionId };
}

/* ------------------------------------------------------------------ */
/* Lecture pour l'écran « Votre vidéo »                                */
/* ------------------------------------------------------------------ */

export interface VueVotreVideo {
  resumeCoupes: ReturnType<typeof resumerCoupes>;
  coupes: { id: string; type: string; libelle: string; debutSec: number; finSec: number; retablie: boolean }[];
  consignes: { id: string; texte: string; origine: "voix" | "ecrite"; etat: string; resume?: string }[];
  image: ImageFacecam;
  /** Vérif V1 : `type` « carte-auto » = carte posée d'office d'après le texte (retirable comme les autres). */
  passages: { id: string; type: string; debutSec: number; finSec: number; texte?: string; modele?: string; contenuCle?: string; effetRate?: boolean; /** Lot K */ effetRealiste?: boolean }[];
  /** 10/10 : TOUTES les cartes et tous les effets (cartes automatiques comprises), par ordre d'apparition. */
  cartes: VueCarteVideo[];
  fil: EchangeMonteur[];
  exemples: string[];
  /** Lot K : exemples d'effets avec leur mention (« réaliste, payant » / « en 3D, gratuit »). */
  exemplesEffets: { texte: string; mention: string }[];
  avecVersionAvant: boolean;
  look: LookGarde | null;
  /** V6 P0 n° 5 : premier usage — le look n'a encore jamais été validé (écran « Votre look »). */
  lookAValider: boolean;
  /** Lot F1 : la ligne de pastilles des formats (9:16, 4:5, carré, horizontal). */
  formats?: VueFormatsFacecam;
  /** Le coût réel, en mots, à afficher tel quel ; absent : rien à dire ou réglage éteint. */
  phraseCout?: string;
  /** X-11 : le bilan de contrôle de la version choisie ; absent : rien n'a été contrôlé. */
  bilan?: VueBilan;
  /** X-20 : le compte rendu de la version choisie ; absent : réglage `facecam.compteRendu` éteint. */
  compteRendu?: CompteRendu;
}

const LIBELLES_COUPE: Record<string, string> = { debut: "Début à jeter", fin: "Fin à jeter", reprise: "Phrase reprise", silence: "Silence", hesitation: "Hésitation", consigne: "Consigne au monteur" };

export async function vueVotreVideo(videoId: Id): Promise<VueVotreVideo | null> {
  await exigerSession();
  const d = depots();
  const video = await d.videos.obtenir(videoId);
  const courante = video?.versionChoisieId ? await d.versions.obtenir(video.versionChoisieId) : null;
  if (!video || !courante || courante.commande.formatId !== ID_FORMAT_FACECAM) return null;
  const etat = etatDe(courante.commande.entrees ?? {});
  const fil = await filMonteur(videoId);
  // B-11b : un passage décalé ou coupé à la main est remplacé par sa demande exacte : il n'est pas « rétabli ».
  const aLaMain = new Set(etat.reglages.coupesDemandees.flatMap((x) => (x.coupeId && x.exacte ? [x.coupeId] : [])));
  const retablies = new Set(etat.facecam.coupes.retablies.filter((x) => !aLaMain.has(x)));
  const resumes = new Map(fil.flatMap((e) => e.resumes ?? []).map((r) => [r.consigneId, r.resume]));
  const mots = await transcription(etat.facecam.transcriptionCle);
  const effetsRates = await (await import("./effet-realiste-ia")).effetsRealistesRates(videoId).catch(() => new Set<string>());
  const dureePrise = mots.length ? mots[mots.length - 1].finSec : Math.max(video.dureeCibleSec, ...etat.facecam.coupes.auto.map((c) => c.finSec));
  const cout: { phraseCout?: string } = await phraseDuCout(videoId, courante.statut).catch(() => ({}));
  const compteRendu = await compteRenduDeLaVersion(courante.id, cout.phraseCout ?? null).catch(() => null);
  // X-20 : le compte rendu dit déjà les éléments non faits, le bilan ne les redit pas.
  const bilan = vueBilan(courante.projetMontage, video.noteQualite?.alertes, { sansManques: !!compteRendu });
  return {
    resumeCoupes: resumerCoupes(etat.facecam, dureePrise, etat.reglages.coupesDemandees),
    coupes: etat.facecam.coupes.auto.map((c) => ({ id: c.id, type: c.type, libelle: c.libelle ?? LIBELLES_COUPE[c.type] ?? "Passage", debutSec: c.debutSec, finSec: c.finSec, retablie: retablies.has(c.id) })),
    consignes: etat.facecam.consignes.map((c) => ({ id: c.id, texte: c.texte, origine: c.origine, etat: c.etat, resume: resumes.get(c.id) })),
    image: etat.facecam.image,
    passages: etat.facecam.passages.map((p): VueVotreVideo["passages"][number] => ({
      id: p.id,
      type: p.type,
      debutSec: p.debutSec,
      finSec: p.finSec,
      ...(p.texte !== undefined ? { texte: sansMarqueurs(p.texte) } : {}),
      modele: p.modele,
      contenuCle: p.contenuCle,
      // Lot K : un effet réaliste par IA raté (« Effet non réussi — Réessayer » : nouvelle confirmation).
      effetRate: (p as PassageMonteur).sansDetourage === true || effetsRates.has(p.id),
      ...(effetDuPassage(p) ? { effetRealiste: true } : {}),
    })).concat(
      // Vérif V1 : les cartes automatiques de la version, retirables depuis la feuille « Cartes ».
      cartesAutoActives(etat).map((c) => ({ id: c.id, type: "carte-auto", debutSec: c.debutSec, finSec: c.finSec, texte: c.texte, modele: c.modele, effetRate: false })),
    ),
    cartes: vueCartes(etat, await cartesAutoDeLaVersion(courante.projetMontage as ProjetFacecam | undefined, etat).catch(() => []), effetsRates),
    fil,
    exemples: exemplesDemandes(),
    exemplesEffets: exemplesEffets(),
    avecVersionAvant: !!courante.parentVersionId,
    ...(await (async () => {
      const look = await lookGarde();
      return { look, lookAValider: lookAValider(look) };
    })()),
    formats: await vueFormatsFacecam(videoId).catch(() => undefined),
    ...cout,
    ...(bilan ? { bilan } : {}),
    ...(compteRendu ? { compteRendu } : {}),
  };
}

/** Réglage allumé seulement ; dite quand la version choisie est prête et qu'aucune autre n'est en fabrication. */
async function phraseDuCout(videoId: Id, statutChoisie: StatutVersion): Promise<{ phraseCout?: string }> {
  if (!(await lireReglageFacecam<boolean>("facecam.coutNonBloquant"))) return {};
  const versions = await depots().versions.lister((v) => v.videoId === videoId);
  const finie = statutChoisie === "prete" && !versions.some((v) => v.statut === "en_fabrication");
  const phrase = phraseCout({ finie, ...(await coutReelVideo(videoId)), plusieursVersions: versions.filter((v) => v.statut === "prete").length > 1 });
  return phrase ? { phraseCout: phrase } : {};
}

/* ------------------------------------------------------------------ */
/* Réglages › Mon monteur                                              */
/* ------------------------------------------------------------------ */

export interface VueReglagesMonteur {
  habitudes: HabitudeMonteur[];
  look: LookGarde | null;
  /** Seuil d'alerte en centimes ; absent : réglage `facecam.coutNonBloquant` éteint, le bloc n'est pas montré. */
  alerteDepense?: { centimes: number };
}

export async function vueReglagesMonteur(): Promise<VueReglagesMonteur> {
  await exigerSession();
  const [habitudes, look] = await Promise.all([listerHabitudes(), lookGarde()]);
  return {
    habitudes,
    look,
    ...((await lireReglageFacecam<boolean>("facecam.coutNonBloquant")) ? { alerteDepense: { centimes: await seuilAlerteCentimes() } } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Points de branchement de la chaîne vidéo (lot B) : fabrication       */
/* ------------------------------------------------------------------ */

/** Image de contrôle rendue par la chaîne (chaque coupe, carte, écran partagé, 3 premières secondes, dernière image). */
export interface ImageControle {
  /** Élément contrôlé (passage), ou null pour une coupe, le début ou la fin. */
  elementId: string | null;
  legende: string;
  type: "image/jpeg" | "image/png";
  base64: string;
  /** Preuve que le visage est masqué ; absente : l'image ne part pas (`porte-visage.ts`). */
  masquee?: boolean;
}

/**
 * Relecture des images de contrôle par Claude (UN appel, par le chemin de dépense existant). Ne lève jamais : une
 * relecture impossible rend null et la vidéo est livrée (règle de panne, B.24). À brancher dans
 * `creerMoteurMontageFacecam({ relire })` par la chaîne vidéo, et dans `piloterMonteur({ relire })`.
 * X-01a : toute image passe d'abord par la porte (`facecam.imagesClaude`) ; aucune image permise : aucun appel, null.
 */
export async function relireImagesControle(videoId: Id, etat: EtatMonteur, images: ImageControle[], options: { depuis?: string; origine?: "studio" | "usine" } = {}): Promise<SortieRelecture | null> {
  if (!images.length) return null;
  try {
    const mode = modeImagesClaude(await lireReglageFacecam("facecam.imagesClaude").catch(() => undefined));
    const { images: permises, refusees } = imagesPermises(images, mode);
    // Journal : combien et pourquoi, jamais une légende ni une adresse.
    if (refusees.length) console.warn(`[studio] relecture des images : ${refusees.length} refusée(s) (${[...new Set(refusees.map((r) => r.raison))].join(", ")})`);
    if (!permises.length) return null;
    const variable = [
      `<elements>\n${etat.facecam.passages.map((p) => `${p.id} · ${p.type}${(p as PassageMonteur).detourage ? " · détourage" : ""} · ${p.texte ?? ""}`).join("\n")}\n</elements>`,
      "Les images suivent, chacune précédée de sa légende (élément et instant).",
    ].join("\n");
    const r = await executerRolePourVideo(videoId, roleRelectureFacecam, { contexte: {}, variable, images: permises.map((i) => ({ type: i.type, base64: i.base64, legende: `${i.elementId ? `[${i.elementId}] ` : ""}${i.legende}` })) }, { etape: "Monteur · relecture des images", facecam: { depuis: options.depuis ?? maintenant() }, ...(options.origine ? { origine: options.origine } : {}) });
    // Panne du 10/10 : les corrections illisibles sont écartées (motif exact au journal du serveur), le reste sert.
    if (r.ok && (r.ecartees?.length || r.invalide)) console.warn(`[studio] relecture des images : ${[...(r.ecartees ?? []), r.invalide].filter(Boolean).join(" | ").slice(0, 500)}`);
    return r.ok && r.donnees ? r.donnees : null;
  } catch {
    return null;
  }
}

/**
 * D-15 : une passe de la relecture en deux passes, par la MÊME porte `imagesPermises`. `sansImage` : rien ne pouvait
 * partir ; null : Claude n'a pas répondu. Journal : vidéo, passe, images parties et refusées, durée ; jamais un texte lu.
 */
export async function relireImagesDeuxPasses(
  videoId: Id,
  passages: EtatMonteur["facecam"]["passages"],
  images: (ImageControle & { nom: string })[],
  options: { passe: 1 | 2; depuis?: string; origine?: "studio" | "usine" },
): Promise<{ lecture?: LectureRegard; corrections?: OperationFacecam[]; sansImage?: boolean } | null> {
  const debut = Date.now();
  try {
    const mode = modeImagesClaude(await lireReglageFacecam("facecam.imagesClaude").catch(() => undefined));
    const { images: permises, refusees } = imagesPermises(images, mode);
    const journal = (suite: string) => console.warn(`[studio] relecture ${options.passe}/2 de ${videoId} : ${permises.length} image(s) parties, ${refusees.length} refusée(s)${refusees.length ? ` (${[...new Set(refusees.map((r) => r.raison))].join(", ")})` : ""}, ${Date.now() - debut} ms${suite}`);
    if (!permises.length) {
      journal("");
      return { sansImage: true };
    }
    const variable = [
      `<elements>\n${passages.map((p) => `${p.id} · ${p.type} · ${p.texte ?? ""}`).join("\n")}\n</elements>`,
      "Les images suivent, chacune précédée de son nom puis, entre crochets, de l'élément qu'elle montre.",
    ].join("\n");
    const r = await surveillerCout(
      "monteur",
      videoId,
      await executerRolePourVideo(videoId, roleRelectureDeuxPasses, { contexte: {}, variable, images: permises.map((i) => ({ type: i.type, base64: i.base64, legende: `${i.nom}${i.elementId ? ` [${i.elementId}]` : ""}` })) }, { etape: "Monteur · relecture en deux passes", facecam: { depuis: options.depuis ?? maintenant() }, ...(options.origine ? { origine: options.origine } : {}) }),
    );
    journal(r.ok && r.donnees ? "" : ", sans réponse lisible");
    return r.ok && r.donnees ? { lecture: { images: r.donnees.images }, corrections: r.donnees.corrections } : null;
  } catch {
    return null;
  }
}

/** Lot K : cartes d'effets réalistes préparés à la fabrication, posées dans le fil (sur la version choisie). */
async function proposerEffetsDansLeFil(videoId: Id, aConfirmer: Awaited<ReturnType<typeof piloterMonteur>>["aConfirmer"]): Promise<void> {
  const video = await depots().videos.obtenir(videoId);
  if (!video?.versionChoisieId) return;
  const { carteEffet } = await import("./effet-realiste-ia");
  for (const a of aConfirmer.slice(0, 1)) {
    const c = await carteEffet({ videoId, versionId: video.versionChoisieId, aConfirmer: a, message: a.effet.consigne });
    await ajouterAuFil(videoId, { id: nouvelId("fil"), le: maintenant(), de: "monteur", texte: `Vous m'avez demandé au tournage : « ${a.effet.consigne.slice(0, 120)} ». ${c.texte}`, ...(c.confirmation ? { confirmation: c.confirmation } : {}) });
  }
}

/**
 * UN tour du monteur au MONTAGE (consignes « Monteur, … » repérées par la chaîne et demandes écrites à l'envoi,
 * habitudes de Will) : rend les entrées à jour (et dépose les cartes sur mesure). Plafond atteint (lu dans la commande)
 * → version simple, aucun appel Claude. À appeler par la chaîne vidéo (lot B) une fois la transcription posée.
 */
export async function monteurPourFabrication(
  videoId: Id,
  commande: { entrees: Record<string, unknown>; plafondClaudeAtteint?: boolean; origine?: "studio" | "usine" },
  options: { titre: string; mots: MotHorodate[]; dureePriseSec: number; images?: (etat: EtatMonteur) => Promise<ImageControle[]>; depuis?: string },
): Promise<{ entrees: Record<string, unknown>; resultat: Awaited<ReturnType<typeof piloterMonteur>> }> {
  const etat = etatDe(commande.entrees ?? {});
  const [habitudes, animations, look] = await Promise.all([listerHabitudes(), listerAnimations(), lookGarde()]);
  // Look gardé : appliqué à une vidéo qui n'a encore aucun réglage d'image propre.
  const depart: EtatMonteur = look && Object.values(etat.facecam.image).every((v) => v === "juste") ? { ...etat, facecam: { ...etat.facecam, image: { ...look.image } } } : etat;
  const resultat = await piloterMonteur(
    {
      ...(commande.entrees?.facecamCartesIvoire === 1 ? { cartesIvoire: true } : {}),
      titre: options.titre,
      mots: options.mots,
      dureePriseSec: options.dureePriseSec,
      etat: depart,
      consignes: depart.facecam.consignes,
      habitudes: habitudes.map((h) => h.texte),
      animations: animations.map((a) => ({ id: a.id, nom: a.nom, description: a.description })),
      plafondAtteint: !!commande.plafondClaudeAtteint,
    },
    {
      // Lot G : plafond propre au monteur pour cette version (depuis le début de la fabrication).
      appeler: async (entree) => surveillerCout("monteur", videoId, await executerRolePourVideo(videoId, await roleRegle("monteur", roleMonteurFacecam), entree, { etape: "Monteur · consignes", facecam: { depuis: options.depuis ?? maintenant() }, ...(commande.origine ? { origine: commande.origine } : {}) })),
      relire: options.images ? async (e) => relireImagesControle(videoId, e, await options.images!(e), { depuis: options.depuis, ...(commande.origine ? { origine: commande.origine } : {}) }) : undefined,
      nouvelId,
      cleCarte: (passageId) => `facecam/${videoId}/cartes/${passageId}.json.gz`,
      imageReference: await (await import("./effet-realiste-ia")).resolveurImagesReference(),
      renvoyerCartes: (await lireReglageFacecam("facecam.animation.exemples").catch(() => false)) === true,
    },
  );
  for (const { cle, contenu } of resultat.aDeposer) await deposerJsonGz(cle, contenu);
  // Lot K : un effet réaliste dit au tournage (« Monteur, mets un téléphone dans ma main… ») n'est jamais fait sans
  // accord : la carte de confirmation attend dans le fil (la vidéo sort dans sa version gratuite).
  if (resultat.aConfirmer.length) await proposerEffetsDansLeFil(videoId, resultat.aConfirmer).catch(() => undefined);
  return { entrees: entreesAvec(commande.entrees ?? {}, resultat.etat), resultat };
}

/* ------------------------------------------------------------------ */
/* B-11b : plusieurs passages réglés, un seul montage                  */
/* ------------------------------------------------------------------ */

import { empreinte } from "@/moteurs/montage-facecam/retouche";
import { appliquerChoix, CHOIX_MAX, passagesAVerifier, type ChoixPassage, type PassageAVerifier, type RefusPassage } from "@/moteurs/montage-facecam/monteur/choix-passages";

const compte = (n: number, mot: string) => (n ? [`${n} ${mot}${n > 1 ? "s" : ""}`] : []);

/** La consigne dit le compte, et une empreinte des choix : `lancerRetouche` reconnaît un double envoi à la consigne. */
function consigneDesChoix(choix: ChoixPassage[]): string {
  const de = (c: ChoixPassage["choix"]) => choix.filter((x) => x.choix === c).length;
  const details = [...compte(de("couper"), "coupé"), ...compte(de("garder"), "gardé"), ...compte(de("decaler"), "décalé")].join(", ");
  const tries = [...choix].sort((a, b) => a.id.localeCompare(b.id));
  return `${choix.length} passage${choix.length > 1 ? "s réglés" : " réglé"} : ${details} (${empreinte(JSON.stringify(tries)).slice(0, 6)})`;
}

export interface PassagesTries {
  travailId: Id | null;
  versionId?: Id;
  passages: PassageAVerifier[];
  refus: RefusPassage[];
}

export async function trierPassages(videoId: Id, choix: readonly ChoixPassage[], options: { versionId?: Id } = {}): Promise<PassagesTries> {
  await exigerSession();
  const { courante, choisie } = await versionCourante(videoId);
  if (options.versionId && options.versionId !== courante.id && options.versionId !== choisie.id) throw new ErreurStudio("INTROUVABLE", "La vidéo a changé : rouvrez la liste.");
  if (!choix.length || choix.length > CHOIX_MAX) throw new ErreurStudio("CHOIX_INVALIDES", `Choisissez de 1 à ${CHOIX_MAX} passages à la fois.`);
  const entrees = courante.commande.entrees ?? {};
  const decale = choix.some((c) => c.choix === "decaler");
  const prise = decale ? await motsDeLaPrise(entrees) : { mots: [], dureePriseSec: 0 };
  // Sans les mots, la durée n'est pas sûre : le refus dit « je ne peux pas vérifier », pas « hors de la prise ».
  // La coupe « fin » va jusqu'au bout de la prise, après le dernier mot : la durée ne s'arrête pas à lui.
  const duree = prise.mots.length ? Math.max(prise.dureePriseSec, ...etatDe(entrees).facecam.coupes.auto.map((c) => c.finSec)) : Number.POSITIVE_INFINITY;
  const appliquer = (e: Record<string, unknown>) => appliquerChoix(etatDe(e), choix, prise.mots, duree);
  const r = appliquer(entrees);
  const refuses = new Set(r.refus.map((x) => x.id));
  const acceptes = [...new Map(choix.map((c) => [c.id, c])).values()].filter((c) => !refuses.has(c.id));
  const rendre = { passages: passagesAVerifier(r.etat), refus: r.refus };
  if (!acceptes.length) return { travailId: null, ...rendre };
  if (!r.change) {
    // Rien à refaire (des doutes gardés) : le choix est écrit dans la version choisie, et dans celle qui se fabrique.
    for (const v of new Map([choisie, courante].map((x) => [x.id, x])).values()) {
      const avant = v.commande.entrees ?? {};
      await depots().versions.modifier(v.id, { commande: { ...v.commande, entrees: entreesAvec(avant, appliquer(avant).etat) } });
    }
    return { travailId: null, ...rendre };
  }
  const v = await nouvelleVersion(videoId, entreesAvec(entrees, r.etat), consigneDesChoix(acceptes));
  return { travailId: v.travailId, versionId: v.versionId, ...rendre };
}

/** Feuille « Coupes » : un passage décalé ou coupé à la main (demande liée) la perd ; les autres passent comme avant. */
export async function basculerPassage(videoId: Id, coupeId: string, retablir: boolean): Promise<{ travailId: Id }> {
  await exigerSession();
  const { courante } = await versionCourante(videoId);
  const entrees = courante.commande.entrees ?? {};
  const etat = etatDe(entrees);
  const coupe = etat.facecam.coupes.auto.find((c) => c.id === coupeId);
  if (!coupe || !etat.reglages.coupesDemandees.some((d) => d.coupeId === coupeId)) return basculerCoupe(videoId, coupeId, retablir);
  const { etat: suivant } = appliquerChoix(etat, [{ id: coupeId, choix: retablir ? "garder" : "couper" }], [], 0);
  const v = await nouvelleVersion(videoId, entreesAvec(entrees, suivant), `${retablir ? "Passage rétabli" : "Passage retiré"} : ${coupe.libelle ?? coupe.type}`);
  return { travailId: v.travailId };
}

/** La liste « À vérifier » de la version CHOISIE (celle qui est montrée). `null` : aucun doute, rien à montrer. */
export async function vuePassagesAVerifier(videoId: Id): Promise<{ versionId: Id; passages: PassageAVerifier[]; decalees: string[] } | null> {
  await exigerSession();
  const video = await depots().videos.obtenir(videoId);
  const choisie = video?.versionChoisieId ? await depots().versions.obtenir(video.versionChoisieId) : null;
  if (!choisie || choisie.commande.formatId !== ID_FORMAT_FACECAM) return null;
  const etat = etatDe(choisie.commande.entrees ?? {});
  const passages = passagesAVerifier(etat);
  if (!passages.length) return null;
  return { versionId: choisie.id, passages, decalees: etat.reglages.coupesDemandees.flatMap((d) => (d.coupeId && d.exacte ? [d.coupeId] : [])) };
}
