/**
 * PLANCHE « TENDANCES 2027 » (X1-17a) : une case par pièce X1 fusionnée (X1-01, 02, 03, 04, 05, 06, 11, 12, 13, 15, 16).
 * Outil local : composant pur (aucun hook, aucune horloge, aucun hasard hors `graine`). Rien n'importe ce fichier depuis
 * `src/` ni `studio-rendu/`. Aucun réglage lu : les pièces sont appelées directement. Texte en Manrope.
 * X1-08 (croquis), X1-09 (trait au feutre), X1-10 (papier découpé) : X1-17b-b, depuis les fichiers PURS de `src/` seulement
 * (jamais roughjs, perfect-freehand ni `studio-rendu/**`). X1-14 (pastille IA) : exclue.
 */
import { createElement, type CSSProperties, type JSX, type ReactNode } from "react";
import { CHARTE_AXION, FAMILLE_CSS_AXION, type FondAxion } from "../../src/briques/jetons-motion";
import { GRAISSE_MAX, GRAISSE_MIN, graisseAuTemps, tailleMotQuiTient } from "../../src/briques/sous-titres/poids-variable";
import { couleursMinimalDynamique, decouperMinimalDynamique, tailleTexteMinimale } from "../../src/briques/sous-titres/minimal-dynamique";
import { cheminBoiteArrondie, type LigneBoite } from "../../src/briques/sous-titres/boite-arrondie";
import { largeurMot } from "../../src/briques/sous-titres/mesure";
import type { SegmentRendu } from "../../src/briques/sous-titres/types-rendu";
import { DELAI_INCLINAISON, FenetreInclineeVue } from "../../src/briques/motion/petits-objets/fenetre-inclinee";
import { CarteVerre } from "../../src/briques/motion/habillage-commun/verre";
import { ECHELLE_PLEIN_CADRE, echelleMotDansCadre, zoomMotDansCadre } from "../../src/briques/motion/habillage-commun/transition-zoom-mot";
import { choisirRaccordForme } from "../../src/briques/motion/habillage-commun/raccord-forme";
import { barreTemps, graduationsEnPx, reperesEnPx, TAILLE_GRADUATION, type BoitePx } from "../../src/briques/motion/petits-objets/barre-temps";
import { deciderBoucle, type SceneBoucle } from "../../src/briques/fins/boucle";
import { apercuDeLaFin } from "../../src/briques/composition/ouverture-apercu";
import { motCleDeRecherche } from "../../src/briques/composition/mot-cle-recherche";
import { mesurerFlashs } from "../../src/briques/composition/garde-flash";
import { FORMES_CROQUIS, planCroquis, TOILE_CROQUIS, type FormeCroquis } from "../../src/briques/motion/petits-objets/croquis";
import { traitFeutre, type GenreTraitFeutre } from "../../src/briques/motion/petits-objets/trait-feutre";
import { bordDechire, papierDecoupe, rubanAdhesif } from "../../src/briques/motion/petits-objets/papier-decoupe";
import { aleaGraine } from "../../src/briques/motion/petits-objets/graine";
import { pourManrope } from "../../src/briques/visuels/typographie-francaise";

export const PIECES_X1_PLANCHE = ["X1-01", "X1-02", "X1-03", "X1-04", "X1-05", "X1-06", "X1-08", "X1-09", "X1-10", "X1-11", "X1-12", "X1-13", "X1-15", "X1-16"] as const;
export type PieceX1 = (typeof PIECES_X1_PLANCHE)[number];

export const FORMATS_PLANCHE = {
  "9x16": { largeur: 1080, hauteur: 1920, colonnes: 3 },
  "4x5": { largeur: 1080, hauteur: 1350, colonnes: 4 },
  "1x1": { largeur: 1080, hauteur: 1080, colonnes: 4 },
  "16x9": { largeur: 1920, hauteur: 1080, colonnes: 6 },
} as const;
export type FormatPlanche = keyof typeof FORMATS_PLANCHE;

export interface CasePlanche {
  id: string;
  piece: PieceX1;
  titre: string;
  /** Boîte en % de la planche. */
  x: number;
  y: number;
  l: number;
  h: number;
}

const CASES_DEF: ReadonlyArray<Pick<CasePlanche, "id" | "piece" | "titre">> = [
  { id: "x1-01-a", piece: "X1-01", titre: "X1-01 · mot qui grossit (début)" },
  { id: "x1-01-b", piece: "X1-01", titre: "X1-01 · mot qui grossit (milieu)" },
  { id: "x1-01-c", piece: "X1-01", titre: "X1-01 · mot qui grossit (fin)" },
  { id: "x1-02-groupes", piece: "X1-02", titre: "X1-02 · minimal dynamique" },
  { id: "x1-02-boite", piece: "X1-02", titre: "X1-02 · boîte arrondie" },
  { id: "x1-03", piece: "X1-03", titre: "X1-03 · fenêtre inclinée" },
  { id: "x1-04-ivoire", piece: "X1-04", titre: "X1-04 · verre sur ivoire" },
  { id: "x1-04-noir", piece: "X1-04", titre: "X1-04 · verre sur noir" },
  { id: "x1-05-a", piece: "X1-05", titre: "X1-05 · zoom sur le mot (0 %)" },
  { id: "x1-05-b", piece: "X1-05", titre: "X1-05 · zoom sur le mot (50 %)" },
  { id: "x1-05-c", piece: "X1-05", titre: "X1-05 · zoom sur le mot (100 %)" },
  { id: "x1-06-a", piece: "X1-06", titre: "X1-06 · raccord de forme (départ)" },
  { id: "x1-06-b", piece: "X1-06", titre: "X1-06 · raccord de forme (milieu)" },
  { id: "x1-06-c", piece: "X1-06", titre: "X1-06 · raccord de forme (arrivée)" },
  { id: "x1-16", piece: "X1-16", titre: "X1-16 · barre de temps" },
  { id: "x1-11", piece: "X1-11", titre: "X1-11 · règle : fin en boucle" },
  { id: "x1-12", piece: "X1-12", titre: "X1-12 · règle : aperçu de la fin" },
  { id: "x1-13", piece: "X1-13", titre: "X1-13 · règle : mot-clé de recherche" },
  { id: "x1-15", piece: "X1-15", titre: "X1-15 · règle : garde flash" },
  { id: "x1-08", piece: "X1-08", titre: "X1-08 · croquis (formes de base)" },
  { id: "x1-09-entourage", piece: "X1-09", titre: "X1-09 · feutre : entourage" },
  { id: "x1-09-soulignement", piece: "X1-09", titre: "X1-09 · feutre : soulignement" },
  { id: "x1-10", piece: "X1-10", titre: "X1-10 · papier découpé et ruban" },
];

