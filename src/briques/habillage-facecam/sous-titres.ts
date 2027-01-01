/**
 * SOUS-TITRES FACE CAMÉRA (plan v4 L6, B.22). Styles déjà décidés : Karaoké en base, Minimal, Impact et Bandeau en
 * accents ; mot-clé orange en 3 tailles ; ivoire #FAF9F5. Groupes de 1 à 4 mots coupés par le sens, calés sur une
 * coupe à moins de 0,2 s, horodatages pris dans l'aligneur. Position : 55-72 % de la hauteur, sous la bouche ; dans
 * l'écran partagé, dans la moitié basse sous la bouche (finitions du 10/10 : à la jonction, la ligne masquait la carte).
 */
import type { IdReseau, MotHorodate, SegmentSousTitres } from "@/domaine/types";
import { PALETTE } from "../charte/axion-2026";
import { corrigerLexique } from "../coupes/lexique";
import { normaliser } from "../coupes/texte";
import type { RatioFacecam } from "../formats-facecam/ratios";
import { GABARIT_FACE_CAMERA_2027, RYTHME_FACE_CAMERA_2027 } from "../sous-titres/face-camera-2027";
import { grouperMots, type OptionsGroupement } from "../sous-titres/groupement";
import { dimensions, largeurLibrePx } from "../sous-titres/largeur";
import { largeurLigne } from "../sous-titres/mesure";
import { recollerElisionsHorodatees } from "../sous-titres/recollage";
import { sourceYMoitieBasse } from "./cadrage";

export const SOUS_TITRES_FACECAM = {
  base: "karaoke" as const,
  accents: ["minimal", "impact", "bandeau"] as const,
  couleurTexte: PALETTE.ivoire,
  /** Centre de la ligne : 55 à 72 % de la hauteur. */
  positionPct: [55, 72] as const,
  /** Centre par défaut quand la position de la bouche est inconnue. */
  positionParDefautPct: 62,
  /** Écart sous la bouche (en % de la hauteur) pour ne jamais la couvrir. */
  sousLaBouchePct: 9,
  /** Calage sur une coupe à moins de 0,2 s (B.22). */
  fenetreCoupeSec: 0.2,
} as const;

/** Options de groupement face caméra : 1 à 4 mots, coupés par le sens (mêmes règles typographiques que l'avocat). */
export const GROUPEMENT_FACECAM: Partial<OptionsGroupement> = { motsMin: 1, motsMax: 4 };

/**
 * Centre vertical de la ligne (% de la hauteur) d'après la bouche la plus basse de la vidéo (% de la hauteur,
 * piste du visage) : juste sous la bouche, borné à 55-72 %.
 */
export function positionSousTitresFacecam(bouchePct?: number): number {
  const [min, max] = SOUS_TITRES_FACECAM.positionPct;
  if (bouchePct === undefined || !Number.isFinite(bouchePct)) return SOUS_TITRES_FACECAM.positionParDefautPct;
  return Math.round(Math.min(max, Math.max(min, bouchePct + SOUS_TITRES_FACECAM.sousLaBouchePct)) * 10) / 10;
}

/** Centre (%) de la jonction d'un écran partagé : la limite haute / basse (50 % en 9:16, 45 % en 4:5 et 1:1). */
export function centreJonctionPct(hauteurHaut: number, hauteurImage: number): number {
  return Math.round((hauteurHaut / hauteurImage) * 1000) / 10;
}

/** Hauteur d'une ligne de sous-titres face caméra (px, lettre de 70 px et interligne). */
const LIGNE_SOUS_TITRES_PX = 84;

/**
 * Centre (%) de la ligne des sous-titres pendant un écran partagé haut / bas (finitions du 10/10). Avant : à la
 * JONCTION, la ligne masquait la dernière ligne de la carte (« Les chiffres qui arrivent trop tard »). Maintenant : dans
 * la moitié basse, sous la bouche de la personne telle qu'elle est posée (yeux à 37,5 % de la demi-hauteur), sur le
 * menton et le haut du torse — jamais sur la bouche ni sur la carte ; bornée à la moitié basse (air sous la jonction)
 * et au-dessus du bas de l'image.
 */
