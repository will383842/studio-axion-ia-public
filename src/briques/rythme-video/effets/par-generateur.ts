/**
 * EFFETS ET NIVEAUX PERMIS PAR GÉNÉRATEUR — fiche 27 du plan des effets V4 (matrice B.3).
 *
 * `EFFETS_PAR_GENERATEUR[generateur][niveau]` : les ids du catalogue du rythme (`effets/catalogue.ts`) permis pour ce
 * générateur à ce niveau. Neuf générateurs : facecam, facecam-animee, demo-facecam, avocat, cas-concret, tableau-anime,
 * image-video, tutoriel-outil, neutre. Quatre niveaux : aucun, sobre, standard, dynamique.
 *
 * Trois lectures : `niveauxPermis` (les niveaux ouverts au générateur), `niveauParDefaut` (le niveau retenu quand rien
 * n'est demandé) et `effetsPermis` (les ids permis pour un couple générateur × niveau). Générateur inconnu ou
 * « neutre » : aucun niveau permis (`[]`) et niveau par défaut « aucun ».
 *
 * SOURCE DE VÉRITÉ DES NIVEAUX : `briques/dosage-motion/crans.ts` (`CRANS_PERMIS`, `DOSAGE_DEFAUT_CODE`), traduite par
 * `niveauDepuisDosage` (`./correspondances`). Le dosage dit « tableau » là où le générateur s'appelle « tableau-anime » :
 * `DOSAGE_DU_GENERATEUR` porte la correspondance. Un niveau que `CRANS_PERMIS` ferme reste fermé : `effetsPermis` rend
 * `[]`, quelle que soit la ligne de la matrice.
 *
 * Règles de la matrice B.3 :
 *  - l'escalier ne redescend jamais : aucun ⊆ sobre ⊆ standard ⊆ dynamique (un niveau plus dense garde tout ce que le
 *    précédent ouvrait) ;
 *  - un effet qui exige un visage filmé (`exigeVisage` ET `exigeVideoFacecam` : zoom-impact, mouvement-continu,
 *    etape-fond-flou) ne sort que chez les générateurs filmés : facecam, demo-facecam, avocat, facecam-animee ;
 *  - facecam-animee n'a AUCUN effet de famille V, P ou L : ses images, ses pleins-cadres et sa lumière sont déjà dans
 *    son propre rendu (il ne reste que le texte, le cadre et les formes) ;
 *  - « neutre » n'ouvre rien à aucun niveau : sans générateur choisi, aucun effet n'est permis ;
 *  - le niveau « aucun » n'ouvre jamais d'effet : c'est le cran qui les retire tous.
 *
 * Le plan `plans/PLAN-EFFETS-V4.md` (matrice B.3) n'est pas dans ce dépôt : la table ci-dessous est reconstruite depuis
 * les règles ci-dessus, les contraintes de la fiche 27 et les tables de la brique (voir RESTE.md à la racine).
 *
 * LES QUATRE IDS DE LA FICHE br-catalogue-v4-v1 (`verre`, `feutre`, `barre-temps`, `zoom-mot`) sont ajoutés EN FIN de
 * chaque liste, dans l'ordre du catalogue, et ouverts en suivant l'effet de même famille et de même portée qui les
 * précède dans la table (la ligne de cet effet, à l'identique) :
 *  - `zoom-mot` (C, portée « coupe », comme `coupe-franche`) : les huit générateurs à dosage, dès « sobre » ;
 *  - `feutre` (T, « calque », comme `surlignage-groupe`) : dès « standard » partout où le cran est ouvert (le seul
 *    cran de « facecam-animee » est « dynamique ») ;
 *  - `verre` (F, « calque », comme `nuage-papiers`) : « standard » et « dynamique » là où le nuage de papiers l'est
 *    (jamais chez « avocat », qui n'a ni nuage ni éventail) ;
 *  - `barre-temps` (F, « enveloppe-video », comme `noir-blanc-tampon`) : « dynamique » seulement, chez les six
 *    générateurs qui ont le tampon.
 * Seule exception à cette copie : « facecam-animee », qui reçoit `barre-temps` au niveau « dynamique » alors que
 * `noir-blanc-tampon` lui reste fermé — la règle ne ferme que les familles V, P et L, et la barre est une FORME (F).
 * Les quatre sont « a-venir », sauf `verre` qui est « pret » : le distributeur ne pose donc rien de plus aujourd'hui.
 *
 * PUR : aucune horloge, aucun réseau, aucun hasard, aucun import de service. Tout est gelé, aucune fonction ne lève
 * jamais (une valeur absurde rend `[]` ou « aucun »).
 */