const GOUTTIERE = 1.2;

/** Cases en grille régulière, séparées par une gouttière ; aucun chevauchement possible. */
export function casesDeLaPlanche(format: FormatPlanche = "9x16"): CasePlanche[] {
  const { colonnes } = FORMATS_PLANCHE[format];
  const lignes = Math.ceil(CASES_DEF.length / colonnes);
  const l = (100 - GOUTTIERE * (colonnes + 1)) / colonnes;
  const h = (100 - GOUTTIERE * (lignes + 1)) / lignes;
  return CASES_DEF.map((c, i) => ({
    ...c,
    x: GOUTTIERE + (i % colonnes) * (l + GOUTTIERE),
    y: GOUTTIERE + Math.floor(i / colonnes) * (h + GOUTTIERE),
    l,
    h,
  }));
}

const FPS = 25;
/**
 * FINITIONS-PLANCHES-V4 (défaut 4) : image montrée = quand le FONDU DU PANNEAU est terminé (6 images après la fin du
 * tracé, soit l'image 16), fenêtre encore inclinée (DELAI_INCLINAISON) ET remplie. À l'image 13 le panneau n'était
 * qu'à moitié opaque : sur la plaque noire, son contenu paraissait délavé.
 */
const IMAGE_X103 = Math.round((DELAI_INCLINAISON + 0.22) * FPS);
const fonds: Record<FondAxion, { fond: string; encre: string }> = {
  ivoire: { fond: CHARTE_AXION.ivoire, encre: CHARTE_AXION.noir },
  noir: { fond: CHARTE_AXION.noir, encre: CHARTE_AXION.ivoire },
};
const texte = (px: number, extra: CSSProperties = {}): CSSProperties => ({ fontFamily: FAMILLE_CSS_AXION, fontSize: px, color: CHARTE_AXION.noir, ...extra });

/** X1-01 : mot de démonstration et taille d'écriture voulue, en px de la planche. */
const MOT_X101 = "relancer";
const TAILLE_MOT_X101 = 64;
/**
 * Défaut 1 des planches de contrôle du 03/12 : la taille du mot X1-01 est bornée à la largeur de sa case. En 4:5 et
 * en 1:1 (quatre colonnes), « relancer » écrit à 64 px (≈ 300 px de large) sortait de sa case (≈ 238 px de contenu) :
 * le mot était coupé à droite, hors cadre. La règle vit dans l'EFFET lui-même (`tailleMotQuiTient`, poids-variable) ;
 * la planche ne fait que lui donner la largeur dont elle dispose.
 */
export const tailleMotX101 = (c: CasePlanche, format: FormatPlanche = "9x16"): number => tailleMotQuiTient(MOT_X101, contenuCase(c, format).largeur, TAILLE_MOT_X101);

/** X1-05 : mot de démonstration, taille et largeur estimée (0,62 em par lettre en Manrope gras) ; marge de chaque côté du cadre de la case. */
const MOT_X105 = "devis";
const TAILLE_MOT_X105 = 40;
const MARGE_X105 = 8;
const REMPLISSAGE_CASE = 16;
/** Largeurs en px du mot (échelle 1) et du cadre (la case moins son remplissage) : le mot grossi doit tenir dans `largeurCadre - 2 * marge`. */
export function geometrieMotX105(format: FormatPlanche = "9x16"): { largeurMot: number; largeurCadre: number; marge: number } {
  const c = casesDeLaPlanche(format)[0];
  return { largeurMot: MOT_X105.length * TAILLE_MOT_X105 * 0.62, largeurCadre: (FORMATS_PLANCHE[format].largeur * c.l) / 100 - REMPLISSAGE_CASE, marge: MARGE_X105 };
}

/** Plafond VALIDÉ du zoom montré par la planche (défaut 3 des planches de contrôle du 03/12 : « jusqu'à 125 % validé »). */
export const PLAFOND_ZOOM_X105 = 1.25;
/**
 * Défaut 3 des planches de contrôle du 03/12 : les cases 50 % et 100 % montraient la MÊME image.
 * L'effet va jusqu'au plein cadre (×`ECHELLE_PLEIN_CADRE`) et sa courbe (progression « signature » sur les 65 % de la
 * durée où le mot grossit) dépasse le plafond de la case dès ≈ 9 % du temps : borner l'échelle de l'effet par un
 * `min` écrasait donc les trois instants sur la même valeur. La planche montre la PROGRESSION jusqu'au plafond validé
 * (125 %) : 1 à 0 %, le plafond à 100 %, droite entre les deux — jamais plus que ce que l'effet fait, et jamais plus
 * que ce que la case peut contenir (le mot reste entier).
 */
export function echelleMotX105(format: FormatPlanche, t: number): number {
  const g = geometrieMotX105(format);
  const brut = zoomMotDansCadre({ visageAvant: false, visageApres: false }, t, g);
  const plafond = Math.min(PLAFOND_ZOOM_X105, echelleMotDansCadre(g.largeurMot, g.largeurCadre, g.marge));
  const part = Math.min(1, Math.max(0, t));
  return Math.min(1 + (plafond - 1) * part, plafond, brut?.echelleMot ?? 1);
}

