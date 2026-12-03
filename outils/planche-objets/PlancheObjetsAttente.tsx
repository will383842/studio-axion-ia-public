/**
 * PLANCHE D'ATTENTE (C9-40b-a) : l'appel à l'action (C9-12a), l'anneau de part (N-08a), le compteur à rouleau (N-08c-a) et le bouton « Prendre rendez-vous » (C10-13, N-08c-a) sur une planche outil local,
 * en attendant la planche des petits objets. Pur (aucun hook, aucune horloge, aucun hasard). Imports relatifs seulement.
 * Rien n'est inscrit, rien n'est allumé : aucun générateur n'importe ce fichier.
 * CORRECTIONS-PLANCHES-V4-V2 (défauts 2 et 7) : les cases ne descendent plus sous le côté qui rend les textes lisibles
 * (32 px sur 1080 de large) — la planche s'allonge au lieu de rétrécir — et elle existe aussi en 16:9.
 * PLANCHE-OBJETS-169-V1 : la planche ne fait plus 1920 × 6720 (16:9) ni 1080 × 15120 (9x16, 4x5), hauteurs qui
 * frôlaient la limite de capture de Chromium (16384 px). Chaque format est découpé en PAGES : le 16:9 fait
 * EXACTEMENT 1920 × 1080 par page, et aucune page ne dépasse 8000 px de haut. `planche.mts` écrit une image par page,
 * à partir de `compositionsPlancheObjets()` : une composition Remotion par page et par fond, définie ici et nulle
 * part ailleurs, pour que le script et la planche ne puissent pas se contredire.
 * PLANCHE-OBJETS-FORMATS-V1 (défaut 2 des planches de contrôle du 03/12) : la hauteur d'une page est celle du FORMAT
 * (1080 × 1920 en 9:16, 1080 × 1350 en 4:5, 1920 × 1080 en 16:9). Avant, les formats hauts prenaient le plus grand
 * nombre de lignes de cases sous le plafond de capture : le 9:16 et le 4:5 rendaient la MÊME image de 1080 × 7560,
 * identique octet pour octet — le 4:5 n'était pas appliqué.
 */
import type { JSX } from "react";
import { couleursSur, FAMILLE_CSS_AXION, type FondAxion } from "../../src/briques/jetons-motion";
import type { DefinitionObjet } from "../../src/briques/motion/petits-objets/contrat";
import { DEF_APPEL_ACTION, EXEMPLES_APPEL_ACTION } from "../../src/briques/motion/petits-objets/appel-action";
import { OBJET_ANNEAU_DONNEES, EXEMPLES_ANNEAU } from "../../src/briques/motion/petits-objets/anneau-donnees";
import { OBJET_COMPTEUR_ROULEAU, EXEMPLES_ROULEAU } from "../../src/briques/motion/petits-objets/compteur-rouleau";
import { DEF_APPEL_RDV, EXEMPLES_APPEL_RDV } from "../../src/briques/motion/petits-objets/appel-rdv";
import {
  DIMENSIONS_PLANCHE,
  DUREE_IMAGES_PLANCHE,
  FPS_PLANCHE,
  IMAGE_PLANCHE,
  type FormatPlanche,
} from "../../studio-rendu/compositions/petits-objets/planche/PlancheTraits";

export const FORMATS_ATTENTE: readonly FormatPlanche[] = ["9x16", "4x5", "16x9"];

/** Plus petit texte dessiné par les objets de cette planche, en unités de la toile de 1000 : le libellé du bouton « Prendre rendez-vous » (44 unités). */
const TAILLE_TEXTE_MIN_OBJETS_PLANCHE = 44;
/** Plancher de lisibilité de la fiche, en px sur une planche de 1080 px de large. */
const TAILLE_LISIBLE_PX = 32;

/**
 * CORRECTIONS-PLANCHES-V4-V2 (défaut 2) : côté MINIMAL d'une case, en px de la planche. Un petit objet est dessiné sur
 * une toile de 1000 unités puis posé à l'échelle de sa case : à 360 px de côté, les textes de 44 à 50 unités tombaient
 * à 16-18 px (« des visiteurs », « sur quatre », « % »). 44 × 728 / 1000 = 32,0 px : c'est le plancher.
 */
export const COTE_MIN_PLANCHE_OBJETS = Math.ceil((TAILLE_LISIBLE_PX * 1000) / TAILLE_TEXTE_MIN_OBJETS_PLANCHE);

/**
 * PLANCHE-OBJETS-169-V1 : hauteur maximale d'une page, en px. La capture de Chromium plafonne à 16384 px : on reste
 * loin en dessous, quitte à découper la planche en plusieurs pages (une image par page, voir `planche.mts`).
 */
