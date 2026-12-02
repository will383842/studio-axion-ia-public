/**
 * X1-16 — BARRE DE TEMPS FINE. PUR : largeur = temps écoulé / durée, jamais d'exception, toujours dans [0, 1].
 * Imports relatifs seulement (lu par le rendu). Aucune courbe, aucune horloge, aucun hasard : même entrée = même image.
 * Ajout pur : rien ne l'importe en production, non inscrit.
 * Défaut 2 (PLANCHES-V4) : la géométrie des repères et des graduations chiffrées, EN PX du cadre, vit ici elle aussi
 * (`reperesEnPx`, `graduationsEnPx`) — c'est elle qui empêche « 75 % » et « 100 % » de se chevaucher dans un cadre
 * étroit (16:9) et « 0 % » de toucher son trait (9:16). Elle ne dépend que de la taille du cadre, jamais du temps.
 */
import { accentSur, avecOpacite, type FondAxion } from "../../jetons-motion";

/** Épaisseur de la barre, en % de la hauteur du cadre (plafond de la fiche : 0,6 %). */
export const EPAISSEUR_MAX_POURCENT = 0.6;

/** Marges protégées du réseau visé, en % du cadre (forme de `ZoneProtegee`, copiée). */
export interface MargesBoutons {
  haut: number;
  droite: number;
  bas: number;
  gauche: number;
}

export interface BarreTemps {
  /** Temps écoulé / durée, 0..1. */
  progression: number;
  /** Boîte de la barre en % du cadre, dans la zone sûre : posée sur le bord bas de la zone, hors des boutons. */
  boite: { x: number; y: number; largeur: number; hauteur: number };
  /** Terracotta de la charte. */
  couleur: string;
  /** Rail : même y et même hauteur que la barre, pleine largeur de la zone, terracotta atténué ; indépendant du temps. La barre est toujours incluse dans le rail. */
  rail: { boite: { x: number; y: number; largeur: number; hauteur: number }; couleur: string };
  /** Repères de lecture du rail (défaut 9), indépendants du temps : `x` en % du cadre, `position` = part du rail (0..1). */
  reperes: readonly { position: number; x: number }[];
}

/** Opacité du rail (teinte de la charte atténuée). */
export const OPACITE_RAIL = 0.28;

/**
 * CORRECTIONS-PLANCHES-V4 (défaut 9) : repères fixes du rail, de 0 à 100 % — sans eux, l'avancement ne se lit que
 * par le pourcentage écrit. Ce sont des fractions du rail, jamais des instants : ils ne dépendent pas du temps.
 */
export const REPERES_BARRE_TEMPS = [0, 0.25, 0.5, 0.75, 1] as const;

const borne01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const marge = (n: number): number => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);

export function barreTemps(p: { image: number; dureeImages: number; zone: MargesBoutons; fond: FondAxion }): BarreTemps {
  const progression = p.dureeImages > 0 ? borne01(p.image / p.dureeImages) : 0;
  const gauche = marge(p.zone.gauche);
  const droite = marge(p.zone.droite);
  const largeurZone = Math.max(0, 100 - gauche - droite);
  const hauteur = EPAISSEUR_MAX_POURCENT;
  const y = Math.max(0, 100 - marge(p.zone.bas) - hauteur);
  return {
    progression,
    boite: { x: gauche, y, largeur: largeurZone * progression, hauteur },
    couleur: accentSur(p.fond, "terracotta"),
    rail: { boite: { x: gauche, y, largeur: largeurZone, hauteur }, couleur: avecOpacite(accentSur(p.fond, "terracotta"), OPACITE_RAIL) },
    reperes: REPERES_BARRE_TEMPS.map((position) => ({ position, x: gauche + largeurZone * position })),
  };
}

/* ------------------------------------------------------------------ */
/* Défaut 2 : repères et graduations, en px du cadre de rendu          */
/* ------------------------------------------------------------------ */