export function ligneSousTitresEcranPartage(visage: { yeuxPct?: number; bouchePct?: number } | undefined, hauteurHaut: number, hauteurImage: number): number {
  const yeuxPct = visage?.yeuxPct ?? 33;
  const bouchePct = visage?.bouchePct ?? yeuxPct + 12;
  const sourceY = sourceYMoitieBasse({ yeuxY: (yeuxPct / 100) * hauteurImage }, hauteurImage, hauteurImage - hauteurHaut);
  const boucheEcran = (bouchePct / 100) * hauteurImage - sourceY + hauteurHaut;
  const voulu = boucheEcran + (SOUS_TITRES_FACECAM.sousLaBouchePct / 100) * hauteurImage;
  const min = hauteurHaut + LIGNE_SOUS_TITRES_PX / 2 + 0.02 * hauteurImage;
  const max = hauteurImage - LIGNE_SOUS_TITRES_PX / 2 - 0.06 * hauteurImage;
  return Math.round((Math.min(max, Math.max(min, voulu)) / hauteurImage) * 1000) / 10;
}

/** Les textes d'une carte tels qu'affichés (titres, sur-titres, mots, points), pour ne pas les répéter en sous-titre. */
function textesDeCarte(donnees: unknown): string[] {
  if (typeof donnees === "string") return [donnees];
  if (Array.isArray(donnees)) return donnees.flatMap(textesDeCarte);
  if (donnees && typeof donnees === "object")
    return Object.entries(donnees as Record<string, unknown>).flatMap(([cle, v]) => (["icone", "variante", "motCle", "modele"].includes(cle) ? [] : textesDeCarte(v)));
  return [];
}

/**
 * Textes déjà affichés pendant une carte et que les sous-titres ne doivent pas répéter (finitions du 10/10) : le titre
 * (appel à l'action « Réservez votre appel diagnostic gratuit », en moitié haute comme en plein écran) et toute carte
 * plein écran (le visage n'est plus là, la carte parle). Les listes en écran partagé gardent leurs sous-titres.
 */
export function textesAffichesDesCartes(cartes: { debutSec: number; finSec: number; disposition: "plein-ecran" | "moitie-haute"; carte?: { modele: string; donnees: unknown } }[]): { debutSec: number; finSec: number; texte: string }[] {
  return cartes.flatMap((c) => {
    if (!c.carte || (c.disposition !== "plein-ecran" && c.carte.modele !== "titre" && c.carte.modele !== "titre-plein-ecran")) return [];
    const texte = textesDeCarte(c.carte.donnees).join(" ").replace(/\*/g, "").trim();
    return texte ? [{ debutSec: c.debutSec, finSec: c.finSec, texte }] : [];
  });
}

/** D-03 : ce qu'il faut pour grouper avec les sous-titres maison. `echelle` : celle de la lettre du format (absente : largeur / 1 080). */
export interface SousTitresMaison {
  reseaux: IdReseau[];
  motsMax: number;
  echelle?: number;
}

const ELISION = /^[ldj]['’]/i;
const SIGNES_DE_BORD = /^[«"“(\s\u00a0\u202f]+|[\s\u00a0\u202f?!:;,.…»"”)]+$/g;