export const HAUTEUR_MAX_PAGE_PLANCHE_OBJETS = 8000;

/** Les deux fonds de la planche, dans l'ordre : une image par page ET par fond. */
export const FONDS_ATTENTE: readonly FondAxion[] = ["ivoire", "noir"];

export interface EntreeAttente {
  id: string;
  def: DefinitionObjet<unknown>;
  parametres: unknown;
}

function lister(def: DefinitionObjet<unknown>, exemples: readonly unknown[]): EntreeAttente[] {
  return exemples.map((parametres, i) => ({ id: `${def.id}#${i + 1}`, def, parametres }));
}

/** Quatorze entrées, ordre fixe : 4 appels à l'action, 3 anneaux, 4 rouleaux, 3 boutons RDV. */
export const ENTREES_ATTENTE: readonly EntreeAttente[] = [
  ...lister(DEF_APPEL_ACTION as unknown as DefinitionObjet<unknown>, EXEMPLES_APPEL_ACTION),
  ...lister(OBJET_ANNEAU_DONNEES as unknown as DefinitionObjet<unknown>, EXEMPLES_ANNEAU),
  ...lister(OBJET_COMPTEUR_ROULEAU as unknown as DefinitionObjet<unknown>, EXEMPLES_ROULEAU),
  ...lister(DEF_APPEL_RDV as unknown as DefinitionObjet<unknown>, EXEMPLES_APPEL_RDV),
];

/** Nombre de colonnes : le plus grand nombre de cases qui tient dans la largeur SANS descendre sous le côté minimal. */
export function colonnesObjets(n: number, largeur: number): number {
  return Math.max(1, Math.min(n, Math.floor(largeur / COTE_MIN_PLANCHE_OBJETS)));
}

/** Côté d'une case, en px : la largeur du format partagée par ses colonnes. */
function coteObjets(largeur: number): number {
  return largeur / colonnesObjets(ENTREES_ATTENTE.length, largeur);
}

/**
 * Nombre de lignes ENTIÈRES de cases de côté `cote` qui tiennent dans `hauteur`. Une page porte toujours AU MOINS une
 * ligne (jamais zéro, même si une case est plus haute que la page) et jamais une ligne de plus que la hauteur ne le
 * permet : la dernière ligne n'est jamais rognée.
 */
export function lignesDansHauteur(hauteur: number, cote: number): number {
  return Math.max(1, Math.floor(hauteur / cote));
}

/**
 * PLANCHE-OBJETS-FORMATS-V1 (défaut 2 des planches de contrôle du 03/12) : hauteur d'une page, en px = la hauteur
 * RÉELLE du format (1920 en 9:16, 1350 en 4:5, 1080 en 16:9), bornée par le plafond de capture.
 * Avant, les formats hauts prenaient le plus grand nombre de lignes de cases sous le plafond : 9:16 et 4:5 donnaient
 * alors la MÊME page de 1080 × 7560, et leurs images étaient identiques octet pour octet — le 4:5 n'était pas
 * appliqué. Comme le 16:9 depuis PLANCHE-OBJETS-169-V1, la dernière ligne peut laisser une bande vide.
 */
export function hauteurPageObjets(format: FormatPlanche): number {
  return Math.min(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS, DIMENSIONS_PLANCHE[format].hauteur);
}

/** Dimensions d'une page de la planche : toutes les pages d'un même format ont la même taille (une composition Remotion par page). */
export function dimensionsPlancheObjets(format: FormatPlanche): { largeur: number; hauteur: number } {
  return { largeur: DIMENSIONS_PLANCHE[format].largeur, hauteur: hauteurPageObjets(format) };
}

/** Nombre de lignes de cases qu'une page porte : la hauteur de la page divisée par le côté d'une case. */
export function lignesParPageObjets(format: FormatPlanche): number {
  const { largeur, hauteur } = dimensionsPlancheObjets(format);
  return lignesDansHauteur(hauteur, coteObjets(largeur));
}

/**
 * Nombre de pages pour `n` entrées à `parPage` cases par page. Jamais zéro : une planche sans entrée reste UNE page
 * (vide), et `n` entrées qui remplissent exactement les pages ne débordent pas sur une page vide en trop.
 */
export function nombrePagesObjets(n: number, parPage: number): number {
  return Math.max(1, Math.ceil(n / parPage));
}