/** X1-02 : taille du mot de démonstration et marge intérieure de la boîte, en unités de la vue SVG. */
export const TAILLE_MOT_X102 = 64;
export const MARGE_BOITE_X102 = 16;
/**
 * CORRECTIONS-PLANCHES-V4-V2 (défaut 5) : largeur RÉELLE d'un mot en Manrope gras (métriques de la police), et non
 * une estimation de 0,62 em par lettre. L'estimation donnait des lignes plus larges que leur texte : les trois lignes
 * de la boîte arrondie n'avaient donc pas la largeur de leur texte, et la boîte ne les épousait pas.
 */
export const largeurMotX102 = (mot: string): number => Math.ceil(largeurMot(mot, "Manrope Bold", TAILLE_MOT_X102));

/* ------------------------------------------------------------------ */
/* X1-16 : les graduations chiffrées de la barre de temps              */
/* ------------------------------------------------------------------ */

/** Taille des libellés de graduation, en px de la planche (plancher de lisibilité de la fiche : 16 px). */
export const TAILLE_GRADUATION_X116 = 16;
/** Écart minimal entre deux libellés voisins et entre un libellé et son trait, en px. */
const ECART_GRADUATION_X116 = 4;

/** Largeur estimée d'un libellé de graduation (« 75 % »), en px (0,62 em par caractère en Manrope gras). */
export const largeurGraduationX116 = (part: number, taillePx: number): number => `${part} %`.length * taillePx * 0.62;

/**
 * CORRECTIONS-PLANCHES-V4-V2 (défaut 4) : bord GAUCHE de chaque libellé de graduation, en % de la largeur de la case.
 * On part du centrage sur le repère, on pousse vers la droite tout libellé qui empiète sur le précédent, puis on
 * ramène l'ensemble dans la case. Dans la case étroite du 16:9 (283 px), « 75 % » et « 100 % » centrés se
 * recouvraient : ici l'écart minimal de 4 px est garanti par construction. Fonction PURE.
 */
export function positionsGraduationsX116(parts: readonly number[], positions: readonly number[], largeurCasePx: number, taillePx: number): number[] {
  const largeurs = parts.map((p) => largeurGraduationX116(p, taillePx));
  const gauches = positions.map((x, i) => (x / 100) * largeurCasePx - largeurs[i]! / 2);
  for (let i = 1; i < gauches.length; i++) gauches[i] = Math.max(gauches[i]!, gauches[i - 1]! + largeurs[i - 1]! + ECART_GRADUATION_X116);
  const dernier = gauches.length - 1;
  const trop = dernier < 0 ? 0 : gauches[dernier]! + largeurs[dernier]! - largeurCasePx;
  const recul = trop > 0 ? trop : 0;
  return gauches.map((g) => Math.max(0, ((g - recul) / largeurCasePx) * 100));
}

/** Hauteur de la bande du titre, en px, en haut de chaque case (voir `PlancheTendances2027`). */
export const HAUTEUR_TITRE_CASE = 28;
/** Contenu utile d'une case, en px : la boîte où la pièce est posée (la case moins le titre et le remplissage). */
export function contenuCase(c: CasePlanche, format: FormatPlanche = "9x16"): { largeur: number; hauteur: number } {
  return {
    largeur: (FORMATS_PLANCHE[format].largeur * c.l) / 100 - REMPLISSAGE_CASE,
    hauteur: (FORMATS_PLANCHE[format].hauteur * c.h) / 100 - HAUTEUR_TITRE_CASE - REMPLISSAGE_CASE,
  };
}

/** Boîte écrite dans le balisage (`data-boite`), en px du contenu d'une case (défaut 2 : X1-16). */
export const boiteX116 = (b: BoitePx): string => `${b.x} ${b.y} ${b.largeur} ${b.hauteur}`;

/**
 * X1-02 : lignes de la boîte arrondie de démonstration, dans le repère de la vue (marge comprise).
 * Défaut 6 : la largeur de chaque ligne suit SON mot, et toutes les lignes sont centrées sur le même axe.
 * Défaut 3 : les trois lignes partagent la même largeur d'alignement — celle du mot le plus long (`largeurAlignement`,
 * la largeur de la vue moins ses marges). La boîte posée derrière elles est donc un rectangle aux coins arrondis,
 * pas un escalier : chaque mot est centré dans cette largeur commune.
 */
export function lignesBoiteX102(mots: readonly string[]): { lignes: LigneBoite[]; largeurAlignement: number; largeurVue: number; hauteurVue: number } {
  const hauteurLigne = Math.round(TAILLE_MOT_X102 * 1.4);
  const pas = Math.round(hauteurLigne * 1.3);
  const largeurs = mots.map(largeurMotX102);
  const largeurMax = Math.max(...largeurs);
  const lignes = largeurs.map((largeur, i) => ({ x: MARGE_BOITE_X102 + (largeurMax - largeur) / 2, y: MARGE_BOITE_X102 + i * pas, largeur, hauteur: hauteurLigne }));
  return { lignes, largeurAlignement: largeurMax, largeurVue: largeurMax + 2 * MARGE_BOITE_X102, hauteurVue: 2 * MARGE_BOITE_X102 + (mots.length - 1) * pas + hauteurLigne };
}

/** X1-02 : lignes de la BOÎTE (défaut 3) — toutes de la même largeur d'alignement, à la marge de la vue. */
export function lignesBoiteAligneeX102(mots: readonly string[]): LigneBoite[] {
  const { lignes, largeurAlignement } = lignesBoiteX102(mots);
  return lignes.map((l) => ({ x: MARGE_BOITE_X102, y: l.y, largeur: largeurAlignement, hauteur: l.hauteur }));
}

