/**
 * PETITS OBJETS — tampon d'échec (fiche 21 du plan des effets V4, effet #16). PUR, non inscrit au registre.
 * Pièce « marque » : un tampon incliné de 10° au plus, qui frappe l'image (échelle 1,4 → 1 en 3 images).
 * Le texte vient d'une LISTE FERMÉE (`TEXTES_TAMPON_ECHEC`), les traits d'un TON de la charte ; aucun filtre,
 * aucun hasard non graîné, imports relatifs seulement (dossier lu par le rendu).
 *
 * INTERDIT : reprendre le visuel « Wasted » d'un jeu vidéo (le mot, sa police, son bandeau, ses couleurs).
 * Ici : un mot français de la liste fermée, la Manrope de la charte, un double cadre de la charte, aucun bandeau.
 */
import type { JSX } from "react";
import { GRAISSES, PILE_CSS } from "../../charte/axion-2026";
import { couleursSur } from "../../jetons-motion";
import { ZONE_VISAGE } from "../../plan-scenes/zones";
import type { DefinitionObjet, ProprietesObjet, TonObjet, ZoneObjet } from "./contrat";
import { aleaGraine } from "./graine";
import { phaseObjet } from "./progres";
import { TraceSvg } from "./TraceSvg";
import { BANDE_SOUS_TITRES } from "./zones";

/** Liste fermée : tout autre texte est refusé (`valider` = null). */
export const TEXTES_TAMPON_ECHEC: readonly string[] = Object.freeze(["Raté", "Perdu", "Échec"]);

export interface ParametresTamponEchec {
  /** Texte canonique de `TEXTES_TAMPON_ECHEC` (casse et espaces indifférents côté `valider`). */
  texte: string;
}

export type FormatTamponEchec = "9:16" | "16:9";

/** Taille du cadre de chaque format (px). */
export const DIMENSIONS_FORMATS_TAMPON_ECHEC: Readonly<Record<FormatTamponEchec, { largeur: number; hauteur: number }>> = Object.freeze({
  "9:16": Object.freeze({ largeur: 1080, hauteur: 1920 }),
  "16:9": Object.freeze({ largeur: 1920, hauteur: 1080 }),
});

/** Inclinaison maximale du tampon, en degrés (plafond de la fiche). */
export const ANGLE_MAX_DEGRES = 10;
/** Échelle de la frappe à l'image 0. */
export const ECHELLE_DEPART = 1.4;
/** Nombre d'images de la frappe : image 0 → 1,4 ; images 1 et 2 → 1. */
export const IMAGES_FRAPPE = 3;

/**
 * Placement du tampon dans un cadre : centré horizontalement ET centré dans la zone libre
 * sous `ZONE_VISAGE` et sous la bande des sous-titres. En pourcentage du cadre, donc
 * valable en 9:16 comme en 16:9. Ne touche ni le visage ni les sous-titres.
 */
export const MARGE_ZONE_LIBRE_PCT = 2;
export const MARGE_BAS_PCT = 4;
/** Largeur du tampon : part du petit côté du cadre. */
export const PART_LARGEUR_TAMPON = 0.6;
/** Rapport largeur / hauteur du tampon. */
export const RAPPORT_TAMPON = 3;

const L = 1000;
const H = 1000;
const TOILE = { largeur: L, hauteur: H } as const;
const DUREE = { min: 1, max: 3 } as const;

const CX = L / 2;
const CY = H / 2;
const CADRE_LARGEUR = 760;
const CADRE_HAUTEUR = 240;
const CADRE_MARGE = 16;
const TAILLE_TEXTE = 128;

/** Texte de la liste (casse et espaces indifférents), sous sa forme canonique ; sinon null. */
function texteDeListe(t: unknown): string | null {
  if (typeof t !== "string") return null;
  const n = t.trim().replace(/\s+/g, " ").toLocaleLowerCase("fr");
  if (n === "") return null;
  return TEXTES_TAMPON_ECHEC.find((x) => x.toLocaleLowerCase("fr") === n) ?? null;
}

function valider(p: unknown): ParametresTamponEchec | null {
  try {
    if (typeof p !== "object" || p === null) return null;
    const texte = texteDeListe((p as Record<string, unknown>).texte);
    return texte === null ? null : { texte };
  } catch {
    return null;
  }
}

/** Angle du tampon : tiré de la graine, dans [−10, +10] degrés. Pur. */
export function angleTampon(graine: number): number {
  const angle = (aleaGraine(graine, 1) * 2 - 1) * ANGLE_MAX_DEGRES;
  return Math.round(Math.max(-ANGLE_MAX_DEGRES, Math.min(ANGLE_MAX_DEGRES, angle)) * 100) / 100;
}

