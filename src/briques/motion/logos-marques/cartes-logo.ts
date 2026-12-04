/**
 * FICHE 17 (effets V4) : CARTE-LOGO QUI TOURNE AVEC FLOU PUIS ÉVENTAIL, ET CARROUSEL ENTRANT PAR LA DROITE (#10, #12).
 *
 * PUR et déterministe : aucune horloge, aucun hasard, aucun réseau, aucun React. Tout se calcule depuis l'instant `t`
 * (s) et le début `debut` (s) fournis par l'appelant. Imports RELATIFS seulement.
 *
 * Réutilise, sans les modifier :
 *  - la géométrie de l'éventail (`geometrieEventail`, fiche 14) : c'est elle qui prend le relais après la rotation ;
 *  - le flou de mouvement maison par échos (`echosDeMouvement`, fiche 08) : la rotation ET l'entrée par la droite
 *    portent les échos de leur propre déplacement d'une image, et rien au repos (aucune copie inutile) ;
 *  - la base de logos (`LOGOS_MARQUES`) : une carte = un logo + son nom.
 *
 * Statut des logos (même règle que `revelation.ts`) : un logo « a-valider » est REFUSÉ hors aperçu (`apercu: false`) —
 * sa carte garde alors son nom seul, sans tracé. « valide » passe toujours ; tout autre statut est refusé.
 *
 * Dispositions : 16:9 → une seule rangée ; 9:16 → une rangée jusqu'à 3 cartes, deux rangées au-delà. Toutes les
 * cartes ont la même taille et s'arrêtent sur une grille alignée, entièrement dans la zone sûre.
 */
import { echosDeMouvement, type EchoMouvement } from "../camera-couverture/flou-mouvement";
import { mixer, progres } from "../courbes";
import { MARGE_CARTE, RAYON_CARTE } from "../ecrans-couverture/carte-video";
import { geometrieEventail, type CarteEventail } from "../ecrans-couverture/eventail-cartes";
import { FPS_MOTION, ZONES_SURES } from "../jetons";
import { LOGOS_MARQUES } from "./donnees";

/** Interrupteur neuf : ÉTEINT. Aucun branchement tant que la fiche n'est pas validée. */
export const CARTES_LOGO_ACTIF = false;

/** Nombre minimal et maximal de cartes du carrousel (bornes de la fiche). */
export const CARTES_MIN = 2;
export const CARTES_MAX = 6;

/** En 9:16, au-delà de trois cartes, le carrousel passe à deux rangées. */
export const CARTES_PAR_RANGEE_9_16 = 3;

/** La carte-logo fait un tour complet sur elle-même : 360° en 0,5 s. */
export const TOUR_DEG = 360;
export const DUREE_ROTATION = 0.5;

/** Une carte entre toutes les 4 images (décalage entre deux cartes voisines). */
export const IMAGES_ENTRE_CARTES = 4;
export const DECALAGE_CARTES = IMAGES_ENTRE_CARTES / FPS_MOTION;

/** Durée de l'entrée d'une carte du carrousel (s) : elle glisse du bord droit jusqu'à sa place. */
export const DUREE_ENTREE = 0.4;

/** Rapport d'une carte-logo : carrée (le logo au-dessus du nom). */
export const RATIO_CARTE = 1;

/** Gouttière entre deux cellules voisines (part de la cellule). */
export const ECART_CARTES = 0.04;

/** Part du plus petit côté de la zone utile occupée par la carte qui tourne seule. */
const PART_CARTE_TOURNANTE = 0.62;

/** Petite réserve pour que les cartes restent STRICTEMENT dans la zone utile (jamais sur le bord). */
const RESERVE_ZONE = 0.99;

export type Rect = { x: number; y: number; w: number; h: number };

/** Boîte d'une carte-logo, coins arrondis compris. */
export type BoiteCarteLogo = Rect & { rayon: number };

/** Statuts connus de la base de logos de marques. */
export type StatutLogoMarque = "a-valider" | "valide";

/** Logo prêt à dessiner sur une carte : le tracé, sa couleur, sa vue, et le nom de la marque. */
export type LogoDeCarte = {
  id: string;
  nom: string;
  couleur: string;
  vue: [number, number, number, number];
  d: string;
  statut: string;
  /** Faux pour un logo « a-valider » hors aperçu : la carte garde le nom, sans tracé. */
  utilisable: boolean;
};