const PLAN_FLASH = {
  dureeMs: 6000,
  scenes: [0, 400, 800, 1200, 1600].map((d) => ({ debutMs: d + 1000, finMs: d + 1400, transition: { entree: "flash-ivoire", sortie: "coupe", dureeMs: 100 } })),
} as unknown as Parameters<typeof mesurerFlashs>[0];
const PLAN_APERCU = {
  facecam: false,
  scenes: [
    { id: "s1", piece: "titre", debutMs: 0, finMs: 3000, position: "centre" },
    { id: "s2", piece: "tableau-de-bord", debutMs: 5000, finMs: 9000, position: "centre" },
  ],
} as unknown as Parameters<typeof apercuDeLaFin>[0];
const SCENES_BOUCLE: SceneBoucle[] = [
  { type: "motion", debutMs: 0, finMs: 4000, fond: "ivoire", etatEntree: "titre" },
  { type: "tableau", debutMs: 4000, finMs: 9000, fond: "ivoire", etatEntree: "tableau" },
];
const MOTS_DEMO = [
  { texte: "Voici", debutMs: 0, finMs: 300 },
  { texte: "comment", debutMs: 300, finMs: 700 },
  { texte: "relancer", debutMs: 700, finMs: 1200 },
  { texte: "devis", debutMs: 1200, finMs: 1700 },
];

/** Phrase de démonstration figée : mots minutés 0,4 s chacun, « relancer » seul en valeur. */
const SEGMENT_MINIMAL: SegmentRendu = {
  id: "demo-minimal",
  debutSec: 0,
  finSec: 2.8,
  mots: ["Vous", "pouvez", "relancer", "ce", "devis", "dès", "demain"].map((mot, i) => ({ mot, debutSec: i * 0.4, finSec: (i + 1) * 0.4, ...(mot === "relancer" ? { enValeur: true } : {}) })),
};

/**
 * Lignes des cases « règle » (X1-11, X1-12, X1-13, X1-15). FICHE-PLANCHE-2027 : les lignes passent par la règle de
 * typographie française de la marque (`pourManrope`) — espace insécable (U+00A0) après « et avant », comme pour les
 * textes Manrope. Sans elle, dans les cases étroites du 16:9, du 4:5 et du 1:1, un guillemet « ou » pouvait se
 * retrouver isolé sur une ligne, ou séparé de son mot (la ligne se coupait entre le guillemet et le mot).
 */
function Lignes({ lignes }: { lignes: string[] }): JSX.Element {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, ...texte(18) }}>
      {lignes.map((s) => {
        const ligne = pourManrope(s);
        return <div key={ligne}>{ligne}</div>;
      })}
    </div>
  );
}

const pts = (points: ReadonlyArray<readonly [number, number]>): string => points.map(([x, y]) => `${Math.round(x * 100) / 100},${Math.round(y * 100) / 100}`).join(" ");
const ZONE_BASSE = { x: 10, y: 72, largeur: 80, hauteur: 20 };

/** Amplitude du tremblé du croquis, en unités de la toile (le tracé à la main est fait au rendu). */
const AMPLITUDE_CROQUIS = 16;
/** Longueur des barbes de la flèche, en unités de la toile (même valeur que `POINTE_FLECHE` de `croquis.ts`). */
export const POINTE_FLECHE_PLANCHE = 46;
/**
 * Défaut 4 des planches de contrôle du 03/12 : épaisseur du trait du croquis, en unités de la toile. L'épaisseur de
 * l'effet (5 unités, `EPAISSEUR_CROQUIS`) est juste au plein cadre (1080 px), mais la case d'une planche ne fait que
 * ≈ 190 px de côté : le même trait y tombait à ≈ 1 px, illisible (« trait trop fin »). Ici le trait se lit à la taille
 * de la case, sans toucher à l'effet (qui reste ÉTEINT).
 */
export const EPAISSEUR_TRAIT_CROQUIS_PLANCHE = 12;

/**
 * Quadrant de chaque forme dans la toile du croquis (deux colonnes, deux rangées), en % de la toile : les quatre
 * formes se touchent et touchent les bords. Le rectangle et l'ellipse en haut ; la flèche et la ligne sont les deux
 * liaisons qui relient ces deux formes (`LIAISONS_CROQUIS`), leur quadrant n'est donc pas lu.
 */
const QUADRANT_CROQUIS: Record<FormeCroquis, { x: number; y: number; largeur: number; hauteur: number }> = {
  rectangle: { x: 0, y: 0, largeur: 50, hauteur: 50 },
  ellipse: { x: 50, y: 0, largeur: 50, hauteur: 50 },
  fleche: { x: 0, y: 50, largeur: 50, hauteur: 50 },
  ligne: { x: 50, y: 50, largeur: 50, hauteur: 50 },
};

/** Segments de la courbe d'une flèche de liaison : assez pour qu'elle se lise comme un trait à la main. */
const SEGMENTS_LIAISON = 8;
/**
 * FICHE-PLANCHE-2027 (X1-08) : les deux flèches de liaison. Chaque flèche part d'un point du bord BAS du rectangle —
 * jamais d'un coin — et arrive sur le bord de l'ellipse, par l'espace LIBRE sous les deux formes : elle ne traverse
 * ni ne longe aucune des deux. Les deux formes se touchent au milieu (500, 250) : le couloir entre elles se referme à
 * cet endroit, et le seul espace libre assez large est SOUS elles — une flèche en ligne droite d'un bord à l'autre
 * traverserait donc forcément une forme.
 * `partBordBas` : où le départ se pose sur le bord bas, en fraction de la largeur du rectangle depuis son coin gauche.
 * `controle` : point de contrôle de la courbe, en unités de la toile ; il la fait passer sous le rectangle et sous
 * l'ellipse (dont le bord bas est à 500). `pointEllipse` : point d'arrivée sur l'ellipse (même indice que
 * `surEllipse`, donc exactement le même tremblé que son contour).
 * Défaut vu le 03/12 : la hampe partait du COIN bas gauche du rectangle et le traversait de bout en bout, et la ligne
 * partait du COIN bas droit en longeant le bord bas (elle se confondait avec lui) : les deux traits semblaient sortir
 * du même coin et traverser les deux formes.
 */