import { CRANS_PERMIS, DOSAGE_DEFAUT_CODE } from "@/briques/dosage-motion/crans";
import type { IdGenerateurDosage } from "@/briques/dosage-motion/types";
import { NIVEAUX_RYTHME } from "../constantes";
import { niveauDepuisDosage, type NiveauEffectif } from "../correspondances";

/** Les neuf générateurs de la matrice B.3, dans l'ordre du plan. */
export const GENERATEURS_EFFETS = [
  "facecam",
  "facecam-animee",
  "demo-facecam",
  "avocat",
  "cas-concret",
  "tableau-anime",
  "image-video",
  "tutoriel-outil",
  "neutre",
] as const;

export type GenerateurEffets = (typeof GENERATEURS_EFFETS)[number];

/** Les générateurs qui ont un dosage (tous sauf « neutre »). */
export type GenerateurDosageEffets = Exclude<GenerateurEffets, "neutre">;

/** Les quatre niveaux d'une ligne, du plus calme au plus dense. */
export const NIVEAUX_EFFECTIFS: readonly NiveauEffectif[] = Object.freeze(["aucun", ...NIVEAUX_RYTHME]);

/**
 * Correspondance générateur d'effets → générateur du dosage (`IdGenerateurDosage`).
 * « tableau-anime » s'appelle « tableau » côté dosage ; « neutre » n'a pas de ligne.
 */
export const DOSAGE_DU_GENERATEUR: Readonly<Record<GenerateurDosageEffets, IdGenerateurDosage>> = Object.freeze({
  facecam: "facecam",
  "facecam-animee": "facecam-animee",
  "demo-facecam": "demo-facecam",
  avocat: "avocat",
  "cas-concret": "cas-concret",
  "tableau-anime": "tableau",
  "image-video": "image-video",
  "tutoriel-outil": "tutoriel-outil",
});

/** Une ligne de la matrice : les ids permis à chaque niveau. */
type LigneEffets = Readonly<Record<NiveauEffectif, readonly string[]>>;

/** La matrice entière : une ligne par générateur. */
export type MatriceEffets = Readonly<Record<GenerateurEffets, LigneEffets>>;

/**
 * MATRICE B.3 — les ids du catalogue, générateur par générateur, niveau par niveau (ordre du catalogue à chaque fois).
 * Chaque liste est un sous-ensemble de la précédente (escalier) et de la ligne « dynamique » de son générateur.
 */
