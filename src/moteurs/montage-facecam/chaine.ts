/**
 * CHAÎNE VIDÉO DU FACE CAMÉRA (plan facecam v4, lot B). Machine à états avancée à chaque tour de la boucle de fond
 * (`avancer` du moteur) : jamais d'attente longue, chaque tour interroge les travaux soumis au `studio-aligneur` et
 * soumet les suivants dès que leurs entrées sont prêtes. L'état ne garde que des CLÉS R2, des identifiants de
 * travail et de petits résultats (coupes, plans) : jamais les mots, les points ni les images.
 *
 * Ordre (v4, mission du lot B) :
 *   1. transcription au mot de toute la prise (`/transcrire`) et points du visage (`/visages`), soumis ensemble ;
 *   2. consignes « Monteur, … » repérées AVANT les coupes (brique `coupes`), puis coupes : texte validé (dernière
 *      occurrence complète de chaque phrase) ou vidéo libre ;
 *   3. son monté (`/son` : DeepFilterNet à 85 %, fondus à chaque coupe, ton de pièce, −14 LUFS) ;
 *   4. réalisation (brique `realisation` : cadre fixe, tailles, punch-ins, rythme Équilibré, grammaire) ;
 *   5. passe image 10 bits avec le Look Will (`/image`, étape « passe ») sur la bande utile ;
 *   6. piste montée pré-cadrée + contrôles machine (`/image`, étape « cadrage ») : noirs, images figées, image isolée,
 *      niveau sonore, synchro son-image ; bruit du visage ≤ original (mesuré par la passe).
 * Raccords du lot E (dépendances facultatives : absentes, la chaîne du lot B est inchangée) :
 *   - agent monteur (lot D) une fois les coupes posées : consignes « Monteur, … », demandes écrites, habitudes ;
 *   - Décor IA (lot E1) après la passe image, avant le cadrage : option coupée par défaut (étape ignorée) ;
 *   - habillage (lot C) après la piste montée : cartes rendues (opération `composition` sans mode), puis composition
 *     finale (sous-titres calés, écrans partagés, cartes plein écran, export 8 bits unique) dans `studio-rendu`.
 * Règle de panne (v4 n° 24) : une brique ratée n'empêche jamais la livraison — transcription ratée : aucune coupe ;
 * visages ratés : cadre centré ; passe image ratée : la prise est recadrée telle quelle (préparée). Seuls le son et
 * le montage final sont indispensables (une vidéo sans son n'est pas livrable) : leur échec est réessayable.
 */