/** Ce qui suit le dernier signe utile d'un mot (ponctuation collée). */
const ponctuationFinale = (mot: string) => /[\s\u00a0\u202f?!:;,.…»"”)]*$/.exec(mot)![0];

/** « point com » ou « .com » dit juste après la marque : le nombre de mots à absorber. */
function suiteCom(mots: MotHorodate[], i: number): number {
  const nu = (k: number) => (mots[k]?.mot ?? "").replace(SIGNES_DE_BORD, "").toLowerCase();
  if (/^\.com[\s?!:;,.…»"”)]*$/i.test(mots[i]?.mot ?? "")) return 1;
  return nu(i) === "point" && nu(i + 1) === "com" ? 2 : 0;
}

/** D-03 : « Axion-IA » n'est jamais écrit seul : il devient « Axion-IA.com », en un seul mot (début du premier, fin du dernier). */
export function marqueDansLesMots(mots: MotHorodate[]): MotHorodate[] {
  const sortie: MotHorodate[] = [];
  for (let i = 0; i < mots.length; ) {
    const elision = ELISION.exec(mots[i].mot)?.[0] ?? "";
    let pris = 0;
    let ecrit = "";
    for (let n = Math.min(3, mots.length - i); n > 0 && !pris; n--) {
      const textes = mots.slice(i, i + n).map((m, k) => (k ? m.mot : m.mot.slice(elision.length)));
      const r = corrigerLexique(textes);
      // « action IA » est dans le lexique des mots mal entendus : seule une suite qui dit « axion » est la marque.
      if (r.length === 1 && r[0].replace(SIGNES_DE_BORD, "") === "Axion-IA" && normaliser(textes.join("")).startsWith("axion")) {
        pris = n;
        ecrit = elision + r[0].replace("Axion-IA", "Axion-IA.com");
      }
    }
    if (!pris) {
      sortie.push(mots[i++]);
      continue;
    }
    const suite = ponctuationFinale(mots[i + pris - 1].mot) ? 0 : suiteCom(mots, i + pris);
    if (suite) {
      pris += suite;
      ecrit += ponctuationFinale(mots[i + pris - 1].mot);
    }
    const bloc = mots.slice(i, i + pris);
    sortie.push({ ...bloc[0], mot: ecrit, finSec: bloc.at(-1)!.finSec, ...(bloc.some((m) => m.enValeur) ? { enValeur: true } : {}) });
    i += pris;
  }
  return sortie;
}

/** La même règle de marque sur un texte (emphase, mots du script). */
export function marqueDansLeTexte(texte: string): string {
  return marqueDansLesMots(texte.split(/\s+/).filter(Boolean).map((mot) => ({ mot, debutSec: 0, finSec: 0 })))
    .map((m) => m.mot)
    .join(" ");
}

/**
 * Les groupes de sous-titres du face caméra (élisions recollées). Sans `maison` : 1 à 4 mots, comme aujourd'hui. Avec :
 * la marque écrite en entier, une ligne mesurée à la lettre du format et le rythme de lecture du modèle.
 */
export function grouperSousTitresFacecam(mots: MotHorodate[], ratio: RatioFacecam, maison?: SousTitresMaison): SegmentSousTitres[] {
  const recolles = recollerElisionsHorodatees(mots);
  if (!maison) return grouperMots(recolles, GROUPEMENT_FACECAM);
  const g = GABARIT_FACE_CAMERA_2027;
  const echelle = maison.echelle ?? dimensions(ratio).largeur / 1080;
  return grouperMots(marqueDansLesMots(recolles), {
    motsMin: g.motsMin,
    motsMax: maison.motsMax,
    dureeMinSec: RYTHME_FACE_CAMERA_2027.dureeMinSec,
    dureeMinTroisMotsSec: RYTHME_FACE_CAMERA_2027.dureeMinTroisMotsSec,
    visibleMinSec: RYTHME_FACE_CAMERA_2027.visibleMinSec,
    blancSec: RYTHME_FACE_CAMERA_2027.blancSec,
    largeurMaxPx: largeurLibrePx(ratio, maison.reseaux) - g.contourPx * echelle,
    mesurer: (ligne) => largeurLigne(ligne, g.police, g.taillePx * echelle, { chiffresTabulaires: true, espaceMotsEm: g.espaceMotsEm }),
  });
}
