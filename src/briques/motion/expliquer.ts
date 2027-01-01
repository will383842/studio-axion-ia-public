/**
 * X-23 · les cartes « expliquer ». PUR : tout est calculé ici et reçu en propriétés par la composition, qui n'importe que
 * les types. L'image ne voyage que par sa référence `capture:<id>` : l'adresse est posée à l'envoi au rendu, jamais gardée.
 */
import type { Cadre01 } from "@/domaine/captures-facecam";
import { cadreCapture } from "../../moteurs/montage-facecam/captures-animation";
import { geometrieVignette } from "../habillage-facecam/mise-en-page";
import type { ParametresRenduCarte } from "./rendu-cartes";
import type { MiseEnPageCarte } from "./types";

export type CarteExpliquer =
  | { sorte: "ecran-en-grand"; captureId: string; largeur: number; hauteur: number; zone?: Cadre01; cote: "gauche" | "droite"; legende?: string }
  | { sorte: "capture-telephone"; captureId: string; largeur: number; hauteur: number; legende?: string };
type CarteEcran = Extract<CarteExpliquer, { sorte: "ecran-en-grand" }>;
type CarteTelephone = Extract<CarteExpliquer, { sorte: "capture-telephone" }>;

export const REFERENCE_CAPTURE = "capture:";
export const COMPOSITION_ECRAN_EN_GRAND = "EcranEnGrand";

export const COMPOSITION_CAPTURE_TELEPHONE = "CaptureTelephone";
/** Proportions recopiées de `TelephoneVideo` (lot 6), égalité tenue par un essai ; hauteur = 2 × largeur. */
export const TELEPHONE = Object.freeze({ largeur: 760, cadrePct: 0.03, rayonPct: 0.12, encocheLargeurPct: 0.22, encocheHauteurPct: 0.04, rapportMin: 1.6, dureeSec: 4 });

export const ECRAN_EN_GRAND = Object.freeze({ largeurMax: 1000, hauteurMax: 630, ecartPx: 40, basMaxPx: 1267, gardeSousTitresPx: 110 });

export interface Place {
  x: number;
  y: number;
  l: number;
  h: number;
}

export type ProprietesEcranEnGrand = MiseEnPageCarte & {
  src: string;
  /** La fenêtre visible, dans la carte. */
  cadre: Place;
  /** L'image entière, dans la fenêtre (positions négatives : la partie cachée). */
  image: Place;
  legende?: Place & { texte: string; taille: number };
};

export type ProprietesCaptureTelephone = MiseEnPageCarte & {
  src: string;
  telephone: Place;
  /** Rien du téléphone n'est dessiné sous cette ligne : les sous-titres y passent. */
  coupeY: number;
  bord: number;
  rayon: number;
  encoche: { l: number; h: number; rayon: number };
  /** L'image à la largeur de l'écran, posée en haut : plus longue, on n'en voit que le haut. */
  image: { l: number; h: number };
  legende?: Place & { texte: string; taille: number };
};

/** La ligne sous laquelle la carte ne dessine rien (sous-titres). */
const basUtile = (mp: MiseEnPageCarte, ligneSousTitresPct: number) => Math.floor((ligneSousTitresPct / 100) * mp.hauteur) - ECRAN_EN_GRAND.gardeSousTitresPx;

function telephone(c: CarteTelephone, mp: MiseEnPageCarte, ligneSousTitresPct: number): ProprietesCaptureTelephone {
  const debout = mp.ratio === "9:16" && mp.disposition === "plein-ecran";
  const L = mp.largeur;
  const H = mp.hauteur;
  const l = debout ? TELEPHONE.largeur : Math.round(L * 0.7);
  const haut = debout ? Math.round(H * 0.1) : Math.round(H * 0.08);
  const legende = c.legende ? legendeDans(c.legende, { x: Math.round(L * 0.08), y: haut, l: Math.round(L * 0.84), h: Math.round(H * 0.07) }) : undefined;
  const y = legende ? legende.y + legende.h + Math.round(H * 0.012) : haut;
  const bord = Math.round(l * TELEPHONE.cadrePct);
  const coupeY = Math.min(H, debout ? ECRAN_EN_GRAND.basMaxPx : H, Math.max(basUtile(mp, ligneSousTitresPct), y + Math.round(H * 0.3)));
  const ecran = l - 2 * bord;
  return {
    ...mp,
    src: `${REFERENCE_CAPTURE}${c.captureId}`,
    telephone: { x: Math.round((L - l) / 2), y, l, h: l * 2 },
    coupeY,
    bord,
    rayon: Math.round(l * TELEPHONE.rayonPct),
    encoche: { l: Math.round(l * TELEPHONE.encocheLargeurPct), h: Math.round(l * TELEPHONE.encocheHauteurPct), rayon: Math.round(l * 0.03) },
    image: { l: ecran, h: (ecran * c.hauteur) / c.largeur },
    ...(legende ? { legende } : {}),
  };
}