const MATRICE: Record<GenerateurEffets, Record<NiveauEffectif, readonly string[]>> = {
  // Face caméra filmé : toutes les familles sont ouvertes, l'habillage complet arrive en dynamique.
  facecam: {
    aucun: [],
    sobre: ["coupe-franche", "mot-emphase", "etape-fond-flou", "fin-logo-noir", "zoom-mot"],
    standard: [
      "coupe-franche",
      "pastille-montante",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "zoom-impact",
      "cadre-vertical",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "defile-etiquettes",
      "etape-fond-flou",
      "fin-logo-noir",
      "verre",
      "feutre",
      "zoom-mot",
    ],
    dynamique: [
      "coupe-franche",
      "pastille-montante",
      "pile-pastilles",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "zoom-impact",
      "mouvement-continu",
      "eventail-cartes",
      "telephone-3d",
      "cadre-vertical",
      "revelation-logo",
      "carte-logo-tournante",
      "carrousel-logos",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "liste-construite",
      "liste-cascade",
      "noir-blanc-tampon",
      "defile-etiquettes",
      "etape-fond-flou",
      "fin-logo-noir",
      "verre",
      "feutre",
      "barre-temps",
      "zoom-mot",
    ],
  },
  // Face caméra filmé + démonstration d'outil : les écrans (fenêtre, capture) entrent dès « standard ».
  "demo-facecam": {
    aucun: [],
    sobre: ["coupe-franche", "mot-emphase", "etape-fond-flou", "fin-logo-noir", "zoom-mot"],
    standard: [
      "coupe-franche",
      "pastille-montante",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "zoom-impact",
      "telephone-3d",
      "cadre-vertical",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "defile-etiquettes",
      "etape-fond-flou",
      "fin-logo-noir",
      "verre",
      "feutre",
      "zoom-mot",
    ],
    dynamique: [
      "coupe-franche",
      "pastille-montante",
      "pile-pastilles",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "zoom-impact",
      "mouvement-continu",
      "eventail-cartes",
      "telephone-3d",
      "cadre-vertical",
      "revelation-logo",
      "carte-logo-tournante",
      "carrousel-logos",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "liste-construite",
      "liste-cascade",
      "noir-blanc-tampon",
      "defile-etiquettes",
      "etape-fond-flou",
      "fin-logo-noir",
      "verre",
      "feutre",
      "barre-temps",
      "zoom-mot",
    ],
  },
  // Avocat : face caméra filmé, ton sobre — pas d'habillage de marque, pas de lumière, pas de formes d'objets.
  avocat: {
    aucun: [],
    sobre: ["coupe-franche", "mot-emphase", "etape-fond-flou", "fin-logo-noir", "zoom-mot"],
    standard: [
      "coupe-franche",
      "pastille-montante",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "zoom-impact",
      "cadre-vertical",
      "capture-fond-flou",
      "etape-fond-flou",
      "fin-logo-noir",
      "feutre",
      "zoom-mot",
    ],
    dynamique: [
      "coupe-franche",
      "pastille-montante",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "zoom-impact",
      "mouvement-continu",
      "cadre-vertical",
      "capture-fond-flou",
      "liste-construite",
      "liste-cascade",
      "etape-fond-flou",
      "fin-logo-noir",
      "feutre",
      "zoom-mot",
    ],
  },
  // Cas concret : aucune image de visage — des écrans d'étapes, des cartes et des fenêtres, jamais de caméra.
  "cas-concret": {
    aucun: [],
    sobre: ["coupe-franche", "mot-emphase", "fin-logo-noir", "zoom-mot"],
    standard: [
      "coupe-franche",
      "pastille-montante",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "cadre-vertical",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "defile-etiquettes",
      "fin-logo-noir",
      "verre",
      "feutre",
      "zoom-mot",
    ],
    dynamique: [
      "coupe-franche",
      "pastille-montante",
      "pile-pastilles",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "eventail-cartes",
      "telephone-3d",
      "cadre-vertical",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "liste-construite",
      "liste-cascade",
      "noir-blanc-tampon",
      "defile-etiquettes",
      "fin-logo-noir",
      "verre",
      "feutre",
      "barre-temps",
      "zoom-mot",
    ],
  },
  // Tableau animé : le texte s'écrit et se dessine au trait — pas de visage, pas de fenêtre d'outil.
  "tableau-anime": {
    aucun: [],
    sobre: ["coupe-franche", "mot-emphase", "fin-logo-noir", "zoom-mot"],
    standard: [
      "coupe-franche",
      "pastille-montante",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "cadre-vertical",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "defile-etiquettes",
      "fin-logo-noir",
      "verre",
      "feutre",
      "zoom-mot",
    ],
    dynamique: [
      "coupe-franche",
      "pastille-montante",
      "pile-pastilles",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "eventail-cartes",
      "cadre-vertical",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "liste-construite",
      "liste-cascade",
      "noir-blanc-tampon",
      "defile-etiquettes",
      "fin-logo-noir",
      "verre",
      "feutre",
      "barre-temps",
      "zoom-mot",
    ],
  },
  // Image → vidéo : une infographie animée bloc par bloc, aucun visage — les logos et les fenêtres y entrent.
  "image-video": {
    aucun: [],
    sobre: ["coupe-franche", "mot-emphase", "fin-logo-noir", "zoom-mot"],
    standard: [
      "coupe-franche",
      "pastille-montante",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "cadre-vertical",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "defile-etiquettes",
      "fin-logo-noir",
      "verre",
      "feutre",
      "zoom-mot",
    ],
    dynamique: [
      "coupe-franche",
      "pastille-montante",
      "pile-pastilles",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "telephone-3d",
      "cadre-vertical",
      "revelation-logo",
      "carte-logo-tournante",
      "carrousel-logos",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "liste-construite",
      "liste-cascade",
      "noir-blanc-tampon",
      "defile-etiquettes",
      "fin-logo-noir",
      "verre",
      "feutre",
      "barre-temps",
      "zoom-mot",
    ],
  },
  // Tutoriel d'outil : l'écran de l'outil en plein cadre, aucun visage — fenêtre inclinée, captures, étiquettes.
  "tutoriel-outil": {
    aucun: [],
    sobre: ["coupe-franche", "mot-emphase", "fin-logo-noir", "zoom-mot"],
    standard: [
      "coupe-franche",
      "pastille-montante",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "telephone-3d",
      "cadre-vertical",
      "rangee-logos",
      "capture-fond-flou",
      "defile-etiquettes",
      "fin-logo-noir",
      "feutre",
      "zoom-mot",
    ],
    dynamique: [
      "coupe-franche",
      "pastille-montante",
      "pile-pastilles",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "telephone-3d",
      "cadre-vertical",
      "rangee-logos",
      "capture-fond-flou",
      "nuage-papiers",
      "liste-construite",
      "liste-cascade",
      "noir-blanc-tampon",
      "defile-etiquettes",
      "fin-logo-noir",
      "verre",
      "feutre",
      "barre-temps",
      "zoom-mot",
    ],
  },
  // Face caméra animée : filmée puis animée par son propre rendu — aucun effet V, P ni L. Un seul cran permis
  // (CRANS_PERMIS : « dynamique »), donc les trois autres lignes restent vides.
  "facecam-animee": {
    aucun: [],
    sobre: [],
    standard: [],
    dynamique: [
      "coupe-franche",
      "pastille-montante",
      "pile-pastilles",
      "mot-emphase",
      "surlignage-groupe",
      "plein-ecran-icone",
      "zoom-impact",
      "mouvement-continu",
      "eventail-cartes",
      "cadre-vertical",
      "revelation-logo",
      "carte-logo-tournante",
      "carrousel-logos",
      "rangee-logos",
      "nuage-papiers",
      "liste-construite",
      "liste-cascade",
      "defile-etiquettes",
      "verre",
      "feutre",
      "barre-temps",
      "zoom-mot",
    ],
  },
  // Neutre : aucun générateur choisi, aucun effet permis, à aucun niveau.
  neutre: {
    aucun: [],
    sobre: [],
    standard: [],
    dynamique: [],
  },
};