export type EtatCarteTournante = {
  /** Rotation de la carte autour de l'axe vertical, en degrés : 0 → 360 en `DUREE_ROTATION` (s). */
  rotateY: number;
  /** Échos du flou de mouvement pendant la rotation SEULEMENT (vides au repos). */
  echos: EchoMouvement[];
  /** Éventail qui prend le relais à `debut + DUREE_ROTATION` (`geometrieEventail`) ; `null` hors bornes 2-4. */
  eventail: CarteEventail[] | null;
};

export type OptionsCarteTournante = {
  /** Largeur de la toile (px) ; absente ou illisible → 1080. */
  largeur?: number;
  /** Hauteur de la toile (px) ; absente ou illisible → 1920. */
  hauteur?: number;
  /** Cartes de l'éventail qui prend le relais (2 à 4) ; absent → 2 ; hors bornes → `eventail` nul. */
  cartes?: number;
};

export type CarteCarrouselLogo = Rect & {
  rayon: number;
  /** Rangée (0 en haut) et colonne (0 à gauche) : l'arrêt est aligné sur la grille. */
  rangee: number;
  colonne: number;
  /** Instant (s) où la carte quitte le bord droit. */
  entree: number;
  /** 0 avant l'entrée, 1 à l'arrêt. */
  opacite: number;
  /** Échos HORIZONTAUX pendant l'entrée seulement (vides à l'arrêt). */
  echos: EchoMouvement[];
  /** Logo + nom de la carte ; `null` si l'identifiant est absent ou inconnu. */
  logo: LogoDeCarte | null;
};

export type ResultatCarrouselLogos = {
  /** `rangee` (une seule rangée) ou `grille` (deux rangées, 9:16 au-delà de 3 cartes). */
  disposition: "rangee" | "grille";
  rangees: number;
  colonnes: number;
  /** Zone utile (marges), dans le repère du cadre. */
  zone: Rect;
  cartes: CarteCarrouselLogo[];
};

export type OptionsCarrouselLogos = {
  /** Nombre de cartes : entier de 2 à 6. Hors bornes → `null`. */
  n: number;
  /** Instant courant (s). */
  t: number;
  /** Début du carrousel (s). */
  debut?: number;
  largeur: number;
  hauteur: number;
  /** Identifiants de `LOGOS_MARQUES`, dans l'ordre d'entrée ; absent → les `n` premiers du catalogue. */
  logos?: readonly string[];
  /** Aperçu : les logos « a-valider » sont alors dessinés. */
  apercu?: boolean;
};

const fini = (v: number) => (Number.isFinite(v) ? v : 0);

/** Dimension exploitable : une valeur absente, non finie ou nulle retombe sur la référence. */
function dimension(v: unknown, defaut: number): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : defaut;
}

const sansMoinsZero = (v: number) => (v === 0 ? 0 : v);

/**
 * Règle de statut commune (cf. `revelation.ts`) : « valide » passe toujours, « a-valider » seulement en aperçu,
 * tout autre statut est refusé.
 */
export function logoUtilisable(statut: unknown, apercu = false): boolean {
  if (statut === "valide") return true;
  if (statut === "a-valider") return apercu === true;
  return false;
}

/** Logo de `LOGOS_MARQUES` prêt à dessiner, ou `null` si l'identifiant est absent, inconnu ou sans tracé. */
export function logoDeCarte(id: unknown, apercu = false): LogoDeCarte | null {
  if (typeof id !== "string" || id.trim() === "") return null;
  if (!Object.prototype.hasOwnProperty.call(LOGOS_MARQUES, id)) return null;
  const logo = LOGOS_MARQUES[id];
  if (!logo || typeof logo.d !== "string" || logo.d.trim() === "") return null;
  const brut = Array.isArray(logo.vue) ? logo.vue : [];
  const vue: [number, number, number, number] = [
    Number.isFinite(brut[0]) ? brut[0] : 0,
    Number.isFinite(brut[1]) ? brut[1] : 0,
    Number.isFinite(brut[2]) && brut[2] > 0 ? brut[2] : 24,
    Number.isFinite(brut[3]) && brut[3] > 0 ? brut[3] : 24,
  ];
  return {
    id: logo.id,
    nom: typeof logo.nom === "string" && logo.nom.trim() !== "" ? logo.nom : logo.id,
    couleur: typeof logo.couleur === "string" && logo.couleur.trim() !== "" ? logo.couleur : "#FFFFFF",
    vue,
    d: logo.d,
    statut: String(logo.statut),
    utilisable: logoUtilisable(logo.statut, apercu),
  };
}

