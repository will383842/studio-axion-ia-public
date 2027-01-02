/**
 * C4-U4.9a-a : fiche catalogue du téléphone qui joue un extrait (lot 6, N-17) et catalogue ouvert par option. Pur, rien ne l'importe.
 * `CATALOGUE_V4` n'est jamais modifié : l'option rend un NOUVEAU tableau. Valeurs de géométrie PROVISOIRES, réglées sur la planche de
 * 3 images montrée à Williams avant tout allumage (CONCEPTION-N-17-TOUR-2.md l. 92).
 */
import { CAPTURES_MAX } from "@/domaine/captures-facecam";
import type { FicheCatalogueV4 } from "./catalogue-v4";
import { CATALOGUE_V4, DESCENTE_V4, ficheV4, Y_SOUS_TITRES_MAX_V4 } from "./catalogue-v4";

/** Type réservé du téléphone (égal à `ID_TELEPHONE_VIDEO` de `lot6/rendus-lot6.tsx`, vérifié par le test). */
export const ID_TELEPHONE_VIDEO_V4 = "telephone-video";

export interface FicheExtensionV4 extends Omit<FicheCatalogueV4, "lot"> { lot: 6 | 7 }

export const FICHE_TELEPHONE_VIDEO_V4: Readonly<FicheExtensionV4> = Object.freeze({
  id: ID_TELEPHONE_VIDEO_V4,
  lot: 6 as const,
  composant: "TelephoneVideo",
  fichier: "studio-rendu/compositions/interface-claire/motion-v4/lot6/TelephoneVideo.tsx",
  nom: "Téléphone qui joue un extrait",
  famille: "fenetre" as const,
  slot: "fenetre" as const,
  // recopié de FenetreTelephone, à régler sur planche
  gabarit: "M4" as const,
  descente: 0,
  couvreVisage: true,
  coupDePoing: false,
  sousTitres: Y_SOUS_TITRES_MAX_V4,
  dureeSec: [2.0, 4.0] as const,
  evts: [0, 4, 6, 14, 19, 15, 21, 29, 36, 44, 52, 60, 68, -4],
  imagesVisagePartiel: 2,
  maxParVideo: 3,
  textes: [0, 0] as const,
  lignes: [0, 0] as const,
  instants: [0, 0] as const,
  videos: [1, 1] as const,
  exigeNombreDit: false,
  /** Aucun son : le téléphone joue muet. */
  sons: [] as const,
  contenu: "un téléphone qui joue un extrait d'une vidéo de Will déjà publiée ; « recherches[0] » commence par axion:",
  quand: "quand Will parle d'une chose qu'il a déjà montrée dans une de ses vidéos",
  actif: true as const,
});

/* ---------------- D-09 : lot 7, face caméra (éteint) ---------------- */

export const ID_TITRE_FIXE = "titre-fixe";
export const ID_BARRE_RECHERCHE = "barre-recherche";
/** D-10 : égal au nom du rendu dans `lot7/rendus-lot7`. */
export const ID_CAPTURE = "capture-inclinee";
/** D-10b : égal au nom du rendu dans `lot7/rendus-lot7`. */
export const ID_ETAPES = "etapes-cochees";
/** D-16 : égal à `MODELE_SCENE` (`domaine/scene-inventee`) et au nom du rendu. */
export const ID_SCENE = "scene-inventee";
export interface FicheLot7 extends Omit<FicheCatalogueV4, "lot" | "actif"> { lot: 7; actif: boolean }

const LOT7 = "studio-rendu/compositions/interface-claire/motion-v4/lot7";
/** Ce que les modèles partagent (la capture redéfinit la place). `actif: false` : l'allumage est une ligne par fiche, après validation de la planche animée. */
const COMMUN_LOT7 = {
  lot: 7 as const,
  slot: "tete" as const,
  gabarit: "M1" as const,
  descente: DESCENTE_V4.D1,
  couvreVisage: false,
  coupDePoing: false,
  sousTitres: "base" as const,
  imagesVisagePartiel: 0,
  maxParVideo: 1,
  textes: [1, 1] as const,
  lignes: [0, 0] as const,
  videos: [0, 0] as const,
  exigeNombreDit: false,
  sons: [] as const,
};