export const LIAISONS_CROQUIS = {
  fleche: { partBordBas: 0.4, controle: [430, 760], pointEllipse: 12 },
  ligne: { partBordBas: 0.8, controle: [600, 780], pointEllipse: 10 },
} as const;

/**
 * Forme géométrique de base du croquis : points légèrement déplacés, uniquement par la graine.
 * Défaut 10 : le déplacement d'un point ne dépend QUE de ce point (et de la graine), jamais de son rang dans le
 * trait. Deux traits qui partagent un point — les deux ailes de la flèche sur la pointe de la hampe, le dernier
 * point d'un rectangle sur le premier, celui d'une ellipse sur le sien — reçoivent donc EXACTEMENT le même
 * déplacement : les formes se referment et les flèches restent reliées à leur hampe. Avant, chaque point était
 * déplacé selon son rang, et les ailes partaient à côté de la pointe (rectangle et ellipse ouverts).
 * Défaut 1 : chaque forme remplit son quadrant (`QUADRANT_CROQUIS`) au lieu de flotter à 10 % des bords, et les
 * quatre formes vivent dans le MÊME repère et reçoivent la MÊME graine. Le bord bas du rectangle et le départ
 * de chaque flèche sont donc sur la même droite, et le bord de l'ellipse et sa pointe sur le même contour : le même
 * déplacement de graine les y laisse exactement posés. Les deux flèches PARTENT du bord bas du rectangle et
 * ARRIVENT sur le bord de l'ellipse, par l'espace libre sous les deux formes (voir `LIAISONS_CROQUIS`) :
 * chaque extrémité est donc sur le bord d'une forme. Le tremblé est enfin ramené dans la toile : aucun trait n'est
 * coupé au bord.
 */
function pointsCroquis(forme: FormeCroquis, graine: number): string[] {
  // Même refus que `planCroquis` : une graine absente ou non entière ne dessine rien.
  if (!Number.isInteger(graine) || graine < 0 || graine > 0xffffffff) return [];
  /**
   * Clé d'un point : sa valeur, arrondie au huitième d'unité, et son axe (0 = x, 1 = y). Un point posé sur le bord
   * de la toile y RESTE (aucun déplacement) : le tremblé ne fait jamais sortir un trait de la toile.
   */
  const bouge = (v: number, axe: number): number => {
    if (v <= 0 || v >= TOILE_CROQUIS) return v;
    const deplace = v + (aleaGraine(graine, Math.round(v * 8) * 2 + axe) - 0.5) * AMPLITUDE_CROQUIS;
    return Math.min(TOILE_CROQUIS, Math.max(0, deplace));
  };
  const jitter = (base: ReadonlyArray<readonly [number, number]>): string => pts(base.map(([x, y]) => [bouge(x, 0), bouge(y, 1)] as [number, number]));

  /**
   * FICHE-PLANCHE-2027 (X1-08) : les deux flèches PARTENT du bord BAS du rectangle — jamais d'un coin — et ARRIVENT
   * sur le bord de l'ellipse, en passant par l'espace LIBRE sous les deux formes (voir `LIAISONS_CROQUIS`).
   * Le départ est calculé avec la MÊME expression que le bord bas du rectangle (même ordonnée que ses coins bas) : le
   * même déplacement de graine le laisse exactement SUR ce bord. Les points d'arrivée sont calculés avec la MÊME
   * expression que les points de l'ellipse : le même déplacement de graine les laisse exactement confondus avec son
   * contour.
   */
  const rectangle = QUADRANT_CROQUIS.rectangle;
  const xGauche = (rectangle.x / 100) * TOILE_CROQUIS;
  const xDroite = ((rectangle.x + rectangle.largeur) / 100) * TOILE_CROQUIS;
  const yBas = ((rectangle.y + rectangle.hauteur) / 100) * TOILE_CROQUIS;
  const ellipse = QUADRANT_CROQUIS.ellipse;
  const cx = ((ellipse.x + ellipse.largeur / 2) / 100) * TOILE_CROQUIS;
  const cy = ((ellipse.y + ellipse.hauteur / 2) / 100) * TOILE_CROQUIS;
  const rx = ((ellipse.largeur / 2) / 100) * TOILE_CROQUIS;
  const ry = ((ellipse.hauteur / 2) / 100) * TOILE_CROQUIS;
  const surEllipse = (k: number): [number, number] => {
    const angle = (k / 32) * 2 * Math.PI;
    return [cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry];
  };

  /**
   * Points de la courbe d'une flèche de liaison : quadratique de Bézier échantillonnée, du départ (sur le bord bas du
   * rectangle) à l'arrivée (sur le bord de l'ellipse). Son point de contrôle la fait passer SOUS les deux formes.
   */
  const courbeLiaison = (controle: readonly [number, number], depart: readonly [number, number], arrivee: readonly [number, number]): [number, number][] =>
    Array.from({ length: SEGMENTS_LIAISON + 1 }, (_, i) => {
      const t = i / SEGMENTS_LIAISON;
      const u = 1 - t;
      return [
        u * u * depart[0] + 2 * t * u * controle[0] + t * t * arrivee[0],
        u * u * depart[1] + 2 * t * u * controle[1] + t * t * arrivee[1],
      ] as [number, number];
    });

  /**
   * Les trois traits d'une flèche : sa hampe (droite ou courbe), puis les deux ailes posées sur sa pointe (aucune
   * barbe décollée). Les ailes s'ouvrent autour de la DERNIÈRE segment de la hampe : sur une hampe courbe, c'est la
   * direction d'arrivée qui compte, pas la corde du départ à la pointe.
   */
  const fleche = (hampe: ReadonlyArray<readonly [number, number]>): string[] => {
    const pointe = hampe[hampe.length - 1]!;
    const avant = hampe[hampe.length - 2]!;
    const angle = Math.atan2(pointe[1] - avant[1], pointe[0] - avant[0]);
    const aile = (ouverture: number): [number, number] => [
      pointe[0] + POINTE_FLECHE_PLANCHE * Math.cos(angle + Math.PI + ouverture),
      pointe[1] + POINTE_FLECHE_PLANCHE * Math.sin(angle + Math.PI + ouverture),
    ];
    return [jitter(hampe), jitter([pointe, aile(0.5)]), jitter([pointe, aile(-0.5)])];
  };

  // Défaut 4 des planches de contrôle du 03/12 : les DEUX traits qui relient les formes portent une POINTE. Avant,
  // le second (« ligne ») était un trait nu : on ne voyait qu'UNE flèche.
  if (forme === "ligne" || forme === "fleche") {
    const liaison = LIAISONS_CROQUIS[forme];
    const depart: [number, number] = [xGauche + liaison.partBordBas * (xDroite - xGauche), yBas];
    return fleche(courbeLiaison(liaison.controle, depart, surEllipse(liaison.pointEllipse)));
  }

  const plan = planCroquis(forme, QUADRANT_CROQUIS[forme], "neutre", "ivoire", graine);
  if (!plan) return [];
  return plan.traits.map((t) => {
    const [a, b, c, d] = t.nombres;
    let base: [number, number][];
    if (t.genre === "rectangle") base = [[a, b], [a + c, b], [a + c, b + d], [a, b + d], [a, b]];
    else base = Array.from({ length: 33 }, (_, k) => [a + (Math.cos((k / 32) * 2 * Math.PI) * c) / 2, b + (Math.sin((k / 32) * 2 * Math.PI) * d) / 2] as [number, number]);
    return jitter(base);
  });
}