import type { CaptureFacecam } from "@/domaine/captures-facecam";
import { expliquerEncorePermis } from "./monteur/expliquer";
import type { AlerteQualite, CommandeFabrication, MotHorodate, SegmentSousTitres } from "@/domaine/types";
import { lireEntreesFacecam, type CoupeFacecam, type EntreesFacecam } from "@/domaine/facecam";
import { parametresCadence } from "@/domaine/facecam-style/sortie";
import { lumiereStableDeLaCommande } from "@/domaine/lumiere-stable";
import { demandeRetouche } from "@/domaine/retouche-visage";
import type { DemandeFacecam, EtatTravailFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam/client";
import { appliquerRecalages, calculerCoupes, controlerCoupes, motsDuMontage, recalerCoupesDemandees, resumeCoupes, versConsignesFacecam, type ConsigneReperee, type Intervalle, type PhraseRetrouvee, type RecalageMot } from "@/briques/coupes";
import { appliquerZooms, controlerRealisation, realiser, tailleMaxPermise, type PisteVisage, type PlanCamera } from "@/briques/realisation";
import type { FournisseurAlignement } from "@/fournisseurs/types";
import { appliquerAlignement, demandeAlignement, ESSAIS_ALIGNEMENT } from "@/briques/calage/alignement";
import { horodaterMotsPrononces } from "@/briques/calage/report";
import type { SourceMotsImportants } from "@/briques/sous-titres/mots-importants";
import { avancerDeclinaisons, avancerHabillagesFormats, bandeAvecDeclinaisons, declinaisonsFinies, habillagesFormatsRegles, preparerDeclinaisons, preparerHabillagesFormats, type EtatDeclinaisons } from "./declinaisons";
import { parametresComposition } from "@/briques/composition/parametres";
import { motsOutils, NOMS_OUTILS } from "@/briques/sous-titres/noms-outils";
import { avancerCompositions, type BaseComposition, type EtatMontage, type OutilsMontage } from "@/briques/composition/montage";
import { stylesAvecPoidsVariable } from "@/services/poids-variable-reglage";
import { ErreurRendu } from "@/fournisseurs/rendu/client";
import type { VeilleRendu } from "@/fournisseurs/rendu/garde";
import type { DemandeRendu } from "@/fournisseurs/types";
import { multicameraPourComposition, type PisteMulticamera } from "@/briques/multicamera";
import { estCarteDeFin, finDeChaine, sansFin } from "./fin-de-marque";
import { corrigerMots, intensiteLutCommande, emphaseDuScript, habillageFacecam, marquerRetires, outilsApercu, outilsAvecSonLivre, sousTitresMaisonDe, type CartePosee, type HabillageFacecam } from "./habillage";
import { ajustementsAuMontage, priseVersMonteeGardes, type AjustementCarteAutoMonte, type CarteAutoVue } from "./cartes-video";
import { budgetDuStyle, retireesAvecDosage } from "./dosage";
import { echelleDeLaPasse, echelleInterdite, echelleSuffit, echelleUtile } from "./hauteur-utile";
import { placementDeLaCommande } from "./placement-sous-titres";
import type { EtatReecoute } from "./reecoute";
import { appliquerRecalcul, type Recalcul } from "./recalcul-coupes";
import { plansAvecChoix } from "./monteur/coupes-et-plans";
import { cadenceEffective, commandeALaCadence } from "./cadence";
import { controleApercu, estCleApercu, gardesDesPlans, plansAuRendu, PREFIXE_APERCU, qualiteDe, sortieCadrage, temoinDe } from "./qualite-rendu";
import { rythmeFacecam } from "./rythme";
import { cartePosee, demandeRenduCarte, type CarteMonteur } from "./raccords";
import type { CodeCarte } from "./monteur/operations";
// Lot I : effets spéciaux du lot F3 branchés dans l'habillage.
import { avancerEffetsChaine, bruitagesDemandes, bruitagesDesAnimations, commandeAvecVerre, effetsDesPassages, preparerEffetsChaine, type EffetChaine, type ImageRvb } from "./effets-chaine";
import type { CarteAutoFacecam, PassageFacecam } from "@/domaine/facecam";
import { lireReglagesMonteur } from "./monteur/appliquer";
import { coupesActives } from "./monteur/temps";
import { reordonner } from "./monteur/deplacement";
import { ouvertureGardee } from "./recalcul-coupes";
import { aSoumettre, apresSoumission, delaiSansProgresMs, lireCarteGardee, prochaineSoumission, sansReprise, sansVeille, suiviFige, suiviSansEssai, veilleProgres } from "./reprise";
import { empreinte, etatPourRetouche, gardesDepuisCoupes, partiesARefaire, repriseDeLaChaine, signatureMontage, texteMonteDesGardes, VERSION_CONTROLES } from "./retouche";
import { instantsDeControle, type InstantControle } from "./relecture";
import { conclurePasse, deuxPassesDemandees, preparerPasse, type BilanRelecture, type DefautRelu } from "./relecture-deux-passes";
import { controleVertical } from "./mesures-relecture";
import type { InstantRegard, LectureRegard } from "@/briques/regardeur";
import type { OperationFacecam } from "./monteur/operations";
import { cartesDesPassages as cartesDe } from "./raccords";
import type { PassageMonteur } from "./monteur/appliquer";
import { MESSAGE_EFFET_RATE, planAvecEffets, plansLargesPendant, selonEffetsRealistes, type EffetRealistePrepare, type ResultatEffetRealiste } from "@/briques/effet-realiste";
import { effetDuPassage } from "./monteur/effet-realiste";
import type { ControleCouleurs } from "@/briques/composition/scene";
import type { AppelClaude } from "@/briques/plan-scenes/generateur";
import type { MemoireCartesAuto } from "@/briques/habillage-facecam";
import { planPourVideo, type MemoPlanVideo } from "@/briques/plan-scenes-generateurs/video";
import { piecesPermisesDesEntrees } from "@/briques/plan-scenes-objets/pieces-permises";
import { dessinFacecamPermis, planFacecamPourSupplements } from "@/briques/plan-scenes-generateurs/dessin-facecam-porte";
import { bandeSousTitres } from "@/briques/plan-scenes-generateurs/dessin-facecam";
import { lireMesureSon } from "@/briques/coupes/au-creux";
import { lireReglagesCoupesSon } from "./reglages-coupes-son";
import { couleursBloquent, MESSAGE_COULEURS, pairesCouleurs } from "./garde-couleurs";
import { arretClairAllume, etapesOptionnellesPermises, passerAccroches, type NomAccroche } from "./accroches";
import { BRIQUE_SANS_SOUS_TITRES, PHRASE_SOUS_TITRES_MANQUANTS, type MotifArret } from "./arret-clair";
import type { BilanFin } from "./controle-fin";
import type { BlocAnimation } from "@/domaine/facecam-animation";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { animationFaite, avancerAnimation, avancerAnimationsFormats, blocDuFormat, marqueAnimation, poserAnimation, preparerTemoin, type ServicesAnimation } from "./animation";

export const VERSION_CHAINE_FACECAM = "chaine-facecam-1";
/** Format du plan de scènes de la vidéo maître (9:16, 25 i/s). */
const FORMAT_PLAN_FACECAM = { largeur: 1080, hauteur: 1920, fps: 25 as const };

/** Une étape de la chaîne : un travail du `studio-aligneur`. */
export type CleTravailChaine = "transcrire" | "visages" | "son" | "passe" | "cadrage" | "controle" | "reecoute" | "synchro-livree";
const ROUTE: Record<CleTravailChaine, RouteFacecam> = { transcrire: "transcrire", visages: "visages", son: "son", passe: "image", cadrage: "image", controle: "image", reecoute: "transcrire", "synchro-livree": "image" };

export interface SuiviTravail {
  id: string;
  statut: "soumis" | "termine" | "echec";
  progression?: number;
  /** Petit résultat (clés, mesures) ; jamais de données lourdes. */
  resultat?: Record<string, unknown>;
  erreur?: { code: string; message: string; reessayable: boolean };
  essais: number;
  /** X-22c : travail soumis par un aperçu ; une autre version ne le reprend pas. */
  apercu?: true;
  /** Vérif V5 : conteneur sans réponse depuis cet instant (ms) ; aucun essai consommé pendant 30 min (`reprise.ts`). */
  injoignableDepuis?: number;
  /** Vérif V5 : la prochaine soumission garde l'identifiant et le nombre d'essais (la précédente n'a pas eu lieu). */
  memeId?: boolean;
  /** Vérif V5 : resoumissions après un 404 (conteneur recréé sans ses travaux), 3 au plus. */
  relances?: number;
  /** X-07b : le travail attend son tour au jeton de calcul ; absent dès qu'il est parti. */
  attente?: { depuis: string; rang: number; raison: string };
  /** GV2-23 : dernière progression lue (travail « en cours »). */
  derniereProgression?: number;
  /** GV2-23 : depuis quand (ISO) la progression n'a pas changé ; au-delà du délai sans progrès, le travail est relancé. */
  progresDepuis?: string;
}

/** X-37 : la fenêtre du témoin, en temps de la vidéo montée ; ses plans commencent à zéro. */
export interface FenetreTemoin {
  decalageSec: number;
  plans: PlanCamera[];
}

export const PHRASE_TEMOIN_RATE = "L'animation témoin n'a pas pu se faire.";

export interface EtatChaine {
  temoin?: FenetreTemoin;
  /** X-22c : cette chaîne rend un aperçu ; absent : la vraie vidéo. */
  apercu?: true;
  version: string;
  /** GV-MD-05b : historique des cartes figé au premier habillage ; une reprise ou une retouche refait le même choix. */
  memoireCartes?: MemoireCartesAuto;
  /** GV-N2 : mots colorés validés à l'origine, posés par une retouche ; présents (même vides), ils remplacent le calcul depuis le script. */
  emphaseValidee?: string[];
  travaux: Partial<Record<CleTravailChaine, SuiviTravail>>;
  /** C-15b : cadence de CETTE vidéo, décidée une fois, avec les coupes ; écrite seulement à 30 (absente = 25). */
  cadence?: 30;
  /** C-15b : retouche qui refait l'image : la cadence est décidée de nouveau, les coupes restant celles d'avant. */
  cadenceARevoir?: true;
  coupes?: {
    mode: "texte" | "libre";
    texteNonRetrouve: boolean;
    liste: CoupeFacecam[];
    gardes: Intervalle[];
    consignes: ConsigneReperee[];
    dureeSourceSec: number;
    dureeSortieSec: number;
    resume: string;
    phrasesManquantes: number[];
    /** GV2-33 : mots dits juste après la fin gardée (ou juste avant le début gardé) : peut-être coupés. */
    motsApresLaFin?: number;
    /** (10/10) Phrases du texte dites autrement, gardées au montage : sous-titrées d'après la parole, jamais bloquantes. */
    phrasesDitesAutrement?: number[];
    /** V6 : suites de mots entendues deux fois dans le montage (contrôle « aucune phrase en double »). */
    phrasesEnDouble?: { texte: string; debutSec: number }[];
    /**
     * Mode texte : les phrases du texte validé gardées dans le montage, dans l'ordre (le texte que l'on cale) ; une
     * phrase dite autrement y est remplacée par les mots dits (10/10 : avant, elle manquait et laissait un trou).
     */
    texteMonte?: string;
    /**
     * GV2-14 : de quoi recalculer `texteMonte` quand les passages gardés changent (coupe demandée après coup) : les phrases
     * du texte réduites, et les mots de la prise tels que transcrits (avant `recalages`). Absents d'un ancien état : le
     * `texteMonte` figé est gardé tel quel.
     */
    phrases?: Pick<PhraseRetrouvee, "index" | "texte" | "debutSec" | "finSec" | "diteAutrement">[];
    motsPrise?: MotHorodate[];
    /** Mode texte : mots recalés sur la prise complète d'une reprise absorbée par l'alignement forcé (10/10). */
    recalages?: RecalageMot[];
    /** Vérif V2 : transcription RECALÉE déposée sur R2 (reprise absorbée), livrée à la vidéo à la place de l'originale. */
    transcriptionCle?: string;
    /** B-10 : passages signalés, jamais retirés. Écrit seulement s'il y en a. */
    doutes?: CoupeFacecam[];
    /** B-10 : coupes tombant dans un mot gardé. Écrit seulement s'il y en a. */
    coupesDansUnMot?: string[];
  };
  plans?: PlanCamera[];
  /**
   * Mots de la vidéo MONTÉE (temps du montage) pour les sous-titres et l'agent monteur : le texte validé calé sur le son
   * monté par l'aligneur existant, sinon les mots de la transcription remis sur le temps du montage.
   */
  mots?: { statut: "soumis" | "fait"; id?: string; essais: number; cle?: string; source?: "aligneur" | "transcription" | "texte"; nombre?: number; /** GV2-33 : le calage fin a été tenté (jusqu'à 3 demandes) et n'a pas abouti. */ calageEchoue?: boolean };
  /**
   * Lot D : cartes posées par l'agent monteur (temps du montage ; le code sur mesure reste sur R2). Lot G : `entrees`
   * = `facecam` et `facecamMonteur` rendus par le monteur à la fabrication (gardés sur la version).
   */
  monteur?: { statut: "fait"; cartes: CarteMonteur[]; entrees?: Record<string, unknown>; /** Lot I : passages d'effets spéciaux (drapeaux d'échec à jour). */ effets?: PassageFacecam[] };
  /** Lot E1 : Décor IA (`ignore` : option coupée). Le plan (morceaux sur R2) est donné au cadrage s'il est appliqué. */
  decor?: { statut: "ignore" | "applique" | "repli"; message?: string; plan?: Record<string, unknown> };
  /**
   * Lot K : effets réalistes par IA (Higgsfield, payants, confirmés) : résultats par effet. Les réussis entrent dans le
   * plan du cadrage (morceaux `effet`) ; les passages liés (vitre brisée / objet 3D) sont filtrés d'après eux.
   */
  effetsRealistes?: { resultats: ResultatEffetRealiste[] };
  /** Lot C : cartes rendues puis composition finale dans `studio-rendu`. */
  habillage?: EtatHabillage;
  /** Mission H (facultatif) : piste multicaméra (brique commune `multicamera`). Absent : une seule caméra. */
  multicamera?: { statut: "fait"; piste?: PisteMulticamera };
  /** Lot R2 : plan de scènes (option éteinte par défaut), gardé pour ne pas rappeler l'IA à la reprise. Absent : option éteinte. */
  planScenes?: MemoPlanVideo;
  /** BR-DESSIN-FACECAM-a : pièces du plan retirées (sous-titres, carte, visage) quand `planScenes.facecamDessin` est allumé. */
  planScenesRetirees?: { id: string; raison: string }[];
  /** Briques ratées, livrées sans elles (« 1 élément non fait — Réessayer »). */
  sauts: { brique: string; message: string }[];
  fini?: boolean;
  /** A-13 : bilan du contrôle de fin (réglage `facecam.controleCommun`). Absent : coches d'avant. */
  controleFin?: BilanFin;
  /** Échec bloquant (son ou montage final), réessayable. */
  /** 10/10 : `export` = composition finale refusée par le garde-fou des couleurs (jamais livrée). */
  echec?: { brique: CleTravailChaine | "export"; message: string; reessayable: boolean; /** B-06 : arrêt clair de la mise en texte. */ motif?: MotifArret };
  /** Lot G (retouche) : vérifier, une fois les plans refaits, que la passe image reprise couvre encore les cadres. */
  verifierBande?: boolean;
  /** Lot G (retouche) : cartes déjà rendues par une version d'avant (empreinte des paramètres → clé R2), reprises. */
  cartesReprises?: { empreinte: string; cle: string }[];
  /**
   * Lot G : relecture Claude ciblée de la vidéo finie (B.24) — images extraites, UN appel, 1 correction au plus
   * appliquée par la retouche (`entrees` corrigées), jamais de seconde relecture.
   */
  relecture?: {
    statut: "images" | "faite" | "ignoree";
    instants?: InstantControle[];
    defauts?: DefautRelu[];
    correction?: string | null;
    entrees?: Record<string, unknown>;
    /** D-15 (deux passes, marque figée seulement). */
    passe?: 1 | 2;
    regard?: InstantRegard[];
    reponse?: { lecture?: LectureRegard; corrections?: OperationFacecam[]; sansImage?: boolean };
    aRevoir?: string[];
    bilan?: BilanRelecture;
    /** D-15 : textes lus hors de l'élément (décor) ; jamais journalisés. */
    decor?: string[];
  };
  /** Lot G : tour de la chaîne (une correction de la relecture refait des étapes : nouveaux identifiants de travail). */
  tour?: number;
  /** Lot G : sous-titres corrigés par Will (onglet Sous-titres, « Appliquer à la vidéo ») : posés tels quels. */
  sousTitres?: SegmentSousTitres[];
  /** Lot F1 (facultatif) : déclinaisons 4:5, 1:1, 16:9. Absent : 9:16 seul, comme avant. */
  declinaisons?: EtatDeclinaisons;
  /** Vérif V2 : tours de suite où `studio-rendu` n'a pas répondu (redémarrage) ; absent dès qu'il répond. */
  renduInjoignable?: number;
  /** GV2-33 : tours d'attente (6 au plus) quand le travail « visages » a réussi mais que la piste du visage n'a pas pu être lue. `texte` (B-06) : de même pour les mots de la mise en texte. */
  attentePiste?: { plans?: number; effets?: number; texte?: number };
  /** B-06 : la personne filmée a choisi de livrer sans montage. */
  sansMontage?: true;
  /** B-06 : l'habillage en panne a déjà été retenté une fois. */
  relanceHabillage?: true;
  /** B-16 : réécoute de la vidéo finie (`coupes.reecoute`, éteint). Absent : jamais lancée. */
  reecoute?: EtatReecoute;
  /** B-17 : le contrôle des raccords et de la synchro livrée est demandé (`coupes.controleRaccords`). Absent : éteint. */
  controleRaccords?: true;
  /** B-17 : fichier livré dont la synchro est mesurée, et depuis quand. */
  synchroLivree?: { source: string; debut: string };
  /** A-11c : recalcul des coupes d'une vidéo déjà montée. Absent : jamais demandé. */
  recalcul?: Recalcul;
  /** X-01b : éléments qui cachent le visage ; remplacé à chaque passage avant la relecture. */
  visageCache?: { elementId: string }[];
  /** C-17 : moments du 9:16 où les sous-titres passent sur le visage, relevés pour le bilan de fin. */
  sousTitresSurVisage?: number[];
}

export interface EtatHabillage {
  cartes: { id: string; demande: DemandeRendu; statut: "soumise" | "faite" | "echec"; essais: number; /** GV2-23 : délai de garde du rendu. */ veille?: VeilleRendu }[];
  /** Entrée de la composition (calculée une fois : mots montés, sous-titres, cartes) ; les cartes ratées en sont retirées. */
  base: BaseComposition;
  composition?: EtatMontage;
  /** Sortie finale (vidéo 8 bits, master, vignette) ; absente tant que la composition n'est pas faite. */
  sortie?: { fichierCle: string; masterCle?: string; vignetteCle: string; alertes: AlerteQualite[]; mesures?: Record<string, number> };
  /** Habillage abandonné (panne définitive) : la piste montée est livrée sans lui. */
  abandonne?: boolean;
  /** D-12 : logos réellement posés sur la vidéo, et outils cités dont le logo attend une réponse. Absent : réglage éteint. */
  logos?: { montres: { nom: string; debutSec: number }[]; aValider: string[] };
  /** S-04c : couleurs anormales déjà constatées une fois, habillage refait et remesuré ; un 2e constat est le refus définitif. */
  remesureCouleurs?: boolean;
  /**
   * 10/10 : cartes automatiques (vue de chacune, fiche « Cartes et effets ») et gestes de Will résolus en temps du
   * montage, avec les retraits du chat (formats ajoutés après coup).
   */
  cartesAutoFiche?: { vues: CarteAutoVue[]; ajustements: AjustementCarteAutoMonte[]; retirees?: string[] };
  /** Lot I : effets spéciaux rendus avant la composition (posés comme des cartes plein écran). */
  effets?: EffetChaine[];
  /** Vérif V1 : cartes automatiques posées (livrées dans `entrees.facecam.cartesAuto`, vues par le monteur du chat). */
  cartesAuto?: CarteAutoFacecam[];
  /** GV-ST-10 : d'où viennent les mots colorés des sous-titres, et les mots désignés dans le script (vide : aucun). */
  motsImportants?: { source: SourceMotsImportants; emphase?: string[] };
}

/** Lot G : fenêtre 9:16 du décor dans la SOURCE (px) : le passage extrait, retouché puis reposé à cette taille. */
export interface FenetreDecor {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

/** Fenêtre 9:16 pleine hauteur centrée sur la médiane des cadres (tous les plans y tiennent au mieux). */
export function fenetreDecor(plans: PlanCamera[], source: { largeur: number; hauteur: number }): FenetreDecor {
  const largeur = 2 * Math.floor(Math.min(source.largeur, Math.round((source.hauteur * 9) / 16)) / 2);
  const centres = plans.map((p) => p.cadre.x + p.cadre.largeur / 2).sort((a, b) => a - b);
  const milieu = centres.length ? centres[Math.floor(centres.length / 2)] : source.largeur / 2;
  const x = 2 * Math.floor(Math.min(Math.max(0, milieu - largeur / 2), source.largeur - largeur) / 2);
  return { x, y: 0, largeur, hauteur: 2 * Math.floor(source.hauteur / 2) };
}

/**
 * Décor appliqué : zooms limités à `zoomMax` (110 %) — un cadre plus serré est élargi autour de son centre, et chaque
 * cadre reste dans la fenêtre du décor (le passage retouché ne couvre qu'elle).
 */
export function plansSousDecor(plans: PlanCamera[], fenetre: FenetreDecor, zoomMax = 1.1): PlanCamera[] {
  const largeurMin = fenetre.largeur / zoomMax;
  return plans.map((p) => {
    const c = p.cadre;
    const largeur = Math.min(fenetre.largeur, Math.max(c.largeur, largeurMin));
    const hauteur = Math.min(fenetre.hauteur, (largeur * c.hauteur) / c.largeur);
    const cx = c.x + c.largeur / 2;
    const cy = c.y + c.hauteur / 2;
    const x = Math.min(Math.max(fenetre.x, cx - largeur / 2), fenetre.x + fenetre.largeur - largeur);
    const y = Math.min(Math.max(fenetre.y, cy - hauteur / 2), fenetre.y + fenetre.hauteur - hauteur);
    const pair = (v: number) => 2 * Math.round(v / 2);
    return { ...p, cadre: { ...c, x: pair(x), y: pair(y), largeur: pair(largeur), hauteur: pair(hauteur) } };
  });
}

/** Décor IA vu par la chaîne (lot E1) : `null` = option coupée, étape ignorée. */
export interface ResultatDecorChaine {
  applique: boolean;
  /** Phrase pour Will (sans montant). */
  message: string;
  /** Plan du décor (morceaux sur R2, filtre de retour à 25 i/s, zoom maximal), donné au cadrage. */
  plan?: Record<string, unknown>;
}

export interface DependancesChaine {
  /** X-23 : les captures validées et non retirées de cette vidéo (D-13). Absente : aucune. */
  captures?: () => Promise<(CaptureFacecam & { cle: string })[]>;
  facecam: FournisseurFacecam;
  /**
   * X1-01 : mot qui grossit (`sousTitres.poidsVariable.facecam`, ÉTEINT par défaut). Absent, faux ou en échec : la
   * commande de la composition est exactement celle d'avant.
   */
  poidsVariable?: () => Promise<boolean>;
  /** A-13 : réglage `facecam.controleCommun`, éteint par défaut. Absent, faux ou en échec : anciennes coches. */
  controleCommun?: () => Promise<boolean>;
  /** A-11c : réglage `facecam.recalculCoupes`, éteint par défaut. Absent, faux ou en erreur : les coupes restent. */
  recalculCoupes?: () => Promise<boolean>;
  /** B-06 : réglage `facecam.arretClair`, éteint par défaut. Absent, faux ou en échec : comportement d'avant. */
  arretClair?: () => Promise<boolean>;
  /** GV-MD-05b : historique des cartes des dernières vidéos, lu une fois au premier habillage puis figé dans l'état ; absent : choix d'avant. */
  memoireCartes?: () => Promise<MemoireCartesAuto>;
  /** Adresse signée de lecture d'une clé R2 (réel) ; ignorée en simulation. */
  urlLecture?: (cle: string) => Promise<string>;
  /** Adresse signée de dépôt (PUT) d'une clé R2 (réel) ; ignorée en simulation. */
  urlDepot?: (cle: string, mime: string) => Promise<string>;
  /** Lit un json.gz déposé sur R2 (piste du visage, transcription) ; absent ou en panne : `null`. */
  lireJsonGz?: (cle: string) => Promise<unknown>;
  /** Glossaire maison donné à Whisper (Axion-IA, Certifexemple, OPCO, noms propres…). */
  glossaire?: string[];
  /** Aligneur existant (`/alignements`) pour caler le texte validé sur le son monté ; absent : horodatage de Whisper. */
  alignement?: FournisseurAlignement;
  /** Dépose un json.gz sur R2 (mots montés) ; absent : rien n'est déposé (simulation). */
  ecrireJsonGz?: (cle: string, donnees: unknown) => Promise<void>;
  /**
   * Lot D : UN tour de l'agent monteur une fois les coupes posées (`monteurPourFabrication` côté service : consignes,
   * habitudes, plafond → version simple sans appel). Reçoit les entrées avec les coupes calculées (temps du montage
   * justes) ; rend les cartes posées. Absent : écrans partagés choisis d'office d'après le texte (lot C).
   */
  monteur?: (e: { entrees: Record<string, unknown>; mots: MotHorodate[]; dureePriseSec: number }) => Promise<{ cartes: CarteMonteur[]; entrees?: Record<string, unknown>; /** Lot I : passages du monteur (les effets spéciaux en sont tirés). */ passages?: PassageFacecam[] }>;
  /** Lot E1 : Décor IA après la passe image (`passeDecorFacecam`). Rend `null` quand l'option est coupée. */
  decor?: (e: { imageCle?: string; mots: MotHorodate[]; dureeUtileSec: number; fenetre?: FenetreDecor; priseCle?: string; bandeX?: number }) => Promise<ResultatDecorChaine | null>;
  /**
   * Lot C : `studio-rendu` pour les cartes et la composition finale (brique commune « composition »). Absent : la
   * piste montée du lot B est livrée telle quelle (sans sous-titres ni cartes).
   */
  habillage?: OutilsMontage;
  /**
   * Mission H : multicaméra (brique commune, `passeMulticameraFacecam`) — la face = la piste montée de Will, deux angles
   * fabriqués par son double sur le même son. Rend `null` quand l'option est coupée (réglage `facecam.multicamera`, ni
   * consigne « 3 caméras »). Absent : une seule caméra, comme avant.
   */
  /** Lot R2 : plan de scènes pour les scènes d'interface, de chiffres et d'accents (9:16). Absent (par défaut) : habillage inchangé. `appeler` absent : pièces du stock seulement. */
  planScenes?: () => Promise<{ appeler?: AppelClaude; dessin?: true } | undefined>;
  multicamera?: (e: { pisteCle: string; dureeSec: number; mots: MotHorodate[]; coupesPrefereesSec: number[]; consignes: string[] }) => Promise<PisteMulticamera | null>;
  /**
   * Lot K : fabrique les effets réalistes par IA de la version (`passeEffetsRealistesFacecam` : jamais sans confirmation
   * valide, garde serveur du lot J). Ne lève pas ; absente : aucun effet réaliste (repli gratuit).
   */
  effetsRealistes?: (e: { effets: EffetRealistePrepare[]; imageCle?: string; priseCle: string; fenetre?: FenetreDecor; bandeX?: number; decorApplique: boolean }) => Promise<ResultatEffetRealiste[]>;
  /** Lot I : image de contrôle (JPEG sur R2) décodée en RVB, pour la lumière de l'objet 3D ; absente : repli. */
  lireImageRvb?: (cle: string) => Promise<ImageRvb | null>;
  /**
   * Lot G : relecture Claude des images de contrôle (UN appel) et sa correction (1 au plus) convertie en entrées. Ne
   * lève pas ; `null` : rien relu. Absente : pas de relecture.
   */
  /** A-10a : Claude et l'historique des animations. Absente : étape sautée (si la commande porte la marque). */
  animation?: ServicesAnimation;
  /** C-08a : réglage `facecam.hauteurUtile`, éteint par défaut. Absent, faux ou en échec : demandes d'avant. */
  hauteurUtile?: () => Promise<boolean>;
  /** Horloge (ms) : attente bornée d'un studio-aligneur injoignable (vérif V5). Absente : `Date.now`. */
  maintenant?: () => number;
  relire?: (e: { images: { cle: string; legende: string; elementId: string | null; masquee?: boolean; nom?: string }[]; entrees: Record<string, unknown>; deuxPasses?: { passe: 1 | 2 } }) => Promise<{ defauts: DefautRelu[]; entrees?: Record<string, unknown>; correction?: string; lecture?: LectureRegard; corrections?: OperationFacecam[]; sansImage?: boolean } | null>;
}

/** Essais d'un travail de la chaîne (aussi ceux des déclinaisons, lot F1 : règle écrite une seule fois). */
export const ESSAIS_MAX = 2;

/** GV2-33 : tours d'attente (au plus) quand la piste du visage n'a pas pu être lue alors que le travail « visages » a réussi. */
const ATTENTE_PISTE_TOURS = 6;

/**
 * Vérif V2 (10/10) : tours sans réponse de `studio-rendu` tolérés (≈ 5 min à un tour toutes les 5 s) avant un échec
 * définitif. Côté `studio-aligneur`, la règle est celle de la vérif V5 (`reprise.ts` : 30 min sans consommer d'essai,
 * même identifiant).
 */
export const INJOIGNABLE_MAX = 60;

/**
 * Vérif V2 (10/10) : `studio-rendu` injoignable un instant (redémarrage, 5xx, réseau) — vrai : on attend le tour suivant,
 * INJOIGNABLE_MAX tours de suite au plus ; faux : échec définitif. Avant, la moindre absence de réponse pendant le rendu
 * des cartes ou de la composition abandonnait tout l'habillage : vidéo livrée sans sous-titres ni cartes.
 */
export function renduPassager(etat: EtatChaine, e: ErreurRendu): boolean {
  if (!e.reessayable) return false;
  etat.renduInjoignable = (etat.renduInjoignable ?? 0) + 1;
  return etat.renduInjoignable <= INJOIGNABLE_MAX;
}

export function etatChaineInitial(): EtatChaine {
  return { version: VERSION_CHAINE_FACECAM, travaux: {}, sauts: [] };
}

/**
 * Dimensions de la prise préparée (après rotation) : celles de `/visages`, sinon celles de `/transcrire` (Vérif V2,
 * 10/10 : visage non suivi sur une prise portrait d'iPhone, le cadre ne déborde plus la prise), sinon la source 4K
 * paysage d'origine.
 */
export function dimensionsSource(etat: Pick<EtatChaine, "travaux">): { largeur: number; hauteur: number } {
  for (const nom of ["visages", "transcrire"] as const) {
    const r = etat.travaux[nom]?.resultat as { largeurSource?: unknown; hauteurSource?: unknown } | undefined;
    const largeur = Number(r?.largeurSource);
    const hauteur = Number(r?.hauteurSource);
    if (largeur > 0 && hauteur > 0) return { largeur, hauteur };
  }
  return { largeur: 3840, hauteur: 2160 };
}

/** La prise à monter : la prise « version » (séance) ou la première prise reçue. */
export function priseDe(c: Pick<CommandeFabrication, "prises">): { cle: string; dureeSec: number; mime: string } | null {
  const prises = c.prises ?? [];
  const p = prises.find((x) => x.partie === "version") ?? prises[0];
  return p ? { cle: p.cle, dureeSec: p.dureeSec, mime: p.mime } : null;
}

/** Clé R2 d'un résultat de la chaîne (rangée sous la vidéo et la version : rien n'écrase la prise d'origine). */
export function cleResultat(c: Pick<CommandeFabrication, "videoId">, versionId: string, nom: string): string {
  return `facecam/${c.videoId}/${versionId}/${nom}`;
}

export const identifiant = (travailId: string, cle: CleTravailChaine, essai: number, tour = 0) => `${travailId}-${cle}${tour ? `-t${tour}` : ""}${essai ? `-e${essai}` : ""}`.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 200);

/** Bande utile de la passe image : l'union des cadres de tous les plans, avec une marge, en pixels pairs. */
export function bandeDesPlans(plans: PlanCamera[], source: { largeur: number; hauteur: number }): { x: number; largeur: number } {
  if (!plans.length) {
    const largeur = Math.min(source.largeur, Math.round((source.hauteur * 9) / 16) * 1.35);
    return { x: 2 * Math.floor((source.largeur - largeur) / 4), largeur: 2 * Math.floor(largeur / 2) };
  }
  const marge = 32;
  const x0 = Math.max(0, Math.min(...plans.map((p) => p.cadre.x)) - marge);
  const x1 = Math.min(source.largeur, Math.max(...plans.map((p) => p.cadre.x + p.cadre.largeur)) + marge);
  const x = 2 * Math.floor(x0 / 2);
  return { x, largeur: 2 * Math.floor((x1 - x) / 2) };
}

/* ------------------------------------------------------------------ */
/* Contrôles machine → alertes                                         */
/* ------------------------------------------------------------------ */

export interface ControlesMontage {
  /**
   * Version des contrôles du studio-aligneur (absente = 1). 2 (10/10, `docs/facecam/JOURNAL-CONTROLES-QUALITE.md`) :
   * synchro mesurée contre le son de la prise, visage mesuré sur la piste montée.
   */
  version?: number;
  noirs?: unknown[];
  figes?: unknown[];
  imagesIsolees?: number[];
  niveauLufs?: number | null;
  cretedBTP?: number | null;
  /** > 0 : le son arrive après l'image. Ignoré en version 1 (mesure biaisée : bouche contre voix, fenêtre ± 5). */
  decalageSynchroImages?: number | null;
  synchro?: { images: number; ms: number; sonMs: number; fluxMs: number; correlation: number };
  /** Peau du visage lue dans la piste montée (après la passe, la LUT et l'encodage) : luma BT.709 0-255, teinte h_ab. */
  visage?: { luminance: number; teinteDeg: number; peauLab?: number[]; images?: number };
}

export interface MesuresImage {
  luminanceVisageAvant?: number | null;
  luminanceVisageApres?: number | null;
  bruitVisageAvant?: number | null;
  bruitVisageApres?: number | null;
  bruitRatio?: number;
  teintePeauDeg?: number;
  deltaE00Peau?: number;
}

export { VERSION_CONTROLES };
/**
 * Luma BT.709 de la peau (0-255, pleine plage) jugée correcte : 90 à 190, soit ≈ 35 % à 75 % du signal. Repères de
 * l'exposition vidéo : peau claire vers 60-70 %, peau foncée vers 40-50 % ; la charte ColorChecker donne 158 (« light
 * skin ») et 88 (« dark skin »). L'ancienne borne 100-140 (39-55 %) déclarait « trop clair » un visage bien exposé.
 */
export const LUMINANCE_VISAGE = { min: 90, max: 190 } as const;
/**
 * Teinte CIELAB (h_ab) de la peau jugée naturelle : 50° ± 20°. ColorChecker : 51° (« light skin »), 49° (« dark
 * skin ») ; les peaux claires et les joues rosées descendent vers 35-40°, les peaux mates montent vers 60-65°.
 */
export const TEINTE_PEAU = { centreDeg: 50, toleranceDeg: 20 } as const;

/**
 * Contrôles machine avant Claude (v4 n° 24, n° 17) : chaque écart devient une alerte lisible. Luminance et teinte du
 * visage viennent de la PISTE MONTÉE (`ctrl.visage`), jamais de la passe image : celle-ci les mesurait avant la LUT et
 * avant l'encodage, et elles restaient figées d'une version à l'autre tant que la passe était reprise.
 */
export function alertesControles(ctrl: ControlesMontage | undefined, mesures: MesuresImage | undefined, coupes: EtatChaine["coupes"], consignesAudibles: number, synchroSignalee = false): AlerteQualite[] {
  const a: AlerteQualite[] = [];
  const alerte = (message: string, gravite: AlerteQualite["gravite"] = "attention") => a.push({ code: "defaut-visuel", gravite, message });
  if (ctrl?.noirs?.length) a.push({ code: "image-noire", gravite: "bloquant", message: `${ctrl.noirs.length} passage(s) noir(s) dans la vidéo.` });
  if (ctrl?.figes?.length) alerte(`${ctrl.figes.length} image(s) figée(s) plus de 2 s.`);
  if (ctrl?.imagesIsolees?.length) alerte(`${ctrl.imagesIsolees.length} plan(s) de moins de 3 images à une coupe.`);
  if (typeof ctrl?.niveauLufs === "number" && Math.abs(ctrl.niveauLufs + 14) > 1) a.push({ code: "niveau-sonore", gravite: "attention", message: `Niveau sonore ${ctrl.niveauLufs.toFixed(1)} LUFS (cible −14).` });
  if ((ctrl?.version ?? 1) >= VERSION_CONTROLES && typeof ctrl?.decalageSynchroImages === "number" && Math.abs(ctrl.decalageSynchroImages) > 1) {
    const n = Math.abs(ctrl.decalageSynchroImages);
    a.push({ code: "synchronisation", gravite: synchroSignalee ? "attention" : "bloquant", message: `Son et image décalés de ${n} image(s) (le son arrive ${ctrl.decalageSynchroImages > 0 ? "après" : "avant"} l'image).` });
  }
  if (typeof mesures?.bruitRatio === "number" && mesures.bruitRatio > 1.0) alerte("Le visage est plus granuleux que l'original.", "bloquant");
  const visage = (ctrl?.version ?? 1) >= VERSION_CONTROLES ? ctrl?.visage : undefined;
  if (typeof visage?.luminance === "number" && (visage.luminance < LUMINANCE_VISAGE.min || visage.luminance > LUMINANCE_VISAGE.max)) alerte(`Visage trop ${visage.luminance < LUMINANCE_VISAGE.min ? "sombre" : "clair"} (${Math.round(visage.luminance)}).`);
  if (typeof mesures?.deltaE00Peau === "number" && mesures.deltaE00Peau >= 4) alerte(`Teint éloigné du Look Will (ΔE ${mesures.deltaE00Peau.toFixed(1)}).`);
  if (typeof visage?.teinteDeg === "number" && Math.abs(visage.teinteDeg - TEINTE_PEAU.centreDeg) > TEINTE_PEAU.toleranceDeg) alerte(`Teinte de peau hors des tons chair (${Math.round(visage.teinteDeg)}°).`, "info");
  // V6 P0 n° 8 : une phrase perdue ou dite deux fois est bloquante (EXIGENCES-WILL l. 27).
  if (coupes?.phrasesManquantes.length) a.push({ code: "export", gravite: "bloquant", message: `${coupes.phrasesManquantes.length} phrase(s) du texte absente(s) du montage.` });
  // 10/10 : une phrase dite autrement n'est pas perdue ; simple information (sous-titres d'après la parole).
  if (coupes?.phrasesDitesAutrement?.length) a.push({ code: "export", gravite: "info", message: `${coupes.phrasesDitesAutrement.length} phrase(s) dite(s) autrement : sous-titres d'après la parole.` });
  // B-10 : un passage entendu deux fois PARCE QU'il a été laissé par prudence n'est pas bloquant.
  const laisse = (d: { debutSec: number }) => !!coupes?.doutes?.some((c) => c.type === "reprise" && c.debutSec <= d.debutSec + 0.05 && c.finSec > d.debutSec);
  for (const [gravite, doubles] of [["bloquant", coupes?.phrasesEnDouble?.filter((d) => !laisse(d))], ["attention", coupes?.phrasesEnDouble?.filter(laisse)]] as const) {
    if (doubles?.length) a.push({ code: "export", gravite, message: `${doubles.length} passage(s) entendu(s) deux fois : « ${doubles[0].texte.slice(0, 60)} ».` });
  }
  const dansUnMot = coupes?.coupesDansUnMot?.length ?? 0;
  if (dansUnMot) a.push({ code: "export", gravite: "attention", message: dansUnMot === 1 ? "Un mot a peut-être été coupé." : `${dansUnMot} mots ont peut-être été coupés.` });
  // GV2-14 : `texteNonRetrouve` n'existe que si un texte a été fourni ; la vidéo libre voulue ne déclenche rien.
  if (coupes?.texteNonRetrouve) a.push({ code: "synchronisation", gravite: "attention", message: "Votre texte n'a pas été retrouvé dans la vidéo : les sous-titres suivent la parole." });
  // GV2-33 : un mot dit juste après la fin gardée a peut-être été coupé.
  if ((coupes?.motsApresLaFin ?? 0) > 0) a.push({ code: "fin", gravite: "attention", message: "Un mot dit juste après la fin gardée a peut-être été coupé." });
  if (consignesAudibles) a.push({ code: "export", gravite: "bloquant", message: `${consignesAudibles} consigne(s) « Monteur » encore audible(s).` });
  return a;
}

/* ------------------------------------------------------------------ */
/* Avancer la chaîne                                                   */
/* ------------------------------------------------------------------ */

export interface ContexteChaine {
  travailId: string;
  versionId: string;
  /** Lot G : relire la vidéo finie (fabrication en version complète seulement ; jamais une retouche). */
  relecture?: boolean;
}

/**
 * Un tour de la chaîne : interroge les travaux soumis, calcule ce qui peut l'être, soumet la suite. Rend le nouvel
 * état (l'ancien n'est jamais modifié). Ne lève jamais : toute panne devient un saut ou un échec typé.
 */
export async function avancerChaine(etatPrecedent: EtatChaine, commande: CommandeFabrication, ctx: ContexteChaine, deps: DependancesChaine): Promise<EtatChaine> {
  const etat: EtatChaine = structuredClone(etatPrecedent);
  if (etat.fini || etat.echec) return etat;
  // Lot G : entrées EFFECTIVES — celles de la commande, puis ce que le monteur a posé à la fabrication, puis la
  // correction de la relecture (coupes demandées, image, son, passages).
  const entreesEffectives = () => ({ ...(commande.entrees ?? {}), ...(etat.monteur?.entrees ?? {}), ...(etat.relecture?.entrees ?? {}) });
  // X1-01 : réglage `sousTitres.poidsVariable.facecam`, éteint par défaut ; sans pose, la commande n'est pas clonée.
  const poidsVariable = (await deps.poidsVariable?.()) === true;
  const c: CommandeFabrication = { ...commande, entrees: entreesEffectives(), ...(poidsVariable ? { styles: stylesAvecPoidsVariable(commande.styles, true) } : {}) };
  const prise = priseDe(c);
  if (!prise) {
    etat.echec = { brique: "transcrire", message: "Aucune vidéo reçue pour ce montage.", reessayable: false };
    return etat;
  }
  const simule = deps.facecam.mode === "simulation";
  const lire = async (cle: string) => (simule || !deps.urlLecture ? `https://simulation.invalid/${cle}` : deps.urlLecture(cle));
  const deposer = async (cle: string, mime: string) => (simule || !deps.urlDepot ? `https://simulation.invalid/${cle}` : deps.urlDepot(cle, mime));
  // X-22c : un aperçu a les mêmes coupes, plans, cartes et sous-titres que la vraie vidéo ; aucune décision de montage ne
  // lit la qualité. Seuls changent la taille, l'export, les noms de fichiers, et ce qui est sauté (formats, payant, relecture).
  const qualite = qualiteDe(c);
  const apercu = qualite === "apercu";
  if (apercu) etat.apercu = true;
  const temoin = apercu && temoinDe(c) !== null;
  const temoinRate = () => {
    etat.echec = { brique: "export", message: PHRASE_TEMOIN_RATE, reessayable: true };
    return etat;
  };
  const cle = (nom: string) => cleResultat(c, ctx.versionId, apercu ? `${PREFIXE_APERCU}${nom}` : nom);
  let entrees = lireEntreesFacecam(c.entrees);

  const maintenant = () => deps.maintenant?.() ?? Date.now();
  /** X-02 : vrai quand une accroche de cet emplacement demande d'attendre (le tour s'arrête là, état non fini). */
  const attendre = async (nom: NomAccroche) => {
    // X-22c : ni contrôle des formats, ni relecture, réécoute ou mesures de fin sur un aperçu.
    if (apercu && (nom === "apresHabillage" || nom === "avantControle")) return false;
    return (await passerAccroches(nom, { etat, commande: c, deps, ctx })) === "attendre";
  };
  type Demande = Omit<DemandeFacecam, "idTravail">;
  /** X-07b : `fichier` donne la clé d'un résultat ; un nouvel essai ou un nouveau tour n'écrase jamais le précédent. */
  async function soumettre(nom: CleTravailChaine, demande: Demande | ((fichier: (base: string) => string) => Promise<Demande>)): Promise<void> {
    const precedent = etat.travaux[nom];
    // Vérif V5 : une soumission que le conteneur n'a pas reçue (redémarrage) est refaite sous le même identifiant.
    const s = prochaineSoumission(precedent, (essais) => identifiant(ctx.travailId, nom, essais, etat.tour ?? 0));
    const suffixe = `${etat.tour ? `-t${etat.tour}` : ""}${s.essais ? `-e${s.essais}` : ""}`;
    const construite = typeof demande === "function" ? await demande((base) => cle(base.replace(/^([^.]*)/, `$1${suffixe}`))) : demande;
    const r = await deps.facecam.soumettre(ROUTE[nom], { ...construite, idTravail: s.id });
    etat.travaux[nom] = { ...apresSoumission(s, precedent, r, maintenant()), ...(apercu ? { apercu: true as const } : {}) };
  }

  async function suivre(nom: CleTravailChaine): Promise<void> {
    const t = etat.travaux[nom];
    if (!t || t.statut !== "soumis") return;
    const r: EtatTravailFacecam = await deps.facecam.suivre(ROUTE[nom], t.id);
    // Vérif V5 : conteneur qui redémarre (injoignable) ou recréé (travail inconnu) → aucun essai consommé.
    const repris = suiviSansEssai(t, r, maintenant());
    if (repris) etat.travaux[nom] = repris;
    else if (r.statut === "termine") etat.travaux[nom] = { ...sansReprise(t), statut: "termine", progression: 100, resultat: r.resultat as unknown as Record<string, unknown> };
    else if (r.statut === "en_cours") {
      // GV2-23 : aucun progrès depuis le délai → échec réessayable (nouvelle soumission), jamais sur la durée totale.
      const v = veilleProgres(sansReprise(t), r.progression, maintenant(), delaiSansProgresMs());
      etat.travaux[nom] = v.fige ? suiviFige(t, v.depuisMin, ESSAIS_MAX) : v.suivi;
    }
    else if (r.statut === "en_file") etat.travaux[nom] = { ...sansVeille(t), ...(r.attente ? { attente: r.attente } : {}) };
    else if (r.statut === "echec") {
      // Panne réessayable du travail : on soumet à nouveau, ESSAIS_MAX fois au plus.
      const erreur = { code: r.erreur.code, message: r.erreur.message };
      if (r.erreur.reessayable && t.essais < ESSAIS_MAX) etat.travaux[nom] = { ...sansReprise(t), statut: "echec", erreur: { ...erreur, reessayable: true } };
      else etat.travaux[nom] = { ...sansReprise(t), statut: "echec", erreur: { ...erreur, reessayable: false } };
    }
  }

  /** Un travail en échec réessayable est soumis à nouveau ; sinon il reste en échec (définitif). */
  const aRelancer = (nom: CleTravailChaine) => aSoumettre(etat.travaux[nom], ESSAIS_MAX);
  const termine = (nom: CleTravailChaine) => etat.travaux[nom]?.statut === "termine";
  const rate = (nom: CleTravailChaine) => etat.travaux[nom]?.statut === "echec" && !aRelancer(nom);
  const sauter = (brique: string, message: string) => {
    if (!etat.sauts.some((s) => s.brique === brique)) etat.sauts.push({ brique, message });
  };

  for (const nom of Object.keys(etat.travaux) as CleTravailChaine[]) await suivre(nom);

  // 1. Transcription et visages, soumis ensemble (le serveur les fait l'un après l'autre).
  const source = await lire(prise.cle);
  if (aRelancer("transcrire")) {
    await soumettre("transcrire", async (fichier) => ({
      source,
      depots: { transcription: await deposer(fichier("transcription.json.gz"), "application/gzip") },
      parametres: { glossaire: deps.glossaire ?? [], cles: { transcription: fichier("transcription.json.gz") }, ...(simule ? { texte: c.script.texteComplet } : {}) },
    }));
  }
  if (aRelancer("visages")) {
    await soumettre("visages", async (fichier) => ({
      source,
      depots: { piste: await deposer(fichier("piste.json.gz"), "application/gzip"), points: await deposer(fichier("points.json.gz"), "application/gzip") },
      parametres: { cles: { piste: fichier("piste.json.gz"), points: fichier("points.json.gz") } },
    }));
  }

  // 2. Consignes puis coupes (dès la transcription), ou aucune coupe si elle a raté.
  let mots: MotHorodate[] | null = null;
  /** Mots de la prise tels que transcrits (avant tout recalage). */
  const motsBruts = async (): Promise<MotHorodate[]> => {
    if (mots) return mots;
    const r = etat.travaux.transcrire?.resultat as { mots?: MotHorodate[]; transcriptionCle?: string } | undefined;
    if (Array.isArray(r?.mots)) return (mots = r.mots);
    const brut = r?.transcriptionCle && deps.lireJsonGz ? ((await deps.lireJsonGz(r.transcriptionCle).catch(() => null)) as { mots?: MotHorodate[] } | null) : null;
    return (mots = Array.isArray(brut?.mots) ? brut.mots : []);
  };
  /** Mots de la prise, recalés sur la prise complète d'une reprise absorbée une fois les coupes posées. */
  const motsDeLaTranscription = async (): Promise<MotHorodate[]> => appliquerRecalages(await motsBruts(), etat.coupes?.recalages);
  if ((termine("transcrire") || rate("transcrire")) && (await attendre("apresMiseEnTexte"))) return etat;
  // A-11c : tant que le recalcul attend la mise en texte, rien ne part avec les anciennes coupes.
  if (etat.recalcul?.statut === "a-faire") return etat;
  // C-15b : décidée avant les coupes (elles se posent sur la grille des images) ; `null` = « comme le film », prise pas
  // encore analysée. Des coupes déjà posées sans cadence gardée restent à 25.
  const aDecider = etat.cadenceARevoir || !etat.coupes;
  const voulue = aDecider ? cadenceEffective(c, etat) : (etat.cadence ?? 25);
  if (aDecider && voulue !== null) {
    if (voulue === 30) etat.cadence = 30;
    delete etat.cadenceARevoir;
  }
  const recalculPret = etat.recalcul?.statut === "pret";
  if ((!etat.coupes || recalculPret) && voulue !== null && (termine("transcrire") || rate("transcrire"))) {
    const m = termine("transcrire") ? await motsBruts() : [];
    const resultat = etat.travaux.transcrire?.resultat as { dureeSec?: number; motsLibres?: unknown } | undefined;
    const duree = Number(resultat?.dureeSec) || prise.dureeSec;
    // Transcription libre (Whisper) rendue EN PLUS d'un alignement forcé : elle situe exactement une reprise absorbée.
    const motsLibres = Array.isArray(resultat?.motsLibres) ? (resultat.motsLibres as MotHorodate[]) : undefined;
    if (rate("transcrire")) sauter("Les coupes", "La transcription n'a pas abouti : la vidéo est gardée entière, sans sous-titres.");
    // GV2-33 : le texte validé garde ses retours à la ligne (un segment par ligne) quand le script a des blocs.
    const lignes = (c.script.blocs ?? []).flatMap((b) => b.segments.map((x) => x.texte.trim())).filter(Boolean);
    const texte = lignes.length ? lignes.join("\n") : c.script.texteComplet?.trim();
    // GV2-33 : fin posée (marge 0,45 s, face caméra seulement : la face caméra animée garde 0,28 s) et options de coupes allumées.
    // B-07, B-10 : réglage allumé seulement, le fichier de la transcription est relu (une fois) pour la mesure du son et
    // les mots complets (probabilité, origine) ; illisible : ni mesure, ni probabilité.
    const style = lireReglagesCoupesSon(c.styles?.styleVerrouille).coupes;
    const cleFichier = style.niveauxDeConfiance || style.coupeAuCreux ? (etat.travaux.transcrire?.resultat as { transcriptionCle?: string } | undefined)?.transcriptionCle : undefined;
    const fichier = cleFichier && deps.lireJsonGz ? ((await deps.lireJsonGz(cleFichier).catch(() => null)) as { mots?: MotHorodate[]; mesureSon?: unknown } | null) : null;
    const motsComplets = style.niveauxDeConfiance && Array.isArray(fichier?.mots) && fichier.mots.length ? fichier.mots : m;
    const mesureSon = style.coupeAuCreux ? lireMesureSon(fichier?.mesureSon) : undefined;
    const plan = calculerCoupes({
      mots: motsComplets,
      dureeSec: duree,
      ...(texte ? { texteValide: texte } : {}),
      ...(motsLibres?.length ? { motsLibres } : {}),
      ...(mesureSon ? { mesureSon } : {}),
      regles: { margeFinSec: 0.45, garderBordsMalEntendus: true, phrasesParLigne: true, diteAutrementAuxBords: true, bavardageStrict: true, ...(style.niveauxDeConfiance ? { niveauxDeConfiance: true } : {}), ...(mesureSon ? { coupeAuCreux: true } : {}), ...(style.rythmeCoupes !== "actuel" ? { rythmeCoupes: style.rythmeCoupes } : {}), ...(style.fauxPositifs ? { fauxPositifs: true } : {}), ...(style.reprisesAvecTexte ? { reprisesAvecTexte: true } : {}), ...(etat.cadence ? { imagesParSec: etat.cadence } : {}) },
    });
    // A-11c : les choix déjà faits sont rejoués sur les coupes neuves, avant de calculer les passages gardés.
    if (recalculPret) {
      appliquerRecalcul(etat, c.entrees ?? {}, plan.coupes);
      c.entrees = entreesEffectives();
      entrees = lireEntreesFacecam(c.entrees);
    }
    // Les coupes déjà rétablies par Will (retouche) restent rétablies ; celles qu'il a demandées (« coupe ce passage »)
    // s'ajoutent (lot G : avant, elles étaient ignorées par la chaîne).
    const retablies = new Set(entrees.coupes.retablies);
    // GV2-33 : une coupe demandée en secondes libres est recalée sur un blanc avant de calculer les gardes.
    const demandees = recalerCoupesDemandees(lireReglagesMonteur(c.entrees).coupesDemandees, m);
    const liste = plan.coupes;
    const ordrePrise = demandees.length ? gardesDepuisCoupes(coupesActives({ coupes: { auto: liste, retablies: [...retablies] } }, demandees), plan.dureeSourceSec) : retablies.size ? gardesSans(liste, retablies, plan.dureeSourceSec) : plan.gardes;
    // X-33b : la phrase choisie passe devant ; lue dans les entrées (les coupes refaites ne la portent pas).
    const gardes = reordonner(ordrePrise, ouvertureGardee(etat, entrees, liste, retablies, demandees));
    etat.coupes = {
      mode: plan.mode,
      texteNonRetrouve: plan.texteNonRetrouve,
      liste,
      gardes,
      consignes: plan.consignes,
      dureeSourceSec: plan.dureeSourceSec,
      dureeSortieSec: +gardes.reduce((s, g) => s + g.finSec - g.debutSec, 0).toFixed(3),
      resume: resumeCoupes(plan, [...retablies]),
      ...(() => {
        const ctrl = controlerCoupes(plan, m, [...retablies]);
        return { ...(ctrl.coupesDansUnMot.length ? { coupesDansUnMot: ctrl.coupesDansUnMot } : {}), phrasesManquantes: ctrl.phrasesManquantes, motsApresLaFin: ctrl.motsApresLaFin, phrasesEnDouble: ctrl.phrasesEnDouble, ...(ctrl.phrasesDitesAutrement.length ? { phrasesDitesAutrement: ctrl.phrasesDitesAutrement } : {}) };
      })(),
      ...(plan.recalages.length ? { recalages: plan.recalages } : {}),
      ...(plan.doutes?.length ? { doutes: plan.doutes } : {}),
    };
    if (plan.mode === "texte") {
      etat.coupes.phrases = plan.phrases.map((p) => ({ index: p.index, texte: p.texte, ...(p.debutSec !== undefined ? { debutSec: p.debutSec, finSec: p.finSec } : {}), ...(p.diteAutrement ? { diteAutrement: p.diteAutrement } : {}) }));
      etat.coupes.motsPrise = style.niveauxDeConfiance ? m.map(({ mot, debutSec, finSec }) => ({ mot, debutSec, finSec })) : m;
      etat.coupes.texteMonte = texteMonteDesGardes(etat.coupes, gardes);
    }
    // Vérif V2 (10/10) : la vidéo garde la transcription RECALÉE (le monteur, aux demandes de Will après coup, relit la
    // transcription livrée : sans recalage, les mots repris tombaient dans la première tentative coupée et disparaissaient).
    if (plan.recalages.length && deps.ecrireJsonGz && !simule) {
      const cleRecalee = cle("transcription-recalee.json.gz");
      const deposee = await deps.ecrireJsonGz(cleRecalee, { version: 1, mots: appliquerRecalages(m, plan.recalages), recalages: plan.recalages }).then(() => true, () => false);
      if (deposee) etat.coupes.transcriptionCle = cleRecalee;
    }
  }

  if (etat.coupes && (await attendre("apresCoupes"))) return etat;

  // 2 bis. Agent monteur (lot D) : une fois, dès les coupes (ses cartes sont calées sur le temps du montage).
  if (etat.coupes && deps.monteur && !etat.monteur && !apercu) {
    const coupes = etat.coupes;
    const facecamBrut = ((c.entrees ?? {}) as { facecam?: Record<string, unknown> }).facecam ?? {};
    const avecCoupes = { ...c.entrees, facecam: { ...facecamBrut, coupes: { auto: coupes.liste, retablies: entrees.coupes.retablies, ...(entrees.coupes.ouverture ? { ouverture: entrees.coupes.ouverture } : {}) } } };
    try {
      const r = await deps.monteur({ entrees: avecCoupes, mots: termine("transcrire") ? await motsDeLaTranscription() : [], dureePriseSec: coupes.dureeSourceSec });
      const effets = effetsDesPassages(r.passages ?? []); // Lot I
      etat.monteur = { statut: "fait", cartes: r.cartes, ...(r.entrees ? { entrees: r.entrees } : {}), ...(effets.length ? { effets } : {}) };
      // V6 : ce que le monteur vient de poser (son, image, zooms) vaut DÈS ce tour (le son et la passe partent ensuite).
      c.entrees = entreesEffectives();
      entrees = lireEntreesFacecam(c.entrees);
      // V6 : « coupe ce passage » dit pendant la prise vaut dès la première fabrication (avant : seulement en retouche).
      const demandees = recalerCoupesDemandees(lireReglagesMonteur(c.entrees).coupesDemandees, termine("transcrire") ? await motsDeLaTranscription() : []);
      if (demandees.length && !etat.travaux.son) {
        const gardes = reordonner(gardesDepuisCoupes(coupesActives({ coupes: { auto: coupes.liste, retablies: entrees.coupes.retablies } }, demandees), coupes.dureeSourceSec), ouvertureGardee(etat, entrees, coupes.liste, new Set(entrees.coupes.retablies), demandees));
        etat.coupes = { ...coupes, gardes, dureeSortieSec: +gardes.reduce((s, g) => s + g.finSec - g.debutSec, 0).toFixed(3) };
        // GV2-14 : les sous-titres suivent les coupes demandées.
        if (etat.coupes.mode === "texte") etat.coupes.texteMonte = texteMonteDesGardes(etat.coupes, gardes);
      }
    } catch {
      etat.monteur = { statut: "fait", cartes: [] };
      sauter("Le monteur", "Les consignes n'ont pas pu être appliquées : la vidéo est montée sans elles.");
    }
  }

  // 3. Son monté sur les passages gardés.
  const reglagesSon = lireReglagesMonteur(c.entrees).son;
  if (etat.coupes && aRelancer("son")) {
    const debut = etat.coupes.liste.find((x) => x.type === "debut" && x.debutSec === 0);
    const controleRaccords = lireReglagesCoupesSon(c.styles?.styleVerrouille).coupes.controleRaccords;
    if (controleRaccords) etat.controleRaccords = true;
    else delete etat.controleRaccords;
    const gardes = etat.temoin ? gardesDesPlans(etat.temoin.plans) : etat.coupes.gardes;
    await soumettre("son", async (fichier) => ({
      source,
      depots: { son: await deposer(fichier("son.flac"), "audio/flac") },
      parametres: {
        gardes,
        ...(controleRaccords ? { controleRaccords: true } : {}),
        // Les 3 s de pièce vide filmées au début (fiche de tournage) : le ton de pièce sous les raccords.
        ...(debut && debut.finSec >= 1.5 ? { plaqueSec: [0.3, Math.min(3.3, debut.finSec - 0.3)] } : {}),
        // Lot G : réglages du son demandés au monteur (débruitage, plus / moins fort) ; par défaut, rien ne change.
        ...(reglagesSon.nettoyer === false || reglagesSon.volume !== "normal" ? { voix: { nettoyer: reglagesSon.nettoyer, volume: reglagesSon.volume } } : {}),
        // GV2-33 : fin de voix posée (fondu de 0,12 s au lieu de 0,05 s).
        fonduFinSec: 0.12,
        cles: { son: fichier("son.flac") },
      },
    }));
  }
  if (rate("son")) {
    etat.echec = { brique: "son", message: etat.travaux.son?.erreur?.message ?? "Le son n'a pas abouti.", reessayable: true };
    return etat;
  }

  if (termine("son") && (await attendre("apresSon"))) return etat;

  // 4. Réalisation (dès les coupes et les visages ; visages ratés : cadre centré).
  const visages = etat.travaux.visages?.resultat as { pisteVisageCle?: string; pointsCle?: string; largeurSource?: number; hauteurSource?: number } | undefined;
  realisation: if (etat.coupes && !etat.plans && (termine("visages") || rate("visages"))) {
    let piste: PisteVisage | null = null;
    let pisteIllisible = false;
    if (termine("visages") && visages?.pisteVisageCle && deps.lireJsonGz && !simule) {
      piste = ((await deps.lireJsonGz(visages.pisteVisageCle).catch(() => null)) as PisteVisage | null) ?? null;
      pisteIllisible = !piste;
    }
    // GV2-33 : le travail « visages » a réussi mais la piste n'a pas pu être lue : on attend (6 tours au plus) avant de cadrer au centre.
    if (pisteIllisible && (etat.attentePiste?.plans ?? 0) < ATTENTE_PISTE_TOURS) {
      etat.attentePiste = { ...etat.attentePiste, plans: (etat.attentePiste?.plans ?? 0) + 1 };
      break realisation;
    }
    if (rate("visages") || pisteIllisible) sauter("Le cadrage du visage", "Le visage n'a pas été suivi : cadre centré.");
    const sourceDim = piste?.largeurSource && piste.hauteurSource ? { largeur: piste.largeurSource, hauteur: piste.hauteurSource } : dimensionsSource(etat);
    const m = termine("transcrire") ? await motsDeLaTranscription() : [];
    // EFFETS-V4 fiche 29 : rythme, zooms d'impact et poses lus sur `rythmeVideo.facecam` (éteint : rien ne change).
    const rythme = await rythmeFacecam(c, motsDuMontage(m, etat.coupes.gardes), etat.coupes.dureeSortieSec, "9:16");
    // C-11, C-12 : le style ne passe que s'il demande autre chose que les plans d'aujourd'hui.
    const agrandissement = c.styles?.styleVerrouille?.plans?.agrandissementMaxPct;
    const choisi = agrandissement && agrandissement !== 115 ? agrandissement : undefined;
    const r = realiser({ gardes: etat.coupes.gardes, mots: m, piste, source: sourceDim, rythme: rythme.rythmeRealisation, ...(choisi ? { agrandissementMaxPct: choisi } : {}), ...(rythme.plans ? { regles: rythme.plans } : {}) });
    const zoomsMonteur = zoomsDesPassages(entrees.passages);
    // EFFETS-V4 fiche 29 : les zooms d'impact viennent APRÈS ceux du monteur, qui gagne en cas de chevauchement.
    const zoomsImpacts = rythme.zoomsImpact.filter((z) => !zoomsMonteur.some((x) => z.debutSec < x.finSec && x.debutSec < z.finSec));
    // V6 « interdit de mentir » : les zooms demandés au monteur deviennent des plans serrés (rendus au cadrage).
    // C-11 : à 130 demandé, la taille permise par la prise ; la piste contrôle le visage et les mains sur tout le zoom.
    etat.plans =
      choisi === 130
        ? appliquerZooms(r.plans, [...zoomsMonteur, ...zoomsImpacts], sourceDim, 9 / 16, tailleMaxPermise(choisi, sourceDim, { largeur: 1080, hauteur: 1920 }), piste)
        : appliquerZooms(r.plans, [...zoomsMonteur, ...zoomsImpacts], sourceDim);
    // D-24b : les plans demandés à la main passent après les zooms, avant les autres formats (aucun choix : même tableau).
    etat.plans = plansAvecChoix(etat.plans, { facecam: entrees, reglages: lireReglagesMonteur(c.entrees) }, { source: sourceDim, piste, tailleMaxPct: tailleMaxPermise(agrandissement ?? 115, sourceDim, { largeur: 1080, hauteur: 1920 }) });
    // Lot F1 : plans des autres formats demandés (aucun : rien n'est écrit).
    preparerDeclinaisons(etat, c, { piste, source: sourceDim });
  }

  // 4 bis. Retouche (lot G) : la passe image reprise est gardée si sa bande couvre encore tous les nouveaux cadres.
  if (etat.verifierBande && etat.plans) {
    const bandePasse = (etat.travaux.passe?.resultat as { bande?: { x: number; largeur: number } } | undefined)?.bande;
    const src = dimensionsSource(etat);
    const besoin = bandeAvecDeclinaisons(etat, src) ?? bandeDesPlans(etat.plans, src);
    const couvre = !!bandePasse && besoin.x >= bandePasse.x && besoin.x + besoin.largeur <= bandePasse.x + bandePasse.largeur && echelleSuffit(echelleDeLaPasse(etat.travaux.passe), await echelleVoulue());
    if (!couvre && etat.travaux.passe) {
      delete etat.travaux.passe;
      if (etat.decor?.statut === "applique") delete etat.decor;
    }
    delete etat.verifierBande;
  }

  // 5. Passe image (Look Will) sur la bande utile ; ratée : la prise est recadrée telle quelle.
  const avecPasse = c.briques.etalonnage !== false;
  if (etat.plans && voulue !== null && avecPasse && aRelancer("passe")) {
    const sourceDim = dimensionsSource(etat);
    const lut = c.styles.lut && c.styles.lut.id !== "aucune" ? c.medias?.[c.styles.lut.id] : undefined;
    const look = (c.entrees as { facecamLookWill?: { peauLab?: number[]; murLab?: number[] } }).facecamLookWill;
    const bande = bandeAvecDeclinaisons(etat, sourceDim) ?? bandeDesPlans(etat.plans, sourceDim);
    const echelle = await echelleVoulue();
    await soumettre("passe", async (fichier) => ({
      source,
      depots: { image: await deposer(fichier("image-10bits.mp4"), "video/mp4") },
      parametres: {
        etape: "passe",
        ...parametresCadence(etat.cadence ?? 25),
        ...lumiereStableDeLaCommande(c),
        bande,
        ...(echelle < 1 ? { echelle } : {}),
        image: entrees.image,
        ...demandeRetouche(c),
        ...(termine("visages") && visages?.pointsCle ? { points: await lire(visages.pointsCle), ...(visages.pisteVisageCle ? { piste: await lire(visages.pisteVisageCle) } : {}) } : {}),
        ...(lut ? { lut: { adresse: await lire(lut.cle), intensite: intensiteLutCommande(c.styles.lut) } } : {}),
        ...(look?.peauLab ? { lookWill: look } : {}),
        // Lot G : « plus chaud » / « plus froid » demandé au monteur.
        ...(lireReglagesMonteur(c.entrees).teinte !== "neutre" ? { teinte: lireReglagesMonteur(c.entrees).teinte } : {}),
        cles: { image: fichier("image-10bits.mp4") },
      },
    }));
  }
  if (rate("passe")) sauter("L'image", "La retouche de l'image n'a pas abouti : la vidéo garde l'image d'origine.");

  // 5 bis. Décor IA (lot E1) : option coupée par défaut (étape ignorée) ; tout ou rien, jamais bloquant.
  const passeFaite = !avecPasse || termine("passe") || rate("passe");
  if (deps.decor && !apercu && passeFaite && etat.coupes && !etat.decor) {
    try {
      const imageCle = (etat.travaux.passe?.resultat as { fichierCle?: string } | undefined)?.fichierCle;
      const src = dimensionsSource(etat);
      const fenetre = etat.plans ? fenetreDecor(etat.plans, src) : undefined;
      const bandeX = (etat.travaux.passe?.resultat as { bande?: { x: number } } | undefined)?.bande?.x;
      const r = !etapesOptionnellesPermises().decor ? null : await deps.decor({ ...(imageCle ? { imageCle } : {}), mots: termine("transcrire") ? await motsDeLaTranscription() : [], dureeUtileSec: etat.coupes.dureeSourceSec, ...(fenetre ? { fenetre } : {}), priseCle: prise.cle, ...(bandeX !== undefined ? { bandeX } : {}) });
      etat.decor = !r ? { statut: "ignore" } : r.applique ? { statut: "applique", message: r.message, ...(r.plan ? { plan: { ...r.plan, ...(fenetre ? { fenetre } : {}) } } : {}) } : { statut: "repli", message: r.message };
      // Lot G : décor appliqué → zooms limités à 110 % et cadres gardés dans la fenêtre retouchée.
      if (etat.decor.statut === "applique" && fenetre && etat.plans) etat.plans = plansSousDecor(etat.plans, fenetre, Number((r?.plan as { zoomMax?: number } | undefined)?.zoomMax) || 1.1);
    } catch {
      etat.decor = { statut: "repli", message: "Décor non réussi : la vidéo est livrée avec son vrai décor." };
    }
    if (etat.decor.statut === "repli") sauter("Le décor", etat.decor.message ?? "Décor non réussi : la vidéo est livrée avec son vrai décor.");
  }

  // 5 ter. Lot K : effets réalistes par IA (payants, confirmés), après le décor, avant le cadrage ; jamais bloquant.
  if (passeFaite && etat.coupes && !apercu && (!deps.decor || !!etat.decor) && (!deps.monteur || !!etat.monteur) && !etat.effetsRealistes) {
    const effets = lireEntreesFacecam(c.entrees).passages.map(effetDuPassage).filter((e): e is EffetRealistePrepare => !!e);
    let resultats: ResultatEffetRealiste[] = [];
    const src = dimensionsSource(etat);
    const fenetre = etat.plans ? fenetreDecor(etat.plans, src) : undefined;
    if (effets.length && deps.effetsRealistes && etapesOptionnellesPermises().effetsRealistes) {
      const passe = etat.travaux.passe?.resultat as { fichierCle?: string; bande?: { x: number } } | undefined;
      resultats = await deps
        .effetsRealistes({ effets, ...(passe?.fichierCle ? { imageCle: passe.fichierCle } : {}), priseCle: prise.cle, ...(fenetre ? { fenetre } : {}), ...(passe?.bande ? { bandeX: passe.bande.x } : {}), decorApplique: etat.decor?.statut === "applique" })
        .catch(() => effets.map((e): ResultatEffetRealiste => ({ id: e.id, statut: "rate", raison: "panne", creditsDebites: 0, message: MESSAGE_EFFET_RATE })));
    } else resultats = effets.map((e): ResultatEffetRealiste => ({ id: e.id, statut: "non-lance", raison: "non-confirme", creditsDebites: 0, message: MESSAGE_EFFET_RATE }));
    etat.effetsRealistes = { resultats };
    // Vitre brisée seulement si l'effet a réussi ; objet 3D (repli gratuit) seulement s'il a raté.
    if (etat.monteur?.effets) etat.monteur = { ...etat.monteur, effets: selonEffetsRealistes(etat.monteur.effets, resultats) };
    const reussis = resultats.filter((r) => r.statut === "reussi");
    const morceaux = reussis.map((r) => (r as Extract<ResultatEffetRealiste, { statut: "reussi" }>).morceau);
    const fenetreEffets = morceaux.find((m) => m.fenetre)?.fenetre ?? fenetre;
    if (morceaux.length && fenetreEffets && etat.plans) etat.plans = plansLargesPendant(etat.plans, morceaux, fenetreEffets);
    // « Effet non réussi — Réessayer » quand Will l'avait confirmé (une version sans accord n'en parle pas).
    if (resultats.some((r) => r.statut === "rate")) sauter("Un effet réaliste", "Effet non réussi — Réessayer : la vidéo est livrée dans sa version gratuite.");
  }

  // 6. Piste montée pré-cadrée et contrôles machine.
  const imagePrete = passeFaite && (apercu || ((!deps.decor || !!etat.decor) && !!etat.effetsRealistes));
  if (imagePrete && etat.plans && (await attendre("apresImage"))) return etat;
  if (etat.plans && termine("son") && imagePrete && (!temoin || etat.temoin) && aRelancer("cadrage")) {
    const passe = etat.travaux.passe?.resultat as { fichierCle?: string; bande?: { x: number } } | undefined;
    const sonCle = (etat.travaux.son?.resultat as { fichierCle?: string } | undefined)?.fichierCle ?? cle("son.flac");
    const avecImage = termine("passe") && !!passe?.fichierCle;
    const echelle = echelleDeLaPasse(etat.travaux.passe);
    const plans = etat.temoin?.plans ?? etat.plans;
    await soumettre("cadrage", async (fichier) => ({
      source: avecImage ? await lire(passe!.fichierCle!) : source,
      depots: { montage: await deposer(fichier("montage.mov"), "video/quicktime"), vignette: await deposer(fichier("vignette.jpg"), "image/jpeg") },
      parametres: {
        etape: "cadrage",
        ...parametresCadence(etat.cadence ?? 25),
        ...(avecImage ? { bande: passe!.bande ?? { x: 0 } } : { preparer: true, bande: { x: 0 } }),
        ...(avecImage && echelle < 1 ? { echelle } : {}),
        plans: plans.map((p) => ({ debutSec: p.debutSec, finSec: p.finSec, priseDebutSec: p.priseDebutSec, priseFinSec: p.priseFinSec, cadre: p.cadre })),
        son: await lire(sonCle),
        // Contrôle de synchro (10/10) : le son de chaque plan est comparé à celui de la prise au même instant.
        prise: source,
        ...(termine("visages") && visages?.pisteVisageCle ? { piste: await lire(visages.pisteVisageCle) } : {}),
        sortie: sortieCadrage(qualite),
        // Lot E1 : morceaux du décor IA (son de la prise gardé, zoom limité) ; absent : image de la passe.
        ...(planCadrage() ? { decor: await planDecorPourCadrage(planCadrage()!) } : {}),
        cles: { montage: fichier("montage.mov"), vignette: fichier("vignette.jpg") },
      },
    }));
  }
  if (termine("cadrage") && (await attendre("apresCadrage"))) return etat;
  // 6 bis. Mots de la vidéo montée (sous-titres, agent monteur) : texte validé calé sur le son monté.
  if (etat.coupes && termine("son") && etat.mots?.statut !== "fait") await calerMots();

  // X-37 : l'animation est choisie sur la vidéo entière, puis le son et l'image ne sont refaits qu'autour d'elle.
  if (temoin && !etat.temoin) {
    if (!etat.plans || !termine("son") || etat.mots?.statut !== "fait") return etat;
    const x = { etat, commande: c, ctx, deps, cle, mots: async () => corrigerMots(await motsMontesActuels(), lireReglagesMonteur(c.entrees).correctionsSousTitres).mots, motsAvant };
    const passage = await preparerTemoin(x);
    if (passage === "attendre") return etat;
    if (!passage) return temoinRate();
    const r = plansAuRendu(c, etat.plans, passage);
    etat.temoin = { decalageSec: r.decalageSec, plans: [...r.plans] };
    delete etat.travaux.son;
    delete etat.travaux.cadrage;
    return etat;
  }

  if (rate("cadrage")) {
    etat.echec = { brique: "cadrage", message: etat.travaux.cadrage?.erreur?.message ?? "Le montage n'a pas abouti.", reessayable: true };
    return etat;
  }
  // A-10a : les animations, sur la piste montée, avant les autres formats (commande sans marque : rien).
  // X-22c : un aperçu n'attend pas une animation : celle d'avant sert si la piste n'a pas changé, sinon il sort sans.
  if (apercu && !temoin && marqueAnimation(c.entrees) && etat.animation?.statut !== "fait") sauter("Les animations", "L'aperçu est montré sans les animations.");
  if ((!apercu || temoin) && marqueAnimation(c.entrees) && termine("cadrage") && etat.mots?.statut === "fait" && (!deps.monteur || etat.monteur)) {
    const motsCorriges = async () => corrigerMots(await motsMontesActuels(), lireReglagesMonteur(c.entrees).correctionsSousTitres).mots;
    if ((await avancerAnimation({ etat, commande: c, ctx, deps, cle, mots: motsCorriges, motsAvant })) === "attendre") return etat;
    // X-37 : un témoin sans son animation n'aurait rien à montrer.
    if (temoin && etat.animation?.statut !== "fait") return temoinRate();
    if (etat.animation?.statut === "sans" && etat.animation.phrase && !etat.sauts.some((s) => s.brique === "Les animations")) sauter("Les animations", etat.animation.phrase);
  }
  // Lot F1 : pistes pré-cadrées des autres formats (aucun demandé : rien n'est soumis).
  if (!apercu) await avancerDeclinaisons(etat, c, ctx, deps);
  // A-10b : leurs animations, après celle du 9:16 (commande sans marque ou sans format : rien).
  if (!apercu && marqueAnimation(c.entrees) && etat.animation && etat.declinaisons) {
    await avancerAnimationsFormats({ etat, commande: c, ctx, deps, cle, mots: async () => corrigerMots(await motsMontesActuels(), lireReglagesMonteur(c.entrees).correctionsSousTitres).mots });
    for (const [ratio, f] of Object.entries(etat.animation.formats ?? {})) {
      if (f.statut === "sans" && f.phrase && etat.animation.statut === "fait" && !etat.sauts.some((s) => s.brique === `Les animations en ${ratio}`)) sauter(`Les animations en ${ratio}`, f.phrase);
    }
  }
  if (termine("cadrage") && etat.mots?.statut === "fait" && (apercu || declinaisonsFinies(etat))) {
    // 7. Habillage (lot C) : cartes puis composition finale ; panne définitive → piste montée livrée sans lui.
    // A-13 : contrôle de fin allumé, le son du fichier livré est visé (éteint : les MÊMES outils).
    const sonLivre = deps.habillage && outilsAvecSonLivre(deps.habillage, (await deps.controleCommun?.().catch(() => false)) === true);
    const outils = sonLivre && apercu ? outilsApercu(sonLivre) : sonLivre;
    if (outils && !etat.habillage?.abandonne && !etat.habillage?.sortie && (apercu || !deps.monteur || etat.monteur)) {
      try {
        await habiller(outils);
        delete etat.renduInjoignable;
      } catch (e) {
        if (!(e instanceof ErreurRendu)) throw e;
        // Panne passagère (studio-rendu qui redémarre) : on reprend au tour suivant ; définitive : livrée sans habillage.
        if (!renduPassager(etat, e)) {
          // B-06 : un second essai, sous un identifiant neuf (`-relance`), avant de livrer sans sous-titres.
          if (!etat.relanceHabillage && (await arretClairAllume(deps))) {
            etat.relanceHabillage = true;
            delete etat.renduInjoignable;
            delete etat.habillage?.composition;
            delete etat.habillage?.sortie;
            return etat;
          }
          etat.habillage = { ...(etat.habillage ?? { cartes: [], base: baseVide() }), abandonne: true };
          sauter(BRIQUE_SANS_SOUS_TITRES, etat.relanceHabillage ? PHRASE_SOUS_TITRES_MANQUANTS : "L'habillage n'a pas abouti : la vidéo est livrée sans sous-titres ni cartes.");
        }
      }
    }
    // X-22c : sans habillage, il n'y a pas de mention : la piste nue ne sort jamais comme aperçu.
    if (apercu) {
      const sortie = etat.habillage?.sortie;
      const defaut = !outils || etat.habillage?.abandonne ? "L'aperçu n'a pas abouti." : sortie ? controleApercu(sortie.mesures, etat.habillage!.base.dureeSec) : null;
      if (defaut) {
        etat.echec = { brique: "export", message: defaut, reessayable: true };
        return etat;
      }
    }
    // 10/10 : couleurs de l'export aberrantes face à la prise étalonnée → jamais livrée (la version d'avant reste en ligne).
    if (couleursBloquent(etat.habillage?.sortie?.mesures)) {
      if (!etat.habillage!.remesureCouleurs) {
        // S-04c : 1er constat : l'habillage est refait et remesuré UNE fois (rendu local, 0 €) ; cartes reprises, prise et son intacts.
        etat.habillage = { ...etat.habillage!, remesureCouleurs: true };
        delete etat.habillage.sortie;
        delete etat.habillage.composition;
        return etat;
      }
      etat.echec = { brique: "export", message: MESSAGE_COULEURS, reessayable: false };
      return etat;
    }
    if ((!deps.habillage || etat.habillage?.sortie || etat.habillage?.abandonne) && (await attendre("apresHabillage"))) return etat;
    // Lot F1 : compositions des autres formats (aucun demandé : rien n'est fait).
    if (!apercu && outils && etat.habillage && etat.declinaisons) await avancerHabillagesFormats(etat, c, ctx, outils);
    const habillageRegle = !deps.habillage || !!etat.habillage?.sortie || !!etat.habillage?.abandonne;
    if (habillageRegle && (apercu || !deps.habillage || !etat.habillage || habillagesFormatsRegles(etat))) {
      if (await attendre("avantControle")) return etat;
      if (await relectureReglee()) etat.fini = true;
    }
  }
  return etat;

  /** C-08a : échelle de la passe image (1 : pleine taille, la demande d'avant). Réglage illisible : 1. */
  async function echelleVoulue(): Promise<number> {
    if (echelleInterdite(c) || (await deps.hauteurUtile?.().catch(() => false)) !== true) return 1;
    // Autres formats : pleine taille tant que `declinaisons.ts` ne reporte pas l'échelle sur leurs cadres.
    if (etat.declinaisons) return 1;
    return echelleUtile({ source: dimensionsSource(etat), tailleMaxPct: c.styles?.styleVerrouille?.plans?.agrandissementMaxPct ?? 115, cadresFormats: [] });
  }

  /**
   * Lot G : relecture ciblée de la vidéo finie. Rend vrai quand elle est réglée (faite, ignorée ou pas demandée) ; une
   * correction remet la chaîne en route sur les seules étapes qu'elle touche (comme une retouche).
   */
  async function relectureReglee(): Promise<boolean> {
    // D-15 : en deux passes, les mesures se font aussi sans Claude, et « faite » n'arrête plus tant qu'il reste à revoir.
    const deux = deuxPassesDemandees(c.entrees);
    const appelPermis = !!deps.relire && !c.plafondClaudeAtteint;
    if (apercu || !ctx.relecture || (!deux && !appelPermis) || (etat.relecture?.statut === "faite" && !etat.relecture.aRevoir?.length) || etat.relecture?.statut === "ignoree") return true;
    const montage = etat.travaux.cadrage?.resultat as { fichierCle?: string; dureeSec?: number } | undefined;
    const finale = etat.habillage?.sortie?.fichierCle ?? montage?.fichierCle;
    if (!finale) {
      etat.relecture = { statut: "ignoree" };
      return true;
    }
    if (!etat.relecture || etat.relecture.statut === "faite") {
      const dureeSec = Number(montage?.dureeSec) || etat.coupes?.dureeSortieSec || 0;
      const raccords: number[] = [];
      let t = 0;
      for (const g of etat.coupes?.gardes.slice(0, -1) ?? []) raccords.push(+(t += g.finSec - g.debutSec).toFixed(3));
      const sup = etat.habillage?.base.supplements;
      // Lot I : un effet spécial est relu au milieu, sous l'identifiant de son passage.
      const parCle = new Map([...(etat.habillage?.cartes ?? []), ...(etat.habillage?.effets ?? [])].map((x) => [x.demande.sortie.cle, x.id]));
      const cartes = [
        ...(sup?.ecransPartages ?? []).map((x) => ({ id: parCle.get(x.carteCle) ?? x.carteCle, debutSec: x.debutSec, finSec: x.finSec, ecranPartage: true })),
        ...(sup?.cartesPleinEcran ?? []).map((x) => ({ id: parCle.get(x.carteCle) ?? x.carteCle, debutSec: x.debutSec, finSec: x.finSec, ecranPartage: false })),
        ...(etat.habillage?.base.supplementsMiseEnPage?.misesEnPage ?? []).map((x) => ({ id: parCle.get(x.carteCle) ?? x.carteCle, debutSec: x.debutSec, finSec: x.finSec, ecranPartage: true })),
      ];
      const prete = deux ? preparerPasse(etat, c.entrees ?? {}, raccords, dureeSec) : undefined;
      // Rien à montrer à Claude : les mesures seules, tout de suite.
      if (prete && (!appelPermis || !prete.regard?.length)) {
        etat.relecture = prete;
        return await passeConclue(dureeSec);
      }
      const idsEffets = new Set((etat.habillage?.effets ?? []).map((x) => x.id));
      const instants = prete ? prete.regard!.map((i) => ({ nom: `p${prete.passe}-${i.nom}`, instantSec: i.instantSec, legende: i.nom, elementId: i.partieId })) : instantsDeControle({ dureeSec, raccordsSec: raccords, cartes: cartes.filter((x) => x.debutSec < dureeSec) }).map((i) => (i.elementId && idsEffets.has(i.elementId) ? { ...i, legende: `${i.legende.replace(/^Carte/, "Effet spécial")} — le visage doit rester visible` } : i));
      const depots: Record<string, string> = {};
      const cles: Record<string, string> = {};
      for (const i of instants) {
        cles[i.nom] = cle(`controle/${i.nom}.jpg`);
        depots[i.nom] = await deposer(cles[i.nom], "image/jpeg");
      }
      await soumettre("controle", { source: await lire(finale), depots, parametres: { etape: "images", masquerVisages: true, instants: instants.map((i) => ({ nom: i.nom, instantSec: i.instantSec })), largeur: 540, cles } });
      etat.relecture = { ...prete, statut: "images", instants };
      return false;
    }
    // La relecture est facultative : une extraction ratée (même réessayable) n'est pas refaite, la vidéo est livrée.
    if (etat.travaux.controle?.statut === "echec") {
      if (deux) return await passeConclue(Number(montage?.dureeSec) || 0);
      etat.relecture = { statut: "ignoree" };
      sauter("La relecture", "Les images de contrôle n'ont pas pu être extraites : la vidéo est livrée sans relecture.");
      return true;
    }
    if (!termine("controle")) return false;
    const rendues = ((etat.travaux.controle?.resultat as { images?: { nom: string; cle: string; masquee?: unknown }[] } | undefined)?.images ?? []).filter((x) => x && typeof x.cle === "string");
    const images = (etat.relecture.instants ?? []).flatMap((i) => {
      const r = rendues.find((x) => x.nom === i.nom);
      // X-01b : la marque vient de l'aligneur ; absente (ancien aligneur), la porte refuse l'image.
      return r ? [{ cle: r.cle, legende: i.legende, elementId: i.elementId, ...(r.masquee === true ? { masquee: true } : {}) }] : [];
    });
    if (deux) {
      // La réponse est gardée avant d'être suivie : une reprise ne repaie pas l'appel.
      if (!etat.relecture.reponse && images.length && appelPermis) {
        // La légende d'une image est son nom seul : c'est lui que Claude rend.
        const lues = images.map((i) => ({ ...i, nom: i.legende }));
        const recu = await deps.relire!({ images: lues, entrees: c.entrees ?? {}, deuxPasses: { passe: etat.relecture.passe ?? 1 } }).catch(() => null);
        etat.relecture.reponse = recu ? { ...(recu.lecture ? { lecture: recu.lecture } : {}), ...(recu.corrections ? { corrections: recu.corrections } : {}), ...(recu.sansImage ? { sansImage: true } : {}) } : {};
        return false;
      }
      return await passeConclue(Number(montage?.dureeSec) || 0);
    }
    const r = images.length ? await deps.relire!({ images, entrees: c.entrees ?? {} }).catch(() => null) : null;
    if (!r?.entrees) {
      etat.relecture = { statut: "faite", defauts: r?.defauts ?? [], correction: null };
      return true;
    }
    return refaireAvec(r.entrees, { statut: "faite", defauts: r.defauts, correction: r.correction ?? null, entrees: r.entrees });
  }

  /** D-15 : juge la passe ; rend vrai quand plus rien n'est à refaire. */
  async function passeConclue(dureeSec: number): Promise<boolean> {
    let n = 0;
    // Le 9:16 est mesuré comme les autres formats ; piste absente ou illisible : aucune mesure de format.
    const clePiste = (etat.travaux.visages?.resultat as { pisteVisageCle?: string } | undefined)?.pisteVisageCle;
    const piste = clePiste ? ((await deps.lireJsonGz?.(clePiste).catch(() => null)) as PisteVisage | null | undefined) : null;
    const format = controleVertical(etat, piste, { sousTitres: c.briques["sous-titres"] !== false });
    const suite = conclurePasse({ etat, entrees: c.entrees ?? {}, format, dureePriseSec: etat.coupes?.dureeSourceSec ?? dureeSec, nouvelId: (p) => `${p}-relu-${etat.tour ?? 0}-${n++}` });
    // Journal : les codes seulement, jamais un texte lu à l'image.
    const codes = [...new Set((suite.relecture.defauts ?? []).map((d) => d.defaut))];
    if (codes.length) console.warn(`[facecam] relecture ${suite.relecture.passe}/2 de ${c.videoId} : ${codes.join(", ")}`);
    if (suite.entrees) return refaireAvec(suite.entrees, suite.relecture);
    etat.relecture = suite.relecture;
    return true;
  }

  /** Correction : appliquée par la retouche (seules les étapes touchées sont refaites), dans ce même travail. */
  function refaireAvec(entrees: Record<string, unknown>, relecture: NonNullable<EtatChaine["relecture"]>): false {
    const montage = etat.travaux.cadrage?.resultat as { dureeSec?: number } | undefined;
    const avant = signatureMontage(c.entrees, c.styles?.styleVerrouille);
    const parties = partiesARefaire(avant, signatureMontage(entrees, c.styles?.styleVerrouille));
    const reprise = repriseDeLaChaine(etat, avant, Number(montage?.dureeSec) || 0);
    const cartesCorrigees = cartesDe(lireEntreesFacecam(entrees).passages as PassageMonteur[]);
    const suite = etatPourRetouche(reprise, { entrees }, parties, cartesCorrigees);
    const sauts = etat.sauts;
    const monteurEntrees = etat.monteur?.entrees;
    // A-11c : un recalcul non abouti doit survivre à la correction, sinon la version rangerait l'empreinte neuve sur les anciennes coupes.
    const recalcul = etat.recalcul;
    // D-15 : le choix des cartes automatiques reste le même au second habillage.
    const memoireCartes = relecture.passe && etat.memoireCartes ? { memoireCartes: etat.memoireCartes } : {};
    // B-16 : ni le son ni les passages gardés ne changent : la réécoute faite reste valable.
    const { premiere: _premiere, ...ecoute } = etat.reecoute ?? {};
    void _premiere;
    const reecoute = etat.reecoute && !parties.has("assemblage") && !parties.has("son") ? (ecoute as EtatReecoute) : undefined;
    for (const k of Object.keys(etat) as (keyof EtatChaine)[]) delete etat[k];
    Object.assign(etat, suite, {
      ...(reecoute ? { reecoute } : {}),
      sauts,
      ...(recalcul ? { recalcul } : {}),
      tour: (etatPrecedent.tour ?? 0) + 1,
      monteur: { ...suite.monteur!, ...(monteurEntrees ? { entrees: monteurEntrees } : {}) },
      relecture,
      ...memoireCartes,
    } satisfies Partial<EtatChaine>);
    return false;
  }

  /** Lot G : le plan du décor avec une adresse de lecture par morceau retouché (le studio-aligneur lit des adresses). */
  async function planDecorPourCadrage(plan: Record<string, unknown>): Promise<Record<string, unknown>> {
    const morceaux = Array.isArray(plan.morceaux) ? (plan.morceaux as { source?: string; fichierCle?: string }[]) : [];
    return { ...plan, morceaux: await Promise.all(morceaux.map(async (m) => ((m.source === "decor" || m.source === "effet") && m.fichierCle ? { ...m, adresse: await lire(m.fichierCle) } : m))) };
  }

  /** Plan donné au cadrage : décor appliqué et / ou morceaux des effets réalistes réussis (lot K) ; sinon rien. */
  function planCadrage(): Record<string, unknown> | undefined {
    const decor = etat.decor?.statut === "applique" ? etat.decor.plan : undefined;
    const morceaux = (etat.effetsRealistes?.resultats ?? []).flatMap((r) => (r.statut === "reussi" ? [r.morceau] : []));
    const src = dimensionsSource(etat);
    return planAvecEffets(decor, morceaux, etat.plans ? fenetreDecor(etat.plans, src) : undefined);
  }

  /**
   * 10/10 : garde-fou des couleurs de la composition finale — la prise étalonnée (passe image) et les instants comparés.
   * Rien quand l'image ne vient pas de la passe (décor IA, effet réaliste réussi, multicaméra) ou sans passe.
   */
  function controleCouleurs(couverts: { debutSec: number; finSec: number }[], dureeSec: number, multicamera: boolean): { controleCouleurs?: { referenceCle: string; paires: ControleCouleurs["paires"] } } {
    const passe = etat.travaux.passe?.resultat as { fichierCle?: string; bande?: { x: number } } | undefined;
    const effetReussi = etat.effetsRealistes?.resultats.some((r) => r.statut === "reussi");
    if (apercu || !termine("passe") || !passe?.fichierCle || !etat.plans?.length || multicamera || effetReussi || etat.decor?.statut === "applique") return {};
    const paires = pairesCouleurs(etat.plans, passe.bande?.x ?? 0, couverts, dureeSec, undefined, echelleDeLaPasse(etat.travaux.passe));
    return paires.length ? { controleCouleurs: { referenceCle: passe.fichierCle, paires } } : {};
  }

  function baseVide(): BaseComposition {
    return { plans: [], segments: [], dureeSec: 0 };
  }

  /** Mots de la vidéo montée : ceux déposés sur R2 (calés), sinon ceux de la transcription remis sur le montage. */
  async function motsMontesActuels(): Promise<MotHorodate[]> {
    const depose = etat.mots?.cle && deps.lireJsonGz && !simule ? ((await deps.lireJsonGz(etat.mots.cle).catch(() => null)) as { mots?: MotHorodate[] } | null) : null;
    if (Array.isArray(depose?.mots)) return depose.mots;
    const montes = motsDuMontage(termine("transcrire") ? await motsDeLaTranscription() : [], etat.coupes!.gardes);
    const texteMonte = texteMonteDesGardes(etat.coupes!, etat.coupes!.gardes);
    return texteMonte && montes.length ? horodaterMotsPrononces(texteMonte.split(/\s+/).filter(Boolean), montes) : montes;
  }

  /** Mots du montage d'avant une retouche des coupes : ceux déposés alors, sinon ceux de la transcription. */
  async function motsAvant(motsCle: string | undefined, gardes: Intervalle[]): Promise<MotHorodate[]> {
    const depose = motsCle && deps.lireJsonGz && !simule ? ((await deps.lireJsonGz(motsCle).catch(() => null)) as { mots?: MotHorodate[] } | null) : null;
    if (Array.isArray(depose?.mots)) return depose.mots;
    return motsDuMontage(termine("transcrire") ? await motsDeLaTranscription() : [], gardes);
  }

  async function habiller(outils: OutilsMontage): Promise<void> {
    const montage = etat.travaux.cadrage?.resultat as { fichierCle?: string; dureeSec?: number; vignetteCle?: string } | undefined;
    if (!etat.habillage) {
      // GV2-33 : effets spéciaux demandés, travail « visages » réussi, piste illisible : on attend (6 tours au plus) avant de les préparer sans elle.
      const pisteEffets = etat.monteur?.effets?.length ? await lirePisteDesEffets() : { piste: null, illisible: false };
      if (pisteEffets.illisible && (etat.attentePiste?.effets ?? 0) < ATTENTE_PISTE_TOURS) {
        etat.attentePiste = { ...etat.attentePiste, effets: (etat.attentePiste?.effets ?? 0) + 1 };
        return;
      }
      // Vérif V1 : mots corrigés dans les sous-titres depuis le fil, réappliqués à chaque habillage.
      const corriges = corrigerMots(await motsMontesActuels(), lireReglagesMonteur(c.entrees).correctionsSousTitres).mots;
      // X-37 : les mots de la fenêtre, recalés à zéro ; ni cartes, ni effets, ni bruitages du monteur.
      const fenetre = etat.temoin;
      const dureeSec = fenetre?.plans.at(-1)?.finSec ?? (Number(montage?.dureeSec) || etat.coupes!.dureeSortieSec);
      const mots = fenetre ? motsDeLaFenetre(corriges, fenetre.decalageSec, dureeSec) : corriges;
      // Mission H : multicaméra (une fois ; panne ou option coupée : une seule caméra).
      if (deps.multicamera && !etat.multicamera && !apercu) {
        const piste = await deps.multicamera({ pisteCle: montage?.fichierCle ?? cle("montage.mov"), dureeSec, mots, coupesPrefereesSec: [], consignes: etat.coupes!.consignes.map((x) => x.texte) }).catch(() => null);
        etat.multicamera = { statut: "fait", ...(piste ? { piste } : {}) };
      }
      const multicamera = multicameraPourComposition(etat.multicamera?.piste, !simule);
      // Raccords du montage (temps monté) : les groupes de sous-titres s'y calent.
      const coupesSec: number[] = [];
      let t = 0;
      for (const g of (fenetre ? gardesDesPlans(fenetre.plans) : etat.coupes!.gardes).slice(0, -1)) coupesSec.push(+(t += g.finSec - g.debutSec).toFixed(3));
      let cartes: CartePosee[] | undefined;
      if (etat.monteur?.cartes.length && !fenetre) {
        cartes = [];
        for (const m of etat.monteur.cartes.map((x) => carteDansLaVideo(x, dureeSec)).filter((x): x is CarteMonteur => !!x)) {
          const code = m.codeCle && deps.lireJsonGz && !simule ? ((await deps.lireJsonGz(m.codeCle).catch(() => null)) as CodeCarte | null) : null;
          const posee = cartePosee(m, code, c.intensite?.niveau);
          if (posee) cartes.push(posee);
        }
      }
      // X-23 : une capture retirée depuis ne sort plus, même reprise d'une version d'avant ; lecture en panne : retirée.
      if (cartes?.some((x) => x.expliquer)) cartes = expliquerEncorePermis(cartes, { captures: await deps.captures?.().catch(() => undefined), mots });
      const lut = c.styles.lut && c.styles.lut.id !== "aucune" ? c.medias?.[c.styles.lut.id] : undefined;
      // Vérif V1 : les cartes automatiques retirées depuis le chat ne reviennent pas.
      const retirees = lireReglagesMonteur(c.entrees).cartesAutoRetirees;
      // 10/10 : gestes de Will sur les cartes automatiques depuis la fiche (retirée, déplacée, texte), de la prise au montage.
      const gardes = etat.coupes!.gardes;
      const cartesAuto = ajustementsAuMontage(lireReglagesMonteur(c.entrees).cartesAuto, (s) => priseVersMonteeGardes(s, gardes));
      // V6 P0 n° 9 : les effets spéciaux occupent leur passage (aucune carte automatique dessus).
      const occupes = (fenetre ? [] : (etat.monteur?.effets ?? [])).filter((p) => p.finSec > p.debutSec).map((p) => ({ debutSec: p.debutSec, finSec: p.finSec }));
      // GV-MD-05b : historique des cartes lu UNE fois, figé dans l'état ; une lecture en panne ou une mémoire vide ne fige rien.
      const memoire = entrees.memoireCartes ?? etat.memoireCartes ?? (deps.memoireCartes ? await deps.memoireCartes().catch(() => undefined) : undefined);
      if (memoire && !entrees.memoireCartes && !etat.memoireCartes) etat.memoireCartes = memoire;
      const emphase = etat.emphaseValidee ?? emphaseDuScript(c);
      // X3-05 : retraits du cran de dosage, ajoutés à ceux de Williams (sans cran : la même liste, rien de calculé).
      const retireesTotal = retireesAvecDosage(c.dosageMotion?.cran, retirees, { mots, dureeSec, ...(memoire ? { memoireCartes: memoire } : {}), ...(cartes ? { cartes } : {}), ...(cartesAuto.length ? { cartesAuto } : {}), ...(occupes.length ? { occupes } : {}) }, budgetDuStyle(c));
      const cartesAutoRetirees = retireesTotal.length ? { cartesAutoRetirees: retireesTotal } : {};
      // A-10a : animation faite : les cartes automatiques du 9:16 diraient deux fois la même chose.
      const anime = animationFaite(etat);
      const sans916 = anime ? retireesAvecDosage("aucun", retireesTotal, { mots, dureeSec, ...(memoire ? { memoireCartes: memoire } : {}), ...(cartes ? { cartes } : {}), ...(cartesAuto.length ? { cartesAuto } : {}), ...(occupes.length ? { occupes } : {}) }) : retireesTotal;
      const placement = await placementDeLaCommande(c, fenetre ? { ...etat, plans: fenetre.plans } : etat, simule ? undefined : deps.lireJsonGz);
      const h: HabillageFacecam = finDeChaine(habillageFacecam({
        ...placement,
        pisteMonteeCle: montage?.fichierCle ?? cle("montage.mov"),
        dureeSec,
        mots,
        coupesSec,
        ...(memoire ? { memoireCartes: memoire } : {}),
        ...(cartes ? { cartes } : {}),
        ...(sans916.length ? { cartesAutoRetirees: sans916 } : {}),
        ...(cartesAuto.length ? { cartesAuto } : {}),
        ...(occupes.length ? { occupes } : {}),
        ...(emphase.length ? { emphase } : {}),
        versionSimple: !!c.plafondClaudeAtteint,
        ...sousTitresMaisonDe(c),
        ...(lut ? { lookLutCle: lut.cle, lookLutIntensite: intensiteLutCommande(c.styles.lut) / 100 } : {}),
        // Cartes rendues à leur taille normale : mêmes fichiers pour l'aperçu et la vraie vidéo, sans préfixe.
        prefixeCartes: cleResultat(c, ctx.versionId, "cartes"),
      }), c.entrees, cleResultat(c, ctx.versionId, "cartes"), sauter);
      const demandes: EtatHabillage["cartes"] = [];
      const { entree: e, couverts: sousAnimation } = poserAnimation(anime, h.entree);
      // Lot R2 : plan de scènes (option éteinte par défaut : sans `deps.planScenes`, rien n'est composé ni ajouté) ; 9:16 seulement.
      // X3-05 : cran `aucun` : pas de plan de scènes pour cette vidéo.
      const optionPlan = deps.planScenes && !apercu && !anime && c.dosageMotion?.cran !== "aucun" ? await deps.planScenes().catch(() => undefined) : undefined;
      if (optionPlan) {
        // C9-37-b (20/11) : pièces d'objets permises par le profil figé ; aucune = rien ajouté (requête et plan identiques).
        etat.planScenes = await planPourVideo({ generateur: "facecam", mots: mots.map((m) => ({ texte: m.mot, debutSec: m.debutSec, finSec: m.finSec })), dureeSec, facecam: true, format: FORMAT_PLAN_FACECAM, appeler: optionPlan.appeler, memo: etat.planScenes, ...((p) => (p.length ? { objetsPermis: p } : {}))(piecesPermisesDesEntrees(c.entrees)) });
      }
      // Lot G : sous-titres corrigés par Will (recalque) : ses groupes et ses mots, tels quels.
      // D-23 : les passages retirés sont marqués à nouveau sur ces groupes ; une ancienne marque est ôtée.
      if (etat.sousTitres?.length) e.segments = marquerRetires(etat.sousTitres.map((s) => ({ ...s, masque: undefined })), sousTitresMaisonDe(c).sousTitresOrdres?.retires);
      for (const carte of h.cartes) {
        // Lot G : une carte identique déjà rendue par une version d'avant est reprise telle quelle (rien n'est rendu).
        const deja = etat.cartesReprises?.find((x) => x.empreinte === empreinte(JSON.stringify(carte.parametres)));
        if (deja) {
          const remplacer = <T extends { carteCle: string }>(l?: T[]) => l?.map((x) => (x.carteCle === carte.cle ? { ...x, carteCle: deja.cle } : x));
          e.ecransPartages = remplacer(e.ecransPartages);
          e.cartesPleinEcran = remplacer(e.cartesPleinEcran);
          e.misesEnPage = remplacer(e.misesEnPage);
          demandes.push({ id: carte.id, demande: demandeRenduCarte({ ...carte, cle: deja.cle }, ""), statut: "faite", essais: 0 });
          continue;
        }
        const signe = await outils.signer({}, [{ cle: carte.cle, mime: "video/mp4" }]);
        const demande = demandeRenduCarte(carte, signe.depots[carte.cle] ?? "");
        await outils.rendu().soumettre(demande);
        demandes.push({ id: carte.id, demande, statut: "soumise", essais: 0 });
      }
      // Lot I : effets spéciaux (après les cartes) ; leur carte révélée part avec les autres cartes.
      const fx = etat.monteur?.effets?.length && !fenetre ? await effetsDeLaChaine(montage, coupesSec, dureeSec, outils, pisteEffets) : null;
      // V6 : bruitages demandés au monteur (banque du studio), posés au mixage avec ceux des effets.
      const dejaPoses = [...(fx?.bruitages ?? []), ...(fenetre ? [] : bruitagesDemandes(lireReglagesMonteur(c.entrees).son.bruitages, dureeSec))];
      // D-11 : les sons des animations passent après ceux du monteur et des effets ; commande sans marque : aucun.
      const sonsDesPlaquettes = (bloc: BlocAnimation | null | undefined) =>
        bruitagesDesAnimations({ entrees: c.entrees, style: (c.styles?.styleVerrouille ?? STYLE_NEUTRE).bruitages, bloc: bloc ?? null, mots, dureeSec, mouvementUni: marqueAnimation(c.entrees)?.mouvementUni === 1, dejaPoses });
      // X-37 : le témoin n'a pas ces sons (le bloc compte les mots de la vidéo entière, pas ceux de sa fenêtre).
      const sons916 = sonsDesPlaquettes(fenetre ? undefined : anime?.bloc);
      if (etat.animation && (sons916.places.length || sons916.retires)) etat.animation.bruitages = sons916;
      const bruitages = [...dejaPoses, ...sons916.places];
      for (const carte of fx?.cartes ?? []) {
        await outils.rendu().soumettre(carte.demande);
        demandes.push({ ...carte, statut: "soumise", essais: 0 });
      }
      // Lot F1 : habillage des autres formats (mêmes mots, mêmes raccords, mêmes cartes ; aucun format : rien). APRÈS les
      // cartes du 9:16 (Vérif V2) : studio-rendu rend un long travail à la fois, la vidéo attendue passe d'abord.
      // BR-DESSIN-FACECAM-a : éteint (option sans `dessin`, ou entrée bibliothèque qui ne permet pas `plan-scenes.facecam`) = plan tel quel (même objet).
      const dessine = dessinFacecamPermis({ planScenesFacecam: true, dessin: optionPlan?.dessin, entrees: c.entrees }) ? planFacecamPourSupplements(etat.planScenes?.plan ?? undefined, { permis: true, bande: bandeSousTitres("9:16", FORMAT_PLAN_FACECAM, e.positionSousTitresPct), occupes: [...(e.cartesPleinEcran ?? []), ...(fx?.cartesPleinEcran ?? []), ...(e.ecransPartages ?? [])] }) : undefined;
      if (dessine?.retirees.length) etat.planScenesRetirees = dessine.retirees;
      if (etat.declinaisons) {
        // D-11 : gardés avec l'état, un format ajouté plus tard les reçoit aussi. Sans la marque : rien.
        if (c.entrees?.facecamBruitages === 1 && dejaPoses.length) etat.declinaisons.sonsCommuns = dejaPoses;
        else delete etat.declinaisons.sonsCommuns;
      }
      if (etat.declinaisons && !apercu) await preparerHabillagesFormats(etat, { ...placement, dureeSec, mots, coupesSec, ...(memoire ? { memoireCartes: memoire } : {}), ...(cartes ? { cartes } : {}), ...cartesAutoRetirees, ...(cartesAuto.length ? { cartesAuto } : {}), ...(occupes.length ? { occupes } : {}), ...(emphase.length ? { emphase } : {}), versionSimple: !!c.plafondClaudeAtteint, ...sousTitresMaisonDe(c), ...(lut ? { lookLutCle: lut.cle, lookLutIntensite: intensiteLutCommande(c.styles.lut) / 100 } : {}), prefixeCartes: cle("cartes"), ...(h.cartes.some((x) => estCarteDeFin(x.cle)) ? { fin: true } : {}) }, outils, (r) => (anime?.bloc ? sonsDesPlaquettes(blocDuFormat(anime.bloc, r, etat.animation?.formats?.[r as "4:5"]?.pleinEcran === 1)).places : []));
      etat.habillage = {
        ...(fx?.effets.length ? { effets: fx.effets } : {}),
        ...(h.cartesAuto.length ? { cartesAuto: h.cartesAuto } : {}),
        ...(h.cartesAutoVues.length || cartesAuto.length || retirees.length ? { cartesAutoFiche: { vues: h.cartesAutoVues, ajustements: cartesAuto, ...(retirees.length ? { retirees } : {}) } } : {}),
        motsImportants: { source: h.sourceMotsImportants, ...(emphase.length ? { emphase } : {}) },
        cartes: demandes,
        base: {
          ...(bruitages.length ? { bruitages } : {}),
          plans: e.plans,
          segments: e.segments,
          dureeSec: e.dureeSec,
          mots: e.mots,
          audioCle: e.audioCle,
          pistesDouble: e.pistesDouble,
          pistesDepuisLook: true,
          supplements: { ...(e.lignesSousTitres ? { lignesSousTitres: e.lignesSousTitres } : {}), ...((dessine?.plan ?? etat.planScenes?.plan) ? { planScenes: (dessine?.plan ?? etat.planScenes?.plan)! } : {}), ...(dessine ? { planScenesSousTexte: true as const } : {}), sourcePreCadree: e.sourcePreCadree, source10bits: e.source10bits, positionSousTitresPct: e.positionSousTitresPct, ecransPartages: e.ecransPartages, cartesPleinEcran: fx?.cartesPleinEcran.length ? [...(e.cartesPleinEcran ?? []), ...fx.cartesPleinEcran] : e.cartesPleinEcran, lookBroll: e.lookBroll, ...(e.textesAffiches?.length ? { textesAffiches: e.textesAffiches } : {}), ...controleCouleurs([...(e.cartesPleinEcran ?? []), ...(fx?.cartesPleinEcran ?? []), ...(e.ecransPartages ?? []), ...(e.misesEnPage ?? []), ...occupes, ...sousAnimation], dureeSec, !!multicamera) },
          // Lot G : mises en page (côté, vignette).
          ...(e.misesEnPage?.length ? { supplementsMiseEnPage: { misesEnPage: e.misesEnPage } } : {}),
          ...(multicamera ? { multicamera } : {}),
        },
      };
      return;
    }
    const hab = etat.habillage;
    // Cartes : suivies, une nouvelle demande au plus ; une carte ratée est retirée (« 1 élément non fait »).
    for (const carte of hab.cartes) {
      if (carte.statut !== "soumise") continue;
      const s = await lireCarteGardee(outils.rendu(), carte, outils.garde);
      if (s.statut === "termine") carte.statut = "faite";
      else if (s.statut === "echec") {
        if (s.erreur.reessayable && carte.essais < 1) {
          delete carte.veille;
          const signe = await outils.signer({}, [{ cle: carte.demande.sortie.cle, mime: "video/mp4" }]);
          carte.essais += 1;
          carte.demande = { ...carte.demande, idRendu: `${carte.demande.idRendu.replace(/-e\d+$/, "")}-e${carte.essais}`, sortie: { ...carte.demande.sortie, urlDepot: signe.depots[carte.demande.sortie.cle] ?? carte.demande.sortie.urlDepot } };
          await outils.rendu().soumettre(carte.demande);
        } else {
          carte.statut = "echec";
          const cleCarte = carte.demande.sortie.cle;
          if (estCarteDeFin(cleCarte)) hab.base = sansFin(hab.base);
          const sup = hab.base.supplements ?? {};
          hab.base.supplements = { ...sup, ecransPartages: sup.ecransPartages?.filter((x) => x.carteCle !== cleCarte), cartesPleinEcran: sup.cartesPleinEcran?.filter((x) => x.carteCle !== cleCarte) };
          if (hab.base.supplementsMiseEnPage?.misesEnPage) hab.base.supplementsMiseEnPage = { misesEnPage: hab.base.supplementsMiseEnPage.misesEnPage.filter((x) => x.carteCle !== cleCarte) };
          sauter("Une carte", "Une animation n'a pas pu être rendue : la vidéo est livrée sans elle.");
        }
      }
    }
    // Lot I : effets spéciaux (soumis quand leur carte est prête, suivis, ratés retirés).
    if (hab.effets?.length && (await avancerEffetsChaine(hab, outils, sauter))) return;
    if (hab.cartes.some((x) => x.statut === "soumise")) return;
    // Composition finale (une seule, 9:16) : mêmes reprises que l'avocat (séries d'essais, échec définitif).
    hab.composition = await avancerCompositions(hab.composition ?? {}, commandeALaCadence(commandeAvecVerre(c, hab.base), etat.cadence ?? 25), ["9:16"], hab.base, "complet", `${apercu ? PREFIXE_APERCU : ""}${ctx.travailId}-facecam${hab.remesureCouleurs ? "-remesure" : ""}${etat.relanceHabillage ? "-relance" : ""}${etat.reecoute?.tour === 1 ? "-reecoute" : ""}`, outils);
    const faite = hab.composition["9:16"];
    // X-22c : le master d'un aperçu est en grand et sans mention : il n'est gardé nulle part.
    if (faite?.phase === "faite") hab.sortie = { fichierCle: faite.sortieCle, ...(faite.masterCle && !apercu ? { masterCle: faite.masterCle } : {}), vignetteCle: faite.vignetteCle, alertes: faite.alertes, ...(faite.mesures ? { mesures: faite.mesures } : {}) };
    if (faite?.phase === "faite") noterLogos(hab, outils);
  }

  /** D-12 (étape 6) : les poses lues sur la composition elle-même, jamais devinées. Ne bloque jamais la vidéo. */
  function noterLogos(hab: EtatHabillage, outils: OutilsMontage): void {
    const figes = (c.entrees as { facecamLogos?: { table?: object; aValider?: unknown } } | undefined)?.facecamLogos;
    if (!figes) return;
    try {
      const nom = (id: string) => NOMS_OUTILS.find((o) => o.id === id)?.affiche ?? id;
      const attendent = Array.isArray(figes.aValider) ? figes.aValider : [];
      // `motsOutils` rend la première mention : fenêtre glissante de deux mots (le plus long nom du lexique).
      const dits = hab.base.segments.flatMap((s) => s.mots);
      const cites = new Set(dits.flatMap((_, k) => motsOutils({ mots: dits.slice(k, k + 2) }, () => false).map((m) => m.id)));
      const base = hab.base;
      const { texte } = parametresComposition(commandeALaCadence(commandeAvecVerre(c, base), etat.cadence ?? 25), { ratio: "9:16", plans: base.plans, segments: base.segments, dureeSec: base.dureeSec, mots: base.mots, audioCle: base.audioCle, pistesDouble: base.pistesDouble, ...(base.pistesDepuisLook ? { pistesDepuisLook: true } : {}), ...(base.supplements ?? {}), ...(base.supplementsMiseEnPage ?? {}), ...(base.multicamera ? { multicamera: base.multicamera } : {}) }, outils.recette);
      const poses = (texte.sousTitres as { logosDiscrets?: { poses: { outil: string; debutSec: number }[] } } | undefined)?.logosDiscrets?.poses ?? [];
      const montres = poses.map((p) => ({ nom: nom(p.outil), debutSec: p.debutSec }));
      const aValider = [...cites].filter((id) => attendent.includes(id)).map(nom);
      if (montres.length || aValider.length) hab.logos = { montres, aValider };
    } catch (e) {
      console.warn("[facecam] logos du compte rendu non relevés :", e instanceof Error ? e.message : e);
    }
  }

  /** Lot I : effets spéciaux préparés (piste `/visages`, coupes actives, cadre des plans, raccords, lumière). */
  /** GV2-33 : piste du visage pour les effets ; `illisible` = le travail « visages » a réussi mais la lecture a échoué. */
  async function lirePisteDesEffets(): Promise<{ piste: PisteVisage | null; illisible: boolean }> {
    const v = etat.travaux.visages?.resultat as { pisteVisageCle?: string } | undefined;
    if (!(termine("visages") && v?.pisteVisageCle && deps.lireJsonGz)) return { piste: null, illisible: false };
    const piste = ((await deps.lireJsonGz(v.pisteVisageCle).catch(() => null)) as PisteVisage | null) ?? null;
    return { piste, illisible: !piste };
  }

  async function effetsDeLaChaine(montage: { fichierCle?: string; vignetteCle?: string } | undefined, coupesSec: number[], dureeSec: number, outils: OutilsMontage, lue: { piste: PisteVisage | null; illisible: boolean }) {
    const piste = lue.piste;
    const vignette = deps.lireImageRvb ? await deps.lireImageRvb(montage?.vignetteCle ?? cle("vignette.jpg")).catch(() => null) : null;
    const fx = await preparerEffetsChaine(
      {
        passages: etat.monteur!.effets!,
        piste,
        gardes: etat.coupes!.gardes,
        dureeSourceSec: etat.coupes!.dureeSourceSec,
        plans: etat.plans,
        source: piste?.largeurSource && piste.hauteurSource ? { largeur: piste.largeurSource, hauteur: piste.hauteurSource } : dimensionsSource(etat),
        raccordsSec: coupesSec,
        pisteMonteeCle: montage?.fichierCle ?? cle("montage.mov"),
        prefixe: cle("effets"),
        vignette,
        dureeSec,
        ...(etat.cadence ? { imagesParSec: etat.cadence } : {}),
      },
      outils,
    );
    etat.monteur = { ...etat.monteur!, effets: fx.passages };
    if (fx.rates && lue.illisible) sauter("Un effet spécial", "La piste du visage n'a pas pu être lue : la vidéo est livrée sans l'effet (« Refaire l'effet » sur Votre vidéo).");
    else if (fx.rates) sauter("Un effet spécial", "La main n'a pas été trouvée assez longtemps : la vidéo est livrée sans l'effet (« Refaire l'effet » sur Votre vidéo).");
    return fx;
  }

  async function calerMots(): Promise<void> {
    const coupes = etat.coupes!;
    const montes = motsDuMontage(termine("transcrire") ? await motsDeLaTranscription() : [], coupes.gardes);
    const duree = coupes.dureeSortieSec;
    // Texte validé horodaté par la transcription (orthographe du texte, jamais celle de Whisper : « Certifexemple »).
    const texteMonte = texteMonteDesGardes(coupes, coupes.gardes);
    const voix = texteMonte && montes.length ? horodaterMotsPrononces(texteMonte.split(/\s+/).filter(Boolean), montes) : montes;
    let mots = voix;
    let source: NonNullable<EtatChaine["mots"]>["source"] = texteMonte ? "texte" : "transcription";
    // GV2-33 : essais faits et calage non abouti (dit sur la vidéo, jamais bloquant).
    let essais = 0;
    let calageEchoue = false;
    if (deps.alignement && deps.alignement.mode !== "simulation" && texteMonte && voix.length) {
      const suivi = etat.mots;
      if (!suivi) {
        const sonCle = (etat.travaux.son?.resultat as { fichierCle?: string } | undefined)?.fichierCle ?? cle("son.flac");
        const demande = demandeAlignement({ idBase: `${ctx.travailId}-facecam`, audio: await lire(sonCle), texte: texteMonte, reference: voix });
        try {
          await deps.alignement.soumettre(demande);
          etat.mots = { statut: "soumis", id: demande.idAlignement, essais: 0 };
        } catch {
          etat.mots = { statut: "fait", essais: 0, source, nombre: mots.length, calageEchoue: true };
        }
        return;
      }
      essais = suivi.essais;
      const r = await deps.alignement.suivre(suivi.id!).catch(() => null);
      if (!r || r.statut === "en_file" || r.statut === "en_cours") return;
      if (r.statut === "echec") {
        // GV2-33 : échec réessayable → nouvelle demande (identifiant `-eN`), 3 au plus ; sinon le calage est dit non abouti.
        calageEchoue = true;
        if (r.erreur.reessayable && essais + 1 < ESSAIS_ALIGNEMENT) {
          const sonCle = (etat.travaux.son?.resultat as { fichierCle?: string } | undefined)?.fichierCle ?? cle("son.flac");
          const demande = demandeAlignement({ idBase: `${ctx.travailId}-facecam`, essai: essais + 1, audio: await lire(sonCle), texte: texteMonte, reference: voix });
          try {
            await deps.alignement.soumettre(demande);
            etat.mots = { statut: "soumis", id: demande.idAlignement, essais: essais + 1 };
            return;
          } catch {
            // La nouvelle demande n'est pas partie : le calage reste non abouti.
          }
        }
      }
      if (r.statut === "termine") {
        const cale = appliquerAlignement(voix, r.resultat, duree);
        mots = cale.mots;
        if (cale.rapport.source !== "voix") source = "aligneur";
        // GV2-33 : calage rendu mais refusé par les garde-fous : non abouti aussi (dit, sans nouvelle demande).
        else calageEchoue = true;
      }
      // Échec du calage : on garde l'horodatage de la transcription (jamais bloquant).
    }
    const cleMots = cle("mots-montes.json.gz");
    let depose = false;
    if (deps.ecrireJsonGz && !simule) {
      depose = await deps.ecrireJsonGz(cleMots, { version: 1, source, mots }).then(() => true, () => false);
    }
    etat.mots = { statut: "fait", essais, source, nombre: mots.length, ...(calageEchoue ? { calageEchoue: true } : {}), ...(depose ? { cle: cleMots } : {}) };
  }
}

/** X-37 : les mots dits dans la fenêtre du témoin, sur son temps à elle. */
function motsDeLaFenetre(mots: MotHorodate[], decalageSec: number, dureeSec: number): MotHorodate[] {
  return mots
    .map((m) => ({ ...m, debutSec: +(m.debutSec - decalageSec).toFixed(3), finSec: +(m.finSec - decalageSec).toFixed(3) }))
    .filter((m) => m.finSec > 0 && m.debutSec < dureeSec)
    .map((m) => ({ ...m, debutSec: Math.max(0, m.debutSec), finSec: Math.min(dureeSec, m.finSec) }));
}

function gardesSans(coupes: CoupeFacecam[], retablies: Set<string>, duree: number): Intervalle[] {
  const appliquees = coupes.filter((x) => !retablies.has(x.id)).sort((a, b) => a.debutSec - b.debutSec);
  const gardes: Intervalle[] = [];
  let t = 0;
  for (const x of appliquees) {
    if (x.debutSec > t + 1e-6) gardes.push({ debutSec: t, finSec: x.debutSec });
    t = Math.max(t, x.finSec);
  }
  if (duree > t + 1e-6) gardes.push({ debutSec: t, finSec: duree });
  return gardes;
}

/** V6 : zooms demandés au monteur (passages `zoom`, temps du montage). */
export function zoomsDesPassages(passages: PassageFacecam[]): { debutSec: number; finSec: number }[] {
  return passages.filter((p) => (p as PassageMonteur).operation?.type === "zoom" && p.finSec >= p.debutSec).map((p) => ({ debutSec: p.debutSec, finSec: p.finSec }));
}

/**
 * V6 : carte ramenée dans la vidéo montée. Un générique de fin (posé à la fin de la prise) occupe les dernières
 * secondes ; une carte qui déborde est coupée à la fin ; une carte tout entière après la fin est écartée.
 */
export function carteDansLaVideo(carte: CarteMonteur, dureeSec: number): CarteMonteur | null {
  if (!(dureeSec > 0) || carte.finSec <= dureeSec) return carte;
  const longueur = Math.min(carte.finSec - carte.debutSec, dureeSec);
  if (carte.debutSec >= dureeSec - 1) return { ...carte, debutSec: +Math.max(0, dureeSec - longueur).toFixed(3), finSec: +dureeSec.toFixed(3) };
  return carte.debutSec < dureeSec ? { ...carte, finSec: +dureeSec.toFixed(3) } : null;
}

/* ------------------------------------------------------------------ */
/* Résultat                                                            */
/* ------------------------------------------------------------------ */

/** Ce que la chaîne livre : la piste montée, les données du face caméra (clés R2 + coupes + consignes), les alertes. */
export function livraisonChaine(etat: EtatChaine): {
  montageCle?: string;
  /** Mots de la vidéo montée (json.gz sur R2) : sous-titres et agent monteur. */
  motsMontesCle?: string;
  dureeSec: number;
  facecam: Partial<EntreesFacecam> & { coupes: EntreesFacecam["coupes"] };
  alertes: AlerteQualite[];
  version: "complete" | "partielle";
} {
  const montage = etat.travaux.cadrage?.resultat as { fichierCle?: string; dureeSec?: number; controles?: ControlesMontage } | undefined;
  const passe = etat.travaux.passe?.resultat as { mesures?: MesuresImage } | undefined;
  const visages = etat.travaux.visages?.resultat as { pisteVisageCle?: string; pointsCle?: string } | undefined;
  const transcription = etat.travaux.transcrire?.resultat as { transcriptionCle?: string } | undefined;
  const coupes = etat.coupes;
  const consignesAudibles = coupes ? coupes.consignes.filter((x) => coupes.gardes.some((g) => x.finSec > g.debutSec + 0.02 && x.debutSec < g.finSec - 0.02)).length : 0;
  // Le décalage n'est plus bloquant que si le fichier LIVRÉ a vraiment été mesuré (sa ligne est au bilan).
  const synchroMesuree = typeof (etat.travaux["synchro-livree"]?.resultat as { synchro?: { ms?: unknown } | null } | undefined)?.synchro?.ms === "number";
  const alertes = alertesControles(montage?.controles, passe?.mesures, coupes, consignesAudibles, !!etat.controleRaccords && synchroMesuree);
  if (etat.travaux.transcrire?.statut === "echec") alertes.push({ code: "synchronisation", gravite: "attention", message: "Vidéo sans sous-titres : la transcription n'a pas abouti." });
  // GV2-33 : le calage fin a été tenté et n'a pas abouti : dit, jamais bloquant.
  if (etat.mots?.calageEchoue) alertes.push({ code: "synchronisation", gravite: "attention", message: "Sous-titres posés sur la transcription : le calage fin n'a pas abouti." });
  for (const s of etat.sauts) alertes.push({ code: "export", gravite: "attention", message: `1 élément non fait — ${s.brique} : ${s.message}` });
  for (let i = 0; i < (etat.visageCache?.length ?? 0); i++) alertes.push({ code: "defaut-visuel", gravite: "attention", message: "Un élément cache votre visage." });
  return {
    montageCle: montage?.fichierCle,
    motsMontesCle: etat.mots?.cle,
    dureeSec: Number(montage?.dureeSec) || coupes?.dureeSortieSec || 0,
    facecam: {
      ...(visages?.pisteVisageCle ? { pisteVisageCle: visages.pisteVisageCle } : {}),
      ...(visages?.pointsCle ? { masquesCle: visages.pointsCle } : {}),
      ...((k) => (k ? { transcriptionCle: k } : {}))(estCleApercu(coupes?.transcriptionCle) ? transcription?.transcriptionCle : (coupes?.transcriptionCle || transcription?.transcriptionCle)),
      coupes: { auto: coupes?.liste ?? [], retablies: [], ...(coupes?.doutes?.length ? { doutes: coupes.doutes } : {}) },
      consignes: versConsignesFacecam(coupes?.consignes ?? []),
      // Lot I : passages d'effets à jour (drapeaux « Effet non réussi — Réessayer »), recopiés par identifiant.
      ...(etat.monteur?.effets?.length ? { passages: etat.monteur.effets } : {}),
      // Vérif V1 : cartes automatiques réellement posées dans cette version (liste vide : aucune).
      ...(etat.habillage && !etat.habillage.abandonne ? { cartesAuto: etat.habillage.cartesAuto ?? [] } : {}),
      // GV-MD-05b : l'historique figé sert aux retouches et aux reprises.
      ...(etat.memoireCartes ? { memoireCartes: { dejaServis: [...(etat.memoireCartes.dejaServis ?? [])], ...(etat.memoireCartes.ouverturePrecedente !== undefined ? { ouverturePrecedente: etat.memoireCartes.ouverturePrecedente } : {}) } } : {}),
    },
    alertes,
    version: etat.sauts.length ? "partielle" : "complete",
  };
}

/** Mots entendus dans la vidéo montée (temps du montage), pour les sous-titres et l'agent monteur (lot C / D). */
export function motsMontes(mots: MotHorodate[], etat: EtatChaine): MotHorodate[] {
  return etat.coupes ? motsDuMontage(mots, etat.coupes.gardes) : mots;
}

export { controlerRealisation };