/**
 * Zone utile symétrique autour du centre de la toile. En 9:16 on prend la marge horizontale la plus forte des zones
 * sûres (droite 16 %, donc gauche 16 % aussi) pour rester symétrique ET dans la zone sûre ; en 16:9, les marges de la
 * carte vidéo (6 %) s'appliquent.
 */
function zoneUtile(largeur: number, hauteur: number): Rect {
  if (hauteur > largeur) {
    const z = ZONES_SURES["9:16"];
    const marge = Math.max(z.gauche, z.droite);
    return { x: largeur * marge, y: hauteur * z.haut, w: largeur * (1 - 2 * marge), h: hauteur * (1 - z.haut - z.bas) };
  }
  return {
    x: largeur * MARGE_CARTE,
    y: hauteur * MARGE_CARTE,
    w: largeur * (1 - 2 * MARGE_CARTE),
    h: hauteur * (1 - 2 * MARGE_CARTE),
  };
}

/** Carte-logo seule, centrée dans la zone utile : la plus grande qui y tient entièrement, même tournée. */
export function carteLogoCentree(p: { largeur?: number; hauteur?: number } = {}): BoiteCarteLogo {
  const largeur = dimension(p.largeur, 1080);
  const hauteur = dimension(p.hauteur, 1920);
  const zone = zoneUtile(largeur, hauteur);
  const cote = Math.min(zone.w, zone.h) * PART_CARTE_TOURNANTE;
  return {
    x: largeur / 2 - cote / 2,
    y: zone.y + zone.h / 2 - cote / 2,
    w: cote,
    h: cote,
    rayon: cote * RAYON_CARTE,
  };
}

/**
 * État de la carte-logo qui tourne : rotation de 0 à 360° en `DUREE_ROTATION` (0,5 s) depuis `debut`, échos du flou
 * de mouvement pendant la rotation, puis l'éventail `geometrieEventail` qui prend le relais à `debut + 0,5 s`.
 *
 * La carte tourne au centre de la zone utile (`carteLogoCentree`). Les échos sont ceux de la ROTATION : le centre ne
 * bouge pas, seule la rotation varie d'une image — un tour complet en 0,5 s donne 28,8° par image, bornés à 12° par le
 * flou de mouvement. Au repos (avant, après), `echos` est vide.
 */
export function carteLogoTournante(t: number, debut = 0, options: OptionsCarteTournante = {}): EtatCarteTournante {
  const tS = fini(t);
  const d = fini(debut);
  const largeur = dimension(options.largeur, 1080);
  const hauteur = dimension(options.hauteur, 1920);
  const cartes = options.cartes === undefined ? CARTES_MIN : options.cartes;

  const rotation = (tS2: number) => TOUR_DEG * progres(tS2, d, DUREE_ROTATION);
  const rotateY = sansMoinsZero(rotation(tS));

  const centre = carteLogoCentree({ largeur, hauteur });
  let echos: EchoMouvement[] = [];
  if (tS > d && tS < d + DUREE_ROTATION) {
    // Position du centre (fixe) et rotation de la carte en fonction du temps, relues une image plus tôt par le flou.
    const position = (tS2: number) => ({ x: centre.x + centre.w / 2, y: centre.y + centre.h / 2, rot: rotation(tS2) });
    const brut = echosDeMouvement(position, tS, FPS_MOTION);
    // Un seul écho = aucune rotation entre deux images : la carte reste nette et `echos` vide.
    echos = brut.length > 1 ? brut : [];
  }

  return {
    rotateY,
    echos,
    eventail: geometrieEventail({ largeur, hauteur, cartes, t: tS, debut: d + DUREE_ROTATION }),
  };
}

