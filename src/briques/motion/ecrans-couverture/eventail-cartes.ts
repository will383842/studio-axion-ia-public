/**
 * FICHE 14 (effets V4) : éventail de 2 à 4 cartes vidéo VERTICALES (9:16) avec flou de mouvement à l'ouverture.
 *
 * PUR et déterministe : aucune horloge, aucun hasard, aucun réseau, aucun React. Tout se calcule depuis l'instant
 * `t` (s) et le début `debut` (s) fournis par l'appelant. Imports RELATIFS seulement.
 *
 * Réutilise la géométrie de la carte vidéo (`geometrieCarteVideo`, `RAYON_CARTE`, `MARGE_CARTE`) et le flou de
 * mouvement maison par échos (`echosDeMouvement`) : pendant l'ouverture seulement, chaque carte porte les échos de
 * son propre déplacement d'une image ; au repos, la liste est vide (aucune copie inutile).
 *
 * Contraintes de la fiche : cartes au ratio 9:16, angles symétriques bornés à 12°, chevauchement 20-35 % entre
 * cartes voisines, ouverture de 0,4 s, décalage de 3 images entre cartes, surface couverte ≤ 70 % en 16:9 et ≤ 85 %
 * en 9:16 (la face caméra reste visible). Hors bornes (1 ou 5 cartes) : `null`.
 */
import { echosDeMouvement, type EchoMouvement } from "../camera-couverture/flou-mouvement";
import { mixer, progres } from "../courbes";
import { FPS_MOTION, ZONES_SURES } from "../jetons";
import { MARGE_CARTE, RAYON_CARTE, geometrieCarteVideo } from "./carte-video";

/** Interrupteur neuf : ÉTEINT. Aucun branchement tant que la fiche n'est pas validée. */
export const EVENTAIL_CARTES_ACTIF = false;

/** Nombre minimal et maximal de cartes de l'éventail. */
export const CARTES_MIN = 2;
export const CARTES_MAX = 4;

/** Angle maximal d'une carte, en degrés (les angles sont répartis symétriquement de −12 à +12). */
export const ANGLE_MAX_DEG = 12;

/** Chevauchement entre cartes voisines, en part de la largeur d'une carte (fourchette de la fiche : 20-35 %). */
export const CHEVAUCHEMENT = 0.28;

/** Petite réserve pour que les coins TOURNÉS restent strictement dans la zone utile (jamais sur le bord). */
const RESERVE_ZONE = 0.99;

/** Part maximale de la toile couverte par l'éventail, selon le format. */
export const SURFACE_MAX_16_9 = 0.7;
export const SURFACE_MAX_9_16 = 0.85;

/** Durée de l'ouverture d'une carte (s), commune aux cartes. */
export const DUREE_OUVERTURE = 0.4;

/** Décalage de départ entre deux cartes voisines, en images (puis en secondes à la cadence du studio). */
export const DECALAGE_IMAGES = 3;
export const DECALAGE_CARTES = DECALAGE_IMAGES / FPS_MOTION;

/** Ratio des cartes : toujours vertical 9:16 (largeur / hauteur). */
export const RATIO_CARTE = 9 / 16;

export type CarteEventail = {
  x: number;
  y: number;
  w: number;
  h: number;
  rayon: number;
  angleDeg: number;
  opacite: number;
  echos: EchoMouvement[];
};

export type OptionsEventail = {
  largeur: number;
  hauteur: number;
  /** Nombre de cartes : entier de 2 à 4. Hors bornes → `null`. */
  cartes: number;
  /** Instant courant (s). */
  t: number;
  /** Début de l'ouverture (s). */
  debut?: number;
};

const sansMoinsZero = (v: number) => (v === 0 ? 0 : v);

/** Angle final de la carte `i` : réparti symétriquement de −ANGLE_MAX_DEG à +ANGLE_MAX_DEG. */
function angleFinal(i: number, n: number): number {
  if (n <= 1) return 0;
  return -ANGLE_MAX_DEG + (2 * ANGLE_MAX_DEG * i) / (n - 1);
}

/**
 * Zone utile symétrique autour du centre de la toile. En 9:16 on prend la marge horizontale la plus forte des zones
 * sûres (droite 16 %, donc gauche 16 % aussi) pour que l'éventail reste symétrique ET dans la zone sûre. En 16:9,
 * les marges de la carte vidéo (6 %) s'appliquent.
 */