/** Gèle la matrice et ses objets imbriqués (lignes, listes) sans changer sa forme. */
function gelerMatrice(
  matrice: Record<GenerateurEffets, Record<NiveauEffectif, readonly string[]>>,
): MatriceEffets {
  for (const generateur of GENERATEURS_EFFETS) {
    const ligne = matrice[generateur];
    for (const niveau of NIVEAUX_EFFECTIFS) Object.freeze(ligne[niveau]);
    Object.freeze(ligne);
  }
  return Object.freeze(matrice);
}

/** La matrice B.3, gelée : une ligne par générateur, une liste par niveau (vide quand le niveau n'ouvre rien). */
export const EFFETS_PAR_GENERATEUR: MatriceEffets = gelerMatrice(MATRICE);

/** Un niveau d'effets : « aucun » ou l'un des trois niveaux du chef d'orchestre du rythme. */
const estNiveauEffectif = (valeur: unknown): valeur is NiveauEffectif =>
  valeur === "aucun" || (NIVEAUX_RYTHME as readonly unknown[]).includes(valeur);

/**
 * Le générateur et son dosage, ou `undefined` : id inconnu, « neutre », valeur non-chaîne, ou clé héritée
 * d'`Object.prototype` (« toString », « __proto__ »…). `Object.hasOwn` est indispensable pour ces dernières.
 */
function ligneDe(valeur: unknown): { generateur: GenerateurDosageEffets; dosage: IdGenerateurDosage } | undefined {
  if (typeof valeur !== "string" || !Object.hasOwn(DOSAGE_DU_GENERATEUR, valeur)) return undefined;
  const generateur = valeur as GenerateurDosageEffets;
  return { generateur, dosage: DOSAGE_DU_GENERATEUR[generateur] };
}

/**
 * Les niveaux ouverts à un générateur, dans l'ordre des crans du dosage : la traduction de `CRANS_PERMIS` par
 * `niveauDepuisDosage`. Générateur inconnu ou « neutre » → `[]`.
 */
export function niveauxPermis(generateur: unknown): readonly NiveauEffectif[] {
  const ligne = ligneDe(generateur);
  if (ligne === undefined) return [];
  const niveaux: NiveauEffectif[] = [];
  for (const cran of CRANS_PERMIS[ligne.dosage]) {
    const niveau = niveauDepuisDosage(cran);
    if (!niveaux.includes(niveau)) niveaux.push(niveau);
  }
  return Object.freeze(niveaux);
}

/**
 * Le niveau retenu quand rien n'est demandé : le défaut du code du générateur (`DOSAGE_DEFAUT_CODE`) traduit par
 * `niveauDepuisDosage`. Générateur inconnu ou « neutre » → « aucun ». Toujours un niveau permis.
 */
export function niveauParDefaut(generateur: unknown): NiveauEffectif {
  const ligne = ligneDe(generateur);
  if (ligne === undefined) return "aucun";
  return niveauDepuisDosage(DOSAGE_DEFAUT_CODE[ligne.dosage]);
}

/**
 * Les ids permis pour un couple générateur × niveau. Générateur inconnu ou « neutre » → `[]` ; niveau inconnu, absent
 * ou fermé par `CRANS_PERMIS` → `[]` ; niveau ouvert → la ligne de la matrice (gelée, jamais recopiée).
 */
export function effetsPermis(generateur: unknown, niveau: unknown): readonly string[] {
  const ligne = ligneDe(generateur);
  if (ligne === undefined || !estNiveauEffectif(niveau)) return [];
  if (!niveauxPermis(ligne.generateur).includes(niveau)) return [];
  return EFFETS_PAR_GENERATEUR[ligne.generateur][niveau];
}