/** Identifiants de logos des cartes : la liste fournie (tronquée à `n`) ou les `n` premiers du catalogue. */
function idsDeCartes(demandes: readonly string[] | undefined, n: number): readonly unknown[] {
  const catalogue = () => Object.keys(LOGOS_MARQUES).slice(0, n);
  if (!Array.isArray(demandes)) return catalogue();
  return Array.from({ length: n }, (_, i) => demandes[i]);
}

/**
 * Carrousel PUR de `n` cartes-logo (2 à 6) entrant par la DROITE : la carte `i` quitte le bord droit à
 * `debut + i × 4 images` et glisse jusqu'à sa place en `DUREE_ENTREE` (0,4 s). Pendant son entrée seulement, elle
 * porte les échos HORIZONTAUX de son déplacement (dx ≠ 0, dy = 0, drot = 0) ; à l'arrêt, plus aucun écho.
 *
 * Disposition : 16:9 → une seule rangée de `n` cartes ; 9:16 → une rangée jusqu'à 3 cartes, deux rangées au-delà
 * (`colonnes = ⌈n / rangées⌉`). Toutes les cartes ont la même taille, s'arrêtent sur une grille alignée (même `x` par
 * colonne, même `y` par rangée) et restent dans la zone sûre. Hors bornes (n hors 2-6, toile inexploitable) → `null`.
 */
export function carrouselLogos(p: OptionsCarrouselLogos): ResultatCarrouselLogos | null {
  const n = p.n;
  if (!Number.isInteger(n) || n < CARTES_MIN || n > CARTES_MAX) return null;
  if (!Number.isFinite(p.largeur) || !Number.isFinite(p.hauteur)) return null;
  const L = p.largeur;
  const H = p.hauteur;
  if (L <= 0 || H <= 0) return null;

  const t = fini(p.t);
  const debut = fini(p.debut ?? 0);
  const apercu = p.apercu === true;
  const zone = zoneUtile(L, H);

  // 16:9 : une rangée. 9:16 : deux rangées dès que le carrousel dépasse trois cartes.
  const rangees = H > L && n > CARTES_PAR_RANGEE_9_16 ? 2 : 1;
  const colonnes = Math.ceil(n / rangees);
  const celluleW = (zone.w * RESERVE_ZONE) / colonnes;
  const celluleH = (zone.h * RESERVE_ZONE) / rangees;
  const w = Math.min(celluleW * (1 - ECART_CARTES), celluleH * (1 - ECART_CARTES) * RATIO_CARTE);
  const h = w / RATIO_CARTE;
  const rayon = w * RAYON_CARTE;
  const departX = zone.x + (zone.w - colonnes * celluleW) / 2;
  const ids = idsDeCartes(p.logos, n);

  const cartes: CarteCarrouselLogo[] = [];
  let i = 0;
  for (let r = 0; r < rangees; r++) {
    const dansLaRangee = Math.min(colonnes, n - r * colonnes);
    for (let c = 0; c < dansLaRangee; c++, i++) {
      const x = departX + c * celluleW + (celluleW - w) / 2;
      const y = zone.y + r * celluleH + (celluleH - h) / 2;
      const entree = debut + i * DECALAGE_CARTES;
      const k = progres(t, entree, DUREE_ENTREE);

      let echos: EchoMouvement[] = [];
      if (t > entree && t < entree + DUREE_ENTREE) {
        // La carte glisse du bord droit jusqu'à sa place : seule l'abscisse varie, d'où des échos horizontaux.
        const position = (tS: number) => ({ x: mixer(L, x, progres(tS, entree, DUREE_ENTREE)), y, rot: 0 });
        const brut = echosDeMouvement(position, t, FPS_MOTION);
        echos = brut.length > 1 ? brut : [];
      }

      cartes.push({
        x: mixer(L, x, k),
        y,
        w,
        h,
        rayon,
        rangee: r,
        colonne: c,
        entree,
        opacite: k,
        echos,
        logo: logoDeCarte(ids[i], apercu),
      });
    }
  }

  return { disposition: rangees > 1 ? "grille" : "rangee", rangees, colonnes, zone, cartes };
}