export interface PagePlancheObjets {
  /** Numéro de la page, à partir de 1. */
  numero: number;
  /** Nombre total de pages du format. */
  total: number;
  largeur: number;
  hauteur: number;
  colonnes: number;
  /** Côté d'une case, en px (jamais moins que `COTE_MIN_PLANCHE_OBJETS`). */
  cote: number;
  /** Entrées posées sur cette page, dans l'ordre de `ENTREES_ATTENTE`. */
  entrees: readonly EntreeAttente[];
}

/**
 * PLANCHE-OBJETS-169-V1 : découpe la planche en pages — `planche.mts` écrit une image par page. Aucune page ne dépasse
 * `HAUTEUR_MAX_PAGE_PLANCHE_OBJETS`, et le 16:9 fait exactement 1920 × 1080 (2 cases par page, donc 7 pages).
 */
export function pagesPlancheObjets(format: FormatPlanche): readonly PagePlancheObjets[] {
  const { largeur, hauteur } = dimensionsPlancheObjets(format);
  const colonnes = colonnesObjets(ENTREES_ATTENTE.length, largeur);
  const parPage = colonnes * lignesParPageObjets(format);
  const total = nombrePagesObjets(ENTREES_ATTENTE.length, parPage);
  return Array.from({ length: total }, (_v, i) => ({
    numero: i + 1,
    total,
    largeur,
    hauteur,
    colonnes,
    cote: coteObjets(largeur),
    entrees: ENTREES_ATTENTE.slice(i * parPage, (i + 1) * parPage),
  }));
}

export interface CompositionPlancheObjets {
  /** Identifiant Remotion de la composition : une composition par page et par fond. */
  id: string;
  format: FormatPlanche;
  fond: FondAxion;
  /** Numéro de page, transmis tel quel à `PlancheObjetsAttente` (prop `page`). */
  page: number;
  largeur: number;
  hauteur: number;
  /** Nom du fichier écrit dans le dossier de sortie : une image par page. */
  fichier: string;
}

/**
 * PLANCHE-OBJETS-169-V1 : les compositions Remotion de la planche — une par page et par fond, avec la taille de la
 * page et le nom de l'image écrite. `planche.mts` ne construit plus cette liste lui-même : il enregistre et rend
 * exactement ces compositions, une image par page. C'est ici, et pas dans le script, que se décide le découpage.
 */
export function compositionsPlancheObjets(): readonly CompositionPlancheObjets[] {
  return FORMATS_ATTENTE.flatMap((format) =>
    FONDS_ATTENTE.flatMap((fond) =>
      pagesPlancheObjets(format).map((page) => {
        const id = `attente-${format}-${fond}-p${page.numero}`;
        return { id, format, fond, page: page.numero, largeur: page.largeur, hauteur: page.hauteur, fichier: `${id}.png` };
      }),
    ),
  );
}

/** Rend UNE page de la planche (1 par défaut) : c'est l'unité d'image capturée par `planche.mts`. */
export function PlancheObjetsAttente({ fond, format, page = 1, image = IMAGE_PLANCHE }: { fond: FondAxion; format: FormatPlanche; page?: number; image?: number }): JSX.Element {
  const pages = pagesPlancheObjets(format);
  const courante = pages[page - 1];
  if (!courante) throw new Error(`page ${page} absente de la planche ${format} : ${pages.length} page(s)`);
  const { largeur, hauteur, colonnes: cols, cote } = courante;
  const pal = couleursSur(fond);
  return (
    <div
      data-planche={`attente-${format}-${fond}-p${courante.numero}`}
      data-page={courante.numero}
      data-pages={courante.total}
      style={{ position: "relative", width: largeur, height: hauteur, background: pal.fond, display: "flex", flexWrap: "wrap", alignContent: "flex-start", overflow: "hidden", fontFamily: FAMILLE_CSS_AXION }}
    >
      {courante.entrees.map((e, i) => (
        <div
          key={e.id}
          data-objet={e.id}
          data-case={`${(i % cols) * cote},${Math.floor(i / cols) * cote},${cote}`}
          style={{ position: "relative", width: cote, height: cote, boxSizing: "border-box", border: `1px solid ${pal.texteDoux}` }}
        >
          <div style={{ position: "absolute", inset: 0 }}>
            {e.def.Rendu({ image, fps: FPS_PLANCHE, dureeImages: DUREE_IMAGES_PLANCHE, fond, graine: 7, parametres: e.parametres })}
          </div>
          <span style={{ position: "absolute", left: 4, top: 2, fontSize: Math.max(8, cote / 16), color: pal.texte }}>{e.id.replace("objet-", "")}</span>
        </div>
      ))}
    </div>
  );
}