/** La capture dépasse-t-elle ce que le téléphone montre en 9:16 ? (ligne des sous-titres la plus basse) */
export function captureCoupee(c: { largeur: number; hauteur: number }): boolean {
  const bord = Math.round(TELEPHONE.largeur * TELEPHONE.cadrePct);
  return ((TELEPHONE.largeur - 2 * bord) * c.hauteur) / c.largeur > ECRAN_EN_GRAND.basMaxPx - 192 - bord;
}

function legendeDans(texte: string, p: Place): NonNullable<ProprietesEcranEnGrand["legende"]> {
  const plusLong = Math.max(1, ...texte.split(/\s+/).map((m) => m.length));
  return { ...p, texte, taille: Math.max(12, Math.floor(Math.min(64, p.h / 3, p.l / (plusLong * 0.65)))) };
}

/** La boîte offerte à la capture et celle de la légende. Avec la personne en vignette seulement en 9:16 plein écran. */
function places(c: CarteEcran, mp: MiseEnPageCarte, ligneSousTitresPct: number): { boite: Place; legende: Place } {
  const L = mp.largeur;
  const H = mp.hauteur;
  const sousTitres = basUtile(mp, ligneSousTitresPct);
  if (mp.ratio === "9:16" && mp.disposition === "plein-ecran") {
    const personne = geometrieVignette(L, H, c.cote).place;
    const marge = c.cote === "gauche" ? personne.x : L - personne.x - personne.largeur;
    const y = personne.y + personne.hauteur + ECRAN_EN_GRAND.ecartPx;
    const largeurLegende = L - 2 * marge - personne.largeur - ECRAN_EN_GRAND.ecartPx;
    return {
      boite: { x: (L - ECRAN_EN_GRAND.largeurMax) / 2, y, l: ECRAN_EN_GRAND.largeurMax, h: Math.min(ECRAN_EN_GRAND.basMaxPx, sousTitres) - y },
      legende: { x: c.cote === "gauche" ? L - marge - largeurLegende : marge, y: personne.y, l: largeurLegende, h: personne.hauteur },
    };
  }
  const marge = Math.round(L * 0.04);
  const haut = Math.round(H * (c.legende ? 0.22 : 0.08));
  const bas = Math.min(Math.round(H * 0.92), Math.max(sousTitres, haut + Math.round(H * 0.3)));
  return { boite: { x: marge, y: haut, l: L - 2 * marge, h: bas - haut }, legende: { x: marge, y: Math.round(H * 0.06), l: L - 2 * marge, h: Math.round(H * 0.14) } };
}

export function preparerExpliquer(c: CarteExpliquer, mp: MiseEnPageCarte, x: { ligneSousTitresPct: number }): { parametres: ParametresRenduCarte | null; repli: false; erreurs: string[] } {
  if (c.sorte === "capture-telephone") {
    const proprietes = telephone(c, mp, x.ligneSousTitresPct) as unknown as ParametresRenduCarte["proprietes"];
    return { parametres: { composition: COMPOSITION_CAPTURE_TELEPHONE, proprietes }, repli: false, erreurs: [] };
  }
  const { boite, legende } = places(c, mp, x.ligneSousTitresPct);
  if (!(boite.l >= 2 && boite.h >= 2)) return { parametres: null, repli: false, erreurs: ["pas de place pour la capture"] };
  const vu = cadreCapture({ largeur: c.largeur, hauteur: c.hauteur, ...(c.zone ? { zone: c.zone } : {}) }, { largeurMax: boite.l, hauteurMax: boite.h });
  const entiere = { l: vu.largeur / vu.fenetre.l, h: vu.hauteur / vu.fenetre.h };
  const proprietes: ProprietesEcranEnGrand = {
    ...mp,
    src: `${REFERENCE_CAPTURE}${c.captureId}`,
    cadre: { x: Math.round(boite.x + (boite.l - vu.largeur) / 2), y: Math.round(boite.y), l: vu.largeur, h: vu.hauteur },
    image: { x: vu.fenetre.x ? -vu.fenetre.x * entiere.l : 0, y: vu.fenetre.y ? -vu.fenetre.y * entiere.h : 0, ...entiere },
    ...(c.legende ? { legende: legendeDans(c.legende, legende) } : {}),
  };
  return { parametres: { composition: COMPOSITION_ECRAN_EN_GRAND, proprietes: proprietes as unknown as ParametresRenduCarte["proprietes"] }, repli: false, erreurs: [] };
}
