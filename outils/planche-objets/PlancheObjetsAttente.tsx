/**
 * PLANCHE D'ATTENTE (C9-40b-a) : l'appel à l'action (C9-12a), l'anneau de part (N-08a), le compteur à rouleau (N-08c-a) et le bouton « Prendre rendez-vous » (C10-13, N-08c-a) sur une planche outil local,
 * en attendant la planche des petits objets. Pur (aucun hook, aucune horloge, aucun hasard). Imports relatifs seulement.
 * Rien n'est inscrit, rien n'est allumé : aucun générateur n'importe ce fichier.
 * CORRECTIONS-PLANCHES-V4-V2 (défauts 2 et 7) : les cases ne descendent plus sous le côté qui rend les textes lisibles
 * (32 px sur 1080 de large) — la planche s'allonge au lieu de rétrécir — et elle existe aussi en 16:9.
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

/** Dimensions de la planche : la largeur du format, et la hauteur EXACTE de la grille (aucune case rognée). */
export function dimensionsPlancheObjets(format: FormatPlanche): { largeur: number; hauteur: number } {
  const largeur = DIMENSIONS_PLANCHE[format].largeur;
  const cols = colonnesObjets(ENTREES_ATTENTE.length, largeur);
  const lignes = Math.ceil(ENTREES_ATTENTE.length / cols);
  return { largeur, hauteur: Math.ceil(lignes * (largeur / cols)) };
}

export function PlancheObjetsAttente({ fond, format, image = IMAGE_PLANCHE }: { fond: FondAxion; format: FormatPlanche; image?: number }): JSX.Element {
  const { largeur, hauteur } = dimensionsPlancheObjets(format);
  const cols = colonnesObjets(ENTREES_ATTENTE.length, largeur);
  const cote = largeur / cols;
  const pal = couleursSur(fond);
  return (
    <div data-planche={`attente-${format}-${fond}`} style={{ position: "relative", width: largeur, height: hauteur, background: pal.fond, display: "flex", flexWrap: "wrap", alignContent: "flex-start", overflow: "hidden", fontFamily: FAMILLE_CSS_AXION }}>
      {ENTREES_ATTENTE.map((e, i) => (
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