function ContenuCase(c: CasePlanche, graine: number, format: FormatPlanche = "9x16"): ReactNode {
  switch (c.id) {
    case "x1-01-a":
    case "x1-01-b":
    case "x1-01-c": {
      const t = c.id.endsWith("a") ? 0 : c.id.endsWith("b") ? 0.5 : 1;
      const g = graisseAuTemps(t, 0, 1);
      const taille = tailleMotX101(c, format);
      return <div data-taille-mot={taille} style={texte(taille, { fontWeight: g, textAlign: "center" })}>{MOT_X101}<div style={texte(16, { fontWeight: 400 })}>graisse {g} ({GRAISSE_MIN}→{GRAISSE_MAX})</div></div>;
    }
    case "x1-02-groupes": {
      const groupes = decouperMinimalDynamique([SEGMENT_MINIMAL]);
      const { fond, texte: encreMarque } = couleursMinimalDynamique();
      const taille = Math.max(tailleTexteMinimale((FORMATS_PLANCHE[format].hauteur * c.h) / 100), 22);
      return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
          {groupes.map((g) => (
            <div key={g.id} data-groupe={g.mots.map((m) => m.mot).join(" ")} style={texte(taille, { fontWeight: 700, display: "flex", gap: "0.3em" })}>
              {g.mots.map((m, i) => (i === g.marque ? <span key={m.debutSec} style={{ background: fond, color: encreMarque, padding: "0 0.2em", borderRadius: 6 }}>{m.mot}</span> : <span key={m.debutSec}>{m.mot}</span>))}
            </div>
          ))}
        </div>
      );
    }
    case "x1-02-boite": {
      // Défaut 6 : la boîte épouse CHAQUE ligne (sa largeur suit le mot écrit) et les lignes sont centrées les unes
      // sous les autres. Avant, trois largeurs arbitraires (300, 500, 200) ne correspondaient à aucun texte : le mot
      // le plus long était dans la boîte la plus étroite.
      // Défaut 3 : les trois lignes de texte ont la même largeur d'alignement — la boîte est un rectangle aux coins
      // arrondis (plus d'escalier) et chaque mot est centré dans cette largeur commune.
      const mots = decouperMinimalDynamique([SEGMENT_MINIMAL])[0].mots.map((m) => m.mot);
      const { lignes, largeurVue, hauteurVue } = lignesBoiteX102(mots);
      const hauteurLigne = lignes[0].hauteur;
      return (
        <svg viewBox={`0 0 ${largeurVue} ${hauteurVue}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <path d={cheminBoiteArrondie(lignesBoiteAligneeX102(mots), { rayon: 24, marge: MARGE_BOITE_X102 })} fill={CHARTE_AXION.noir} />
          {mots.map((mot, i) => (
            <text key={mot} x={largeurVue / 2} y={lignes[i].y + hauteurLigne / 2 + TAILLE_MOT_X102 * 0.35} textAnchor="middle" fontSize={TAILLE_MOT_X102} fontWeight={700} fontFamily={FAMILLE_CSS_AXION} fill={CHARTE_AXION.ivoire}>{mot}</text>
          ))}
        </svg>
      );
    }
    case "x1-03":
      // Défaut 5 : la fenêtre est ivoire sur ivoire — sur la case ivoire de la planche, on ne voyait que son contour,
      // d'où le « rectangle vide ». Une plaque NOIRE de la charte derrière elle rend la fenêtre et son contenu lisibles
      // (le panneau, les blocs gris, les trois points et le titre), sans toucher à l'effet lui-même.
      return (
        <div style={{ position: "absolute", inset: 0, background: CHARTE_AXION.noir }}>
          {createElement(FenetreInclineeVue, { image: IMAGE_X103, fps: FPS, dureeImages: 100, fond: "ivoire", graine, parametres: { largeur: 90, hauteur: 66, titre: "Mon espace" } })}
        </div>
      );
    case "x1-04-ivoire":
    case "x1-04-noir": {
      const fond: FondAxion = c.id.endsWith("noir") ? "noir" : "ivoire";
      return (
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(90deg, ${CHARTE_AXION.terracotta} 50%, ${CHARTE_AXION.gris} 50%)`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <CarteVerre fond={fond} style={{ padding: 24, ...texte(24, { color: fonds[fond].encre }) }}>Carte en verre</CarteVerre>
        </div>
      );
    }
    case "x1-05-a":
    case "x1-05-b":
    case "x1-05-c": {
      const t = c.id.endsWith("a") ? 0 : c.id.endsWith("b") ? 0.5 : 1;
      const g = geometrieMotX105(format);
      const brut = zoomMotDansCadre({ visageAvant: false, visageApres: false }, t, g);
      // Défaut 3 : l'échelle montrée est la PROGRESSION jusqu'au plafond validé (`echelleMotX105`), et non l'échelle de
      // l'effet bornée par un `min` — qui écrasait 50 % et 100 % sur la même valeur. La planche n'ouvre pas la scène
      // suivante (qui recouvre le mot en fin de zoom) : le mot reste donc entier dans sa case à tout instant.
      const echelle = echelleMotX105(format, t);
      return (
        // Défaut 8 : le libellé « échelle … » a SA propre bande, sous le mot. Avant, il flottait au bas de la zone du
        // mot : au dernier instant, le mot grossi (×3,1) passait par-dessus et le libellé devenait illisible. Ici le
        // mot est rogné dans sa bande (overflow hidden) et le libellé ne peut plus être recouvert ni coupé.
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", background: CHARTE_AXION.ivoire }}>
          <div style={{ position: "relative", flex: 1, minHeight: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div data-echelle-mot={echelle} data-opacite-mot={brut?.opaciteMot ?? 1} style={texte(TAILLE_MOT_X105, { fontWeight: 800, transform: `scale(${echelle})`, opacity: brut?.opaciteMot ?? 1 })}>{MOT_X105}</div>
          </div>
          <div data-legende-echelle="" style={texte(18, { flex: "none", padding: "2px 8px 6px", whiteSpace: "nowrap" })}>échelle {Math.round(echelle * 100) / 100} / {ECHELLE_PLEIN_CADRE}</div>
        </div>
      );
    }
    case "x1-06-a":
    case "x1-06-b":
    case "x1-06-c": {
      const r = choisirRaccordForme({ de: "carre", vers: "carte", avecVisage: false, boite: { largeur: 100, hauteur: 100 } });
      const chemin = r ? (c.id.endsWith("a") ? r.cheminDe : c.id.endsWith("c") ? r.cheminVers : null) : null;
      return (
        <svg viewBox="0 0 100 100" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {chemin ? <path d={chemin} fill={r?.couleur} /> : <g><path d={r?.cheminDe} fill={r?.couleur} opacity={0.5} /><path d={r?.cheminVers} fill={r?.couleur} opacity={0.5} /></g>}
        </svg>
      );
    }
    case "x1-16": {
      const b = barreTemps({ image: 60, dureeImages: 100, zone: { haut: 8, droite: 10, bas: 15, gauche: 5 }, fond: "ivoire" });
      const contenu = contenuCase(c, format);
      return (
        // Défaut 9 : des repères fixes (0, 25, 50, 75, 100 %) sont posés sur le rail, avec cinq graduations
        // chiffrées lisibles — l'avancement ne se lit plus seulement par le pourcentage écrit en petit.
        // Défaut 2 : les graduations sont posées en px du contenu, au-dessus des traits et séparées les unes des
        // autres : « 75 % » et « 100 % » ne se chevauchent plus dans la case étroite du 16:9, et « 0 % » ne touche
        // plus son trait en 9:16 (géométrie pure dans `barre-temps.ts`, `reperesEnPx` et `graduationsEnPx`).
        <div style={{ position: "absolute", inset: 0 }} data-contenu={`${contenu.largeur} ${contenu.hauteur}`}>
          <div data-rail={`${b.rail.boite.x} ${b.rail.boite.y} ${b.rail.boite.largeur} ${b.rail.boite.hauteur}`} style={{ position: "absolute", left: `${b.rail.boite.x}%`, top: `${b.rail.boite.y}%`, width: `${b.rail.boite.largeur}%`, height: `${Math.max(b.rail.boite.hauteur, 1.5)}%`, background: b.rail.couleur }} />
          <div data-barre={`${b.boite.x} ${b.boite.y} ${b.boite.largeur} ${b.boite.hauteur}`} style={{ position: "absolute", left: `${b.boite.x}%`, top: `${b.boite.y}%`, width: `${b.boite.largeur}%`, height: `${Math.max(b.boite.hauteur, 1.5)}%`, background: b.couleur }} />
          {reperesEnPx(b, contenu).map((t) => (
            <div key={`trait-${t.position}`} data-repere={t.position} data-boite={boiteX116(t)} style={{ position: "absolute", left: t.x, top: t.y, width: t.largeur, height: t.hauteur, background: CHARTE_AXION.noir }} />
          ))}
          {graduationsEnPx(b, contenu).map((g) => (
            <span key={`mot-${g.part}`} data-graduation={g.part} data-boite={boiteX116(g)} style={{ position: "absolute", left: g.x, top: g.y, width: g.largeur, height: g.hauteur, lineHeight: `${g.hauteur}px`, textAlign: "center", ...texte(TAILLE_GRADUATION, { fontWeight: 700, whiteSpace: "nowrap" }) }}>
              {g.texte}
            </span>
          ))}
          <div style={{ position: "absolute", left: 8, top: 6, ...texte(16) }}>progression {Math.round(b.progression * 100)} %</div>
        </div>
      );
    }
    case "x1-11": {
      const d = deciderBoucle(SCENES_BOUCLE);
      return <Lignes lignes={["Entrée : 2 scènes sans visage, même fond.", d.boucle ? `Décision : boucle, état final « ${d.raccord.etatFinal} »` : `Décision : pas de boucle (${d.raison})`]} />;
    }
    case "x1-12": {
      const a = apercuDeLaFin(PLAN_APERCU, "tutoriel-outil");
      return <Lignes lignes={["Entrée : tutoriel, résultat à 5 s.", a.type === "apercu" ? `Décision : aperçu de ${a.sceneId}, ${a.debutMs}–${a.finMs} ms` : "Décision : aucun aperçu"]} />;
    }
    case "x1-13": {
      const m = motCleDeRecherche(MOTS_DEMO, "relancer un devis");
      return <Lignes lignes={["Entrée : « Voici comment relancer devis », sujet « relancer un devis ».", m.type === "mot" ? `Décision : mot-clé « ${m.texte} » à ${m.debutMs} ms` : "Décision : aucun mot-clé"]} />;
    }
    case "x1-08": {
      // Défaut 4 des planches de contrôle du 03/12 : DEUX flèches nettes (chacune avec sa pointe) relient le
      // rectangle et l'ellipse, et le trait est plus épais que les 5 unités de l'effet, qui tombaient à ≈ 1 px dans
      // une case de planche. FICHE-PLANCHE-2027 : chaque flèche part du bord BAS du rectangle (jamais d'un coin) et
      // arrive sur le bord de l'ellipse, par l'espace libre sous les deux formes : elle ne les traverse ni ne les
      // longe (voir `LIAISONS_CROQUIS`). Les extrémités sont donc posées sur les bords des deux formes, et le tracé
      // garde son tremblement de graine.
      return (
        <div style={{ position: "absolute", inset: 0 }}>
          <svg viewBox={`0 0 ${TOILE_CROQUIS} ${TOILE_CROQUIS}`} style={{ position: "absolute", inset: 0, width: "100%", height: "90%" }}>
            {/* Les quatre formes partagent le même repère (translation nulle) ET la même graine : les points communs —
                le bord bas du rectangle, d'où partent les deux flèches, et les points de l'ellipse
                où elles arrivent — sont donc les mêmes points, et le même déplacement les laisse confondus (voir
                `pointsCroquis`). */}
            {FORMES_CROQUIS.map((forme) => (
              <g key={forme} transform="translate(0 0)">
                {pointsCroquis(forme, graine).map((p, k) => (
                  <polyline key={k} points={p} fill="none" stroke={CHARTE_AXION.noir} strokeWidth={EPAISSEUR_TRAIT_CROQUIS_PLANCHE} strokeLinecap="round" strokeLinejoin="round" />
                ))}
              </g>
            ))}
          </svg>
          <div style={{ position: "absolute", left: 8, bottom: 4, ...texte(14) }}>tracé à la main au rendu</div>
        </div>
      );
    }
    case "x1-09-entourage":
    case "x1-09-soulignement": {
      const genre: GenreTraitFeutre = c.id.endsWith("entourage") ? "entourage" : "soulignement";
      const t = traitFeutre({ genre, graine, zone: ZONE_BASSE });
      const z = ZONE_BASSE;
      return (
        <svg viewBox={`${z.x - 3} ${z.y - 3} ${z.largeur + 6} ${z.hauteur + 6}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {t ? <polyline points={pts(t.points)} fill="none" stroke={CHARTE_AXION.terracotta} strokeWidth={t.epaisseur / 10} strokeLinecap="round" strokeLinejoin="round" /> : null}
          <text x={z.x + z.largeur / 2} y={z.y + z.hauteur / 2 + 3} textAnchor="middle" fontSize={9} fontWeight={700} fontFamily={FAMILLE_CSS_AXION} fill={CHARTE_AXION.noir}>relancer</text>
        </svg>
      );
    }
    case "x1-10": {
      const z = ZONE_BASSE;
      const p = papierDecoupe({ graine, zone: z, points: 24 });
      const ruban = rubanAdhesif(z);
      const bord = bordDechire(graine, 24);
      const haut = bord.map((d, i) => [z.x + (i / (bord.length - 1)) * z.largeur, z.y + (d * z.largeur) / 100] as [number, number]);
      const bas = [...bord].reverse().map((d, i) => [z.x + (1 - i / (bord.length - 1)) * z.largeur, z.y + z.hauteur + (d * z.largeur) / 100] as [number, number]);
      return (
        <svg viewBox={`${z.x - 4} ${z.y - 6} ${z.largeur + 8} ${z.hauteur + 12}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {p ? <polygon points={pts([...haut, ...bas])} fill={p.couleur} stroke={CHARTE_AXION.noir} strokeWidth={0.4} /> : null}
          <rect x={ruban.boite.x} y={ruban.boite.y} width={ruban.boite.largeur} height={ruban.boite.hauteur} fill={CHARTE_AXION.terracotta} opacity={ruban.opacite} />
          <text x={z.x + z.largeur / 2} y={z.y + z.hauteur / 2 + 3} textAnchor="middle" fontSize={9} fontWeight={700} fontFamily={FAMILLE_CSS_AXION} fill={CHARTE_AXION.noir}>devis</text>
        </svg>
      );
    }
    default: {
      const f = mesurerFlashs(PLAN_FLASH);
      return <Lignes lignes={["Entrée : 5 flashs rapprochés.", `Décision : ${f.flashs} flashs, ${f.maxParSeconde} par seconde`, ...f.reserves]} />;
    }
  }
}

export function PlancheTendances2027({ format = "9x16", graine = 1 }: { format?: FormatPlanche; graine?: number }): JSX.Element {
  const { largeur, hauteur } = FORMATS_PLANCHE[format];
  return (
    <div style={{ position: "relative", width: largeur, height: hauteur, background: CHARTE_AXION.gris, overflow: "hidden", fontFamily: FAMILLE_CSS_AXION }}>
      {casesDeLaPlanche(format).map((c) => (
        <div key={c.id} data-case={c.id} style={{ position: "absolute", left: `${c.x}%`, top: `${c.y}%`, width: `${c.l}%`, height: `${c.h}%`, background: CHARTE_AXION.ivoire, overflow: "hidden", boxSizing: "border-box" }}>
          <div style={{ position: "absolute", left: 8, top: 4, ...texte(14, { fontWeight: 700, zIndex: 1 }) }}>{c.titre}</div>
          <div style={{ position: "absolute", left: 0, right: 0, top: HAUTEUR_TITRE_CASE, bottom: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 8 }}>
            <div style={{ position: "relative", width: "100%", height: "100%" }}>{ContenuCase(c, graine, format)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