export const FICHES_FACE_CAMERA: readonly Readonly<FicheLot7>[] = Object.freeze([
  Object.freeze({
    ...COMMUN_LOT7,
    id: ID_TITRE_FIXE,
    composant: "TitreFixe",
    fichier: `${LOT7}/TitreFixe.tsx`,
    nom: "Titre fixe",
    famille: "etiquette" as const,
    dureeSec: [3, 6] as const,
    evts: [0, 11, -6],
    instants: [0, 0] as const,
    contenu: "une promesse dite, en haut dès le début ; « mots[0] » : 7 mots au plus, jamais un nom ni une fonction",
    quand: "au début, quand la personne filmée annonce ce que la vidéo apporte",
    actif: false,
  }),
  Object.freeze({
    ...COMMUN_LOT7,
    id: ID_BARRE_RECHERCHE,
    composant: "BarreRecherche",
    fichier: `${LOT7}/BarreRecherche.tsx`,
    nom: "Barre de recherche",
    famille: "typo" as const,
    dureeSec: [2, 4] as const,
    evts: [0, 11, 23, 35, -6],
    instants: [0, 6] as const,
    contenu: "une question dite qui se tape ; « mots[0] » : 32 signes au plus, « instants » : l'heure de chaque mot",
    quand: "quand la personne filmée pose une question qu'on taperait dans un moteur de recherche",
    actif: false,
  }),
  Object.freeze({
    ...COMMUN_LOT7,
    id: ID_CAPTURE,
    composant: "CaptureInclinee",
    fichier: `${LOT7}/CaptureInclinee.tsx`,
    nom: "Capture inclinée",
    famille: "carte" as const,
    slot: "carte" as const,
    gabarit: "M2" as const,
    descente: DESCENTE_V4.D2,
    sousTitres: "carte" as const,
    maxParVideo: CAPTURES_MAX,
    textes: [0, 0] as const,
    dureeSec: [2.1, 3.2] as const,
    evts: [0, 11, -6],
    instants: [0, 0] as const,
    contenu: "une capture d'écran masquée par la personne, posée sur la phrase qu'elle a choisie",
    quand: "jamais choisie par le réalisateur : placée par le code sur la phrase enregistrée avec la capture",
    actif: false,
  }),
  Object.freeze({
    ...COMMUN_LOT7,
    id: ID_ETAPES,
    composant: "EtapesCochees",
    fichier: `${LOT7}/EtapesCochees.tsx`,
    nom: "Étapes qui se cochent",
    famille: "carte" as const,
    slot: "carte" as const,
    gabarit: "M2" as const,
    descente: DESCENTE_V4.D2,
    sousTitres: "carte" as const,
    textes: [0, 1] as const,
    lignes: [2, 4] as const,
    dureeSec: [3, 8] as const,
    evts: [0, 11, 23, 35, -6],
    instants: [0, 0] as const,
    contenu: "2 à 4 étapes dites dans l'ordre ; « lignes » : le texte dit et l'heure de chacune ; « mots[0] » : un titre dit, facultatif",
    quand: "quand la personne filmée déroule une méthode en 2 à 4 étapes",
    actif: false,
  }),
  Object.freeze({
    ...COMMUN_LOT7,
    id: ID_SCENE,
    composant: "SceneInventee",
    fichier: `${LOT7}/SceneInventee.tsx`,
    nom: "Scène inventée",
    famille: "carte" as const,
    slot: "carte" as const,
    gabarit: "M2" as const,
    descente: DESCENTE_V4.D2,
    sousTitres: "carte" as const,
    textes: [0, 0] as const,
    dureeSec: [3, 7] as const,
    evts: [0, 11, -6],
    instants: [2, 6] as const,
    contenu: "des mots dits, des icônes et des gestes sur une grille, décrits pour une seule vidéo",
    quand: "jamais choisie par le réalisateur : posée seulement avec le « oui » de la personne filmée",
    actif: false,
  }),
]);

type OptionsOuverture = { telephoneVideo?: unknown; faceCamera?: unknown };
const estActive = (f: Readonly<FicheLot7>): f is Readonly<FicheLot7> & { actif: true } => f.actif;

/** Éteint (tout sauf `true` exact, ou aucune fiche active) : le catalogue lui-même (même référence). Sinon : un nouveau tableau gelé. */
export function catalogueV4Ouvert(options?: OptionsOuverture): readonly Readonly<FicheCatalogueV4 | FicheExtensionV4>[] {
  const ajouts: Readonly<FicheExtensionV4>[] = [
    ...(options?.telephoneVideo === true ? [FICHE_TELEPHONE_VIDEO_V4] : []),
    ...(options?.faceCamera === true ? FICHES_FACE_CAMERA.filter(estActive) : []),
  ];
  return ajouts.length ? Object.freeze([...CATALOGUE_V4, ...ajouts]) : CATALOGUE_V4;
}

export function ficheV4Ouverte(id: string, options?: OptionsOuverture) {
  if (id === ID_TELEPHONE_VIDEO_V4 && options?.telephoneVideo === true) return FICHE_TELEPHONE_VIDEO_V4;
  const faceCamera = options?.faceCamera === true ? FICHES_FACE_CAMERA.filter(estActive).find((f) => f.id === id) : undefined;
  return faceCamera ?? ficheV4(id);
}