/** Taille des graduations chiffrées, en px (plancher lisible). */
export const TAILLE_GRADUATION = 16;
/** Écart minimal entre deux graduations, et entre une graduation et son trait, en px. */
export const ECART_GRADUATION = 6;
/** Part du rail qui dépasse au-dessus du rail, en % de la hauteur du cadre (hauteur d'un trait de repère). */
export const DEPASSEMENT_REPERE_POURCENT = 4;
/** Épaisseur d'un trait de repère, en px. */
export const EPAISSEUR_REPERE_PX = 2;
/** Hauteur de la boîte d'une graduation, en multiples de sa taille de police. */
const HAUTEUR_LIGNE_GRADUATION = 1.2;
/** Largeur estimée d'un caractère en Manrope gras, en multiples de la taille de police. */
const LARGEUR_CARACTERE = 0.62;

export interface BoitePx {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

/** Cadre de rendu, en px : la taille à laquelle la barre est dessinée (le plan de la vidéo, ou la case d'une planche). */
export interface CadrePx {
  largeur: number;
  hauteur: number;
}

export interface ReperePx extends BoitePx {
  position: number;
}

export interface GraduationPx extends BoitePx {
  /** Part du rail, en % (0, 25, 50, 75, 100). */
  part: number;
  /** Texte écrit, par exemple « 75 % ». */
  texte: string;
}

const arrondi2 = (n: number): number => Math.round(n * 100) / 100;

/** Traits des repères, en px du cadre : centrés sur leur part du rail, du haut du trait au bas du rail. */
export function reperesEnPx(b: BarreTemps, cadre: CadrePx): ReperePx[] {
  const y = arrondi2(((b.rail.boite.y - DEPASSEMENT_REPERE_POURCENT) / 100) * cadre.hauteur);
  const hauteur = arrondi2(((DEPASSEMENT_REPERE_POURCENT + Math.max(b.rail.boite.hauteur, 1.5)) / 100) * cadre.hauteur);
  return b.reperes.map((r) => ({ position: r.position, x: arrondi2((r.x / 100) * cadre.largeur - EPAISSEUR_REPERE_PX / 2), y, largeur: EPAISSEUR_REPERE_PX, hauteur }));
}

/**
 * Graduations chiffrées, en px du cadre : une par repère, centrée sur son trait et posée AU-DESSUS de lui (elle ne
 * peut donc pas le toucher), jamais l'une sur l'autre. La largeur réelle du cadre est prise en compte (0,62 em par
 * caractère en Manrope gras) : dans un cadre étroit — la case 16:9 d'une planche — « 75 % » et « 100 % » ne se
 * chevauchent plus, ce que des positions en pourcentage seul ne pouvaient pas garantir.
 */
export function graduationsEnPx(b: BarreTemps, cadre: CadrePx): GraduationPx[] {
  const hauteur = arrondi2(TAILLE_GRADUATION * HAUTEUR_LIGNE_GRADUATION);
  const y = arrondi2(((b.rail.boite.y - DEPASSEMENT_REPERE_POURCENT) / 100) * cadre.hauteur - ECART_GRADUATION - hauteur);
  const boites = b.reperes.map((r) => {
    const part = Math.round(r.position * 100);
    const texte = `${part} %`;
    const largeur = arrondi2(texte.length * TAILLE_GRADUATION * LARGEUR_CARACTERE);
    const centre = (r.x / 100) * cadre.largeur;
    const x = arrondi2(Math.min(Math.max(centre - largeur / 2, 0), Math.max(0, cadre.largeur - largeur)));
    return { part, texte, x, y, largeur, hauteur };
  });
  // Séparation déterministe, de gauche à droite : aucune graduation ne recouvre la précédente.
  for (let i = 1; i < boites.length; i++) boites[i].x = arrondi2(Math.max(boites[i].x, boites[i - 1].x + boites[i - 1].largeur + ECART_GRADUATION));
  const derniere = boites[boites.length - 1];
  const debord = derniere.x + derniere.largeur - cadre.largeur;
  if (debord > 0) for (const boite of boites) boite.x = arrondi2(Math.max(0, boite.x - debord));
  return boites;
}