function zoneUtile(largeur: number, hauteur: number): { x: number; y: number; w: number; h: number } {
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

/**
 * Géométrie PURE de l'éventail à l'instant `t` (s), pour un début `debut` (s).
 *
 * Renvoie les cartes de gauche à droite (angles symétriques : la première est tournée de −θ, la dernière de +θ), ou
 * `null` si le nombre de cartes sort des bornes 2-4 ou si la toile n'est pas exploitable.
 *
 * Chaque carte d'indice `i` commence son ouverture à `debut + i × 3 images` et l'achève en 0,4 s. Avant son départ :
 * opacité 0, angle 0, carte empilée au centre. Pendant : opacité croissante, angle et position interpolés, `echos`
 * non vide (flou de mouvement). Après : opacité 1, angle final, `echos` vide.
 *
 * La taille des cartes est la plus grande qui garde l'encombrement TOURNÉ de tout l'éventail dans la zone utile, sans
 * dépasser non plus la carte de référence 9:16 (`geometrieCarteVideo`) ni les plafonds de surface de la fiche
 * (70 % en 16:9, 85 % en 9:16). L'encombrement est centré dans la zone utile : en 9:16 son centre vertical (0,42 H)
 * diffère du centre de la toile, ce qui rend la borne de hauteur correcte même quand elle devient limitante. En 9:16,
 * moins de cartes → cartes plus grandes ; en 16:9, la référence borne la taille.
 */
export function geometrieEventail(p: OptionsEventail): CarteEventail[] | null {
  const n = p.cartes;
  if (!Number.isInteger(n) || n < CARTES_MIN || n > CARTES_MAX) return null;
  if (!Number.isFinite(p.largeur) || !Number.isFinite(p.hauteur)) return null;
  const L = p.largeur;
  const H = p.hauteur;
  if (L <= 0 || H <= 0) return null;

  const t = Number.isFinite(p.t) ? p.t : 0;
  const debut = Number.isFinite(p.debut) ? (p.debut as number) : 0;

  const zone = zoneUtile(L, H);
  const base = geometrieCarteVideo({ largeur: L, hauteur: H, ratioVideo: "9:16" });
  const ratio = 1 / RATIO_CARTE; // hauteur / largeur = 16/9
  const rad = (ANGLE_MAX_DEG * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const pas = 1 - CHEVAUCHEMENT;
  // Encombrement tourné d'un éventail symétrique dont les cartes partagent le même centre.
  const facteurLargeur = (n - 1) * pas + cosA + ratio * sinA;
  const facteurHauteur = sinA + ratio * cosA;
  // Plafonds explicites de la fiche : ni l'encombrement tourné ni la somme des aires des cartes ne dépassent la part
  // de toile autorisée. Avec la carte de référence ces bornes ne deviennent jamais les minima dans les formats usuels,
  // mais elles garantissent la fiche si la taille de base ou les marges évoluent.
  const surfaceMax = H > L ? SURFACE_MAX_9_16 : SURFACE_MAX_16_9;
  const wCadre = Math.sqrt((surfaceMax * L * H) / (facteurLargeur * facteurHauteur));
  const wSomme = Math.sqrt((surfaceMax * L * H) / (n * ratio));
  const w = Math.min(
    base.carte.w,
    (zone.w * RESERVE_ZONE) / facteurLargeur,
    (zone.h * RESERVE_ZONE) / facteurHauteur,
    wCadre,
    wSomme,
  );
  const h = w * ratio;
  const rayon = w * RAYON_CARTE;

  // Encombrement centré dans la zone utile : en 9:16 le centre de la zone (0,42 H) n'est pas celui de la toile, et
  // une borne de hauteur appliquée autour de H/2 ferait déborder le bas de la zone sûre.
  const centreX = zone.x + zone.w / 2;
  const centreY = zone.y + zone.h / 2;
  const ecart = w * pas;

  return Array.from({ length: n }, (_, i) => {
    const angleFin = angleFinal(i, n);
    const centreFinal = centreX + (i - (n - 1) / 2) * ecart;
    const debutCarte = debut + i * DECALAGE_CARTES;
    const k = progres(t, debutCarte, DUREE_OUVERTURE);
    const angleDeg = sansMoinsZero(angleFin * k);

    let echos: EchoMouvement[] = [];
    if (t > debutCarte && t < debutCarte + DUREE_OUVERTURE) {
      // Position du centre et rotation de la carte en fonction du temps, relues une image plus tôt par le flou.
      const position = (tS: number) => {
        const kk = progres(tS, debutCarte, DUREE_OUVERTURE);
        return { x: mixer(centreX, centreFinal, kk), y: centreY, rot: angleFin * kk };
      };
      const brut = echosDeMouvement(position, t, FPS_MOTION);
      // Un seul écho = aucun déplacement : la carte reste nette et `echos` vide (flou pendant l'ouverture SEULEMENT).
      echos = brut.length > 1 ? brut : [];
    }

    return {
      x: mixer(centreX, centreFinal, k) - w / 2,
      y: centreY - h / 2,
      w,
      h,
      rayon,
      angleDeg,
      opacite: k,
      echos,
    };
  });
}