/** Échelle de la frappe : 1,4 à l'image 0, puis 1,2 et 1 ; 1 ensuite. Pure. */
export function echelleFrappe(image: number): number {
  const k = Number.isFinite(image) ? Math.max(0, Math.min(IMAGES_FRAPPE - 1, image)) : 0;
  return ECHELLE_DEPART - ((ECHELLE_DEPART - 1) * k) / (IMAGES_FRAPPE - 1);
}

/** Boîte du tampon dans le cadre, en % (centrée, hors visage et hors sous-titres). */
export function cadreTamponEchec(format: FormatTamponEchec): ZoneObjet {
  const d = DIMENSIONS_FORMATS_TAMPON_ECHEC[format] ?? DIMENSIONS_FORMATS_TAMPON_ECHEC["9:16"];
  const largeurPx = Math.min(d.largeur, d.hauteur) * PART_LARGEUR_TAMPON;
  const hauteurPx = largeurPx / RAPPORT_TAMPON;
  const largeurPct = (largeurPx / d.largeur) * 100;
  const hauteurPct = (hauteurPx / d.hauteur) * 100;
  const hautLibre = Math.max(ZONE_VISAGE.y + ZONE_VISAGE.hauteur, BANDE_SOUS_TITRES.y + BANDE_SOUS_TITRES.hauteur) + MARGE_ZONE_LIBRE_PCT;
  const basLibre = 100 - MARGE_BAS_PCT;
  const centreY = (hautLibre + basLibre) / 2;
  const y = Math.min(Math.max(centreY - hauteurPct / 2, hautLibre), Math.max(hautLibre, basLibre - hauteurPct));
  return { x: (100 - largeurPct) / 2, y, largeur: largeurPct, hauteur: hauteurPct };
}

function rendre(pr: ProprietesObjet<ParametresTamponEchec>): JSX.Element {
  const { image, dureeImages, fond, graine } = pr;
  const parametres = pr.parametres as ParametresTamponEchec | null;
  if (!parametres) return <svg viewBox={`0 0 ${L} ${H}`} width="100%" height="100%" aria-hidden="true" />;
  const phase = phaseObjet(image, dureeImages);
  const ton: TonObjet = pr.ton ?? "erreur";
  const angle = angleTampon(graine);
  const echelle = echelleFrappe(image);
  const affiche = parametres.texte.toLocaleUpperCase("fr");
  const x0 = CX - CADRE_LARGEUR / 2;
  const y0 = CY - CADRE_HAUTEUR / 2;
  const cadre = (m: number): string =>
    `M ${(x0 + m).toFixed(1)} ${(y0 + m).toFixed(1)} L ${(x0 + CADRE_LARGEUR - m).toFixed(1)} ${(y0 + m).toFixed(1)} L ${(x0 + CADRE_LARGEUR - m).toFixed(1)} ${(y0 + CADRE_HAUTEUR - m).toFixed(1)} L ${(x0 + m).toFixed(1)} ${(y0 + CADRE_HAUTEUR - m).toFixed(1)} Z`;
  return (
    <svg viewBox={`0 0 ${L} ${H}`} width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
      <g opacity={phase.opacite} transform={`rotate(${angle.toFixed(2)} ${CX} ${CY}) translate(${CX} ${CY}) scale(${echelle.toFixed(3)}) translate(${-CX} ${-CY})`}>
        <TraceSvg d={cadre(0)} t={1} ton={ton} fond={fond} epaisseur={8} />
        <TraceSvg d={cadre(CADRE_MARGE)} t={1} ton={ton} fond={fond} epaisseur={3} />
        <text x={CX} y={CY + TAILLE_TEXTE * 0.35} textAnchor="middle" fontFamily={PILE_CSS} fontWeight={GRAISSES.titre} fontSize={TAILLE_TEXTE} fill={couleursSur(fond).texte}>
          {affiche}
        </text>
      </g>
    </svg>
  );
}

export const OBJET_TAMPON_ECHEC: DefinitionObjet<ParametresTamponEchec> = {
  id: "objet-tampon-echec",
  famille: "marque",
  capacite: "objet.marque",
  valider,
  toile: TOILE,
  dureeSec: DUREE,
  donnees: "aucune",
  Rendu: rendre,
};

/** Données de planche : entrées valides. */
export const EXEMPLES_TAMPON_ECHEC: readonly ParametresTamponEchec[] = Object.freeze(TEXTES_TAMPON_ECHEC.map((texte) => ({ texte })));
