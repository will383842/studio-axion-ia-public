/**
 * PETITS OBJETS — compteur à rouleau (N-08b, couvre C11-O5) : chaque chiffre est une colonne 0-9 qui défile (translation verticale,
 * fenêtre découpée) puis s'arrête sur le chiffre de la valeur reçue ; les colonnes de droite font plus de tours. Arrêt complet à la
 * fin de l'entrée (`DUREES.entree`), dernière image = valeur exacte. Aucun comptage (≠ gros-chiffre) : défilement mécanique.
 * Pièce pure, NON inscrite (rien ne l'importe). La valeur vient de l'appelant (garde Studio : `donnees: "nombres-dits"`) ; rien n'est inventé ici.
 * Imports relatifs seulement (dossier lu par le rendu).
 */
import type { JSX } from "react";
import { PILE_CSS } from "../../charte/axion-2026";
import { largeurMot } from "../../sous-titres/mesure";
import { GRAISSES } from "../jetons";
import { largeurMotMotion } from "../mesure";
import type { DefinitionObjet } from "./contrat";
import { ecrireNombreFr } from "./gros-chiffre";
import { phaseObjet } from "./progres";
import { couleurDuTon } from "./tons";

export interface ParametresRouleau {
  valeur: number;
  /** 2 caractères au plus, sans chiffre. */
  prefixe?: string;
  /** 4 caractères au plus, sans chiffre. */
  suffixe?: string;
  decimales?: 0 | 1 | 2;
}

const L = 1000;
const H = 1000;
const TOILE = { largeur: L, hauteur: H } as const;
const DUREE = { min: 1, max: 4 } as const;
const VALEUR_MAX = 1e12;
const PREFIXE_MAX = 2;
const SUFFIXE_MAX = 4;
const LARGEUR_MAX = 560; // ≤ 60 % du cadre
const TAILLE_MAX = 260;
const HAUTEUR_LIGNE = 1.1;
const TOURS_MAX = 4;
const CHIFFRES = "0123456789";
/**
 * PLANCHES-DEFAUTS-TENDANCES-V3 (défaut 1) : une unité écrite en LETTRES (« min ») est détachée du nombre par une
 * insécable — « 20 min », et non « 20min » où les deux mots se touchaient. Un sigle (« % ») reste collé au nombre.
 * Le détachement ne porte que sur l'IMAGE : `complet` (texte lisible de l'image, id d'instance) reste la valeur dite,
 * sans mise en forme.
 */
const ESPACE_UNITE = " "; // insécable normale U+00A0 (présente dans Manrope), pas U+202F — même choix que les milliers
const suffixeDetache = (suffixe: string): string => (suffixe === "" || !/^[A-Za-z]/.test(suffixe) ? suffixe : ESPACE_UNITE + suffixe);

/**
 * CORRECTIONS-PLANCHES-V4-V2 (défaut 1) : la largeur d'une cellule est la CHASSE RÉELLE du caractère en Manrope
 * ExtraBold (métriques de la police, `largeurMotMotion`), et non un 0,62 em qui ne vaut que pour les chiffres.
 * Avant, le « m » de « 20 min » (≈ 0,85 em) débordait de sa cellule et venait chevaucher le chiffre voisin.
 * Les chiffres gardent une chasse UNIQUE — celle du plus large — pour que les colonnes du rouleau ne tremblent pas.
 */
const chasseEm = (c: string): number => largeurMotMotion(c, 1, GRAISSES.affiche);
const CHASSE_CHIFFRE = Math.max(...[...CHIFFRES].map(chasseEm));
/**
 * LETTRES-DEFORMEES-V1 (défaut 2) : la cellule d'un blanc est ÉTROITE — une demi-espace. La police n'a qu'une
 * seule espace (0,2 em, quelle que soit l'insécable écrite) : à chasse pleine, le séparateur de milliers
 * d'`ecrireNombreFr` coupait la rangée en deux nombres — « 1 250 » se lisait « 1 » puis « 250 » — et l'unité
 * détachée (« 20 min ») flottait, très loin du nombre qu'elle qualifie. La chasse des LETTRES, elle, ne bouge
 * pas : un mot est composé d'un seul tenant (voir `segmentsRangee`).
 */
const CHASSE_BLANC = chasseEm(" ") / 2;
/** Un blanc : espace, insécable ou fine insécable (la police les rend toutes à la chasse de l'espace). */
const estBlanc = (c: string): boolean => c.trim() === "";
/** Police du rendu : Manrope ExtraBold (graisse 800, `GRAISSES.affiche`). */
const POLICE_MOT = "Manrope ExtraBold";
/**
 * Chasse NATURELLE d'un mot, en em : la somme des chasses de ses lettres, sans marge de sécurité — la largeur
 * que la police donne au mot, donc celle que le rendu lui donnera.
 */
const chasseMot = (mot: string): number => largeurMot(mot, POLICE_MOT, 1);

/** Genre d'un segment de la rangée : un chiffre du rouleau, un blanc, ou un mot fixe. */
export type GenreSegment = "chiffre" | "blanc" | "mot";

/** Un segment de la rangée, dans l'ordre de lecture. */
export interface SegmentRangee {
  /** Texte du segment : un chiffre, un blanc, ou le mot entier (préfixe, unité, virgule). */
  texte: string;
  /** Chasse du segment, en em. */
  chasse: number;
  genre: GenreSegment;
}

/**
 * Découpe la rangée affichée en segments. Chaque chiffre du nombre est une colonne du rouleau, à la chasse
 * UNIQUE `CHASSE_CHIFFRE` ; chaque blanc une cellule étroite ; et chaque groupe de lettres (préfixe, unité) UN
 * SEUL segment — le mot est composé d'un tenant par la police, donc ses lettres gardent leur chasse naturelle,
 * au lieu d'être posées une à une, chacune au milieu de sa cellule, où « min » paraissait espacé.
 */
export function segmentsRangee(affichage: string, debutNombre: number, finNombre: number): SegmentRangee[] {
  const segments: SegmentRangee[] = [];
  const caracteres = [...affichage];
  for (let i = 0; i < caracteres.length; i++) {
    const c = caracteres[i]!;
    if (i >= debutNombre && i < finNombre && CHIFFRES.includes(c)) {
      segments.push({ texte: c, chasse: CHASSE_CHIFFRE, genre: "chiffre" });
      continue;
    }
    if (estBlanc(c)) {
      segments.push({ texte: c, chasse: CHASSE_BLANC, genre: "blanc" });
      continue;
    }
    const dernier = segments[segments.length - 1];
    if (dernier !== undefined && dernier.genre === "mot") {
      dernier.texte += c;
      dernier.chasse = chasseMot(dernier.texte);
    } else {
      segments.push({ texte: c, chasse: chasseMot(c), genre: "mot" });
    }
  }
  return segments;
}

function valider(p: unknown): ParametresRouleau | null {
  try {
    if (typeof p !== "object" || p === null) return null;
    const r = p as Record<string, unknown>;
    const v = r.valeur;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v >= VALEUR_MAX) return null;
    const sortie: ParametresRouleau = { valeur: v };
    let d = 0;
    if (r.decimales !== undefined) {
      if (r.decimales !== 0 && r.decimales !== 1 && r.decimales !== 2) return null;
      d = r.decimales;
      sortie.decimales = r.decimales;
    }
    // la valeur doit tenir exactement dans les décimales demandées : on n'arrondit jamais un nombre dit
    if (Number(v.toFixed(d)) !== v) return null;
    for (const [cle, max] of [["prefixe", PREFIXE_MAX], ["suffixe", SUFFIXE_MAX]] as const) {
      const t = r[cle];
      if (t === undefined) continue;
      if (typeof t !== "string" || t.length === 0 || t.length > max || /\d/.test(t)) return null;
      sortie[cle] = t;
    }
    return sortie;
  } catch {
    return null;
  }
}

export const OBJET_COMPTEUR_ROULEAU: DefinitionObjet<ParametresRouleau> = {
  id: "objet-compteur-rouleau",
  famille: "chiffre",
  capacite: "objet.chiffre",
  valider,
  toile: TOILE,
  dureeSec: DUREE,
  donnees: "nombres-dits",
  Rendu(pr): JSX.Element {
    const { image, dureeImages, fond, parametres } = pr;
    const ton = pr.ton ?? "neutre";
    const phase = phaseObjet(image, dureeImages);
    const prefixe = parametres.prefixe ?? "";
    const suffixe = parametres.suffixe ?? "";
    const nombre = ecrireNombreFr(parametres.valeur, parametres.decimales ?? 0);
    const complet = `${prefixe}${nombre}${suffixe}`;
    // `complet` est la valeur DITE (texte lisible de l'image, id d'instance) ; `affichage` est l'IMAGE, où l'unité en
    // lettres est détachée du nombre (défaut 1). Les deux ne diffèrent que par cette insécable, qui compte pour une
    // cellule étroite (`CHASSE_BLANC`) : « min » ne touche plus « 20 », sans pour autant s'en détacher.
    const affichage = `${prefixe}${nombre}${suffixeDetache(suffixe)}`;
    const debutNombre = prefixe.length;
    const finNombre = debutNombre + nombre.length;
    // Chaque chiffre est une colonne du rouleau, chaque blanc une cellule étroite, chaque mot un seul segment :
    // les lettres de l'unité gardent ainsi leur chasse naturelle, et les chiffres leur chasse unique.
    const segments = segmentsRangee(affichage, debutNombre, finNombre);
    const totalEm = segments.reduce((s, v) => s + v.chasse, 0);
    const taille = Math.min(TAILLE_MAX, LARGEUR_MAX / totalEm);
    const largeur = taille * CHASSE_CHIFFRE;
    const ligne = taille * HAUTEUR_LIGNE;
    const x0 = (L - taille * totalEm) / 2;
    const centres: number[] = [];
    let curseur = x0;
    for (const s of segments) {
      centres.push(curseur + (taille * s.chasse) / 2);
      curseur += taille * s.chasse;
    }
    const base = 520;
    const couleur = couleurDuTon(ton, fond);
    // ids de clipPath propres à l'instance : deux compteurs dans une même page ne se partagent pas leurs découpes
    const idInstance = [...complet].map((ch) => ch.charCodeAt(0).toString(36)).join("") + "-" + taille.toFixed(1).replace(".", "_");
    let rang = 0;
    const colonnes: JSX.Element[] = [];
    segments.forEach((segment, i) => {
      const cx = centres[i]!;
      if (segment.genre !== "chiffre") {
        colonnes.push(
          <text key={i} data-role="fixe" x={cx.toFixed(1)} y={base} textAnchor="middle" fontFamily={PILE_CSS} fontWeight={800} fontSize={taille.toFixed(1)} fill={couleur} style={{ fontVariantNumeric: "tabular-nums" }}>
            {segment.texte}
          </text>,
        );
        return;
      }
      const cible = Number(segment.texte);
      const tours = Math.min(TOURS_MAX, 1 + rang);
      rang += 1;
      const total = tours * 10 + cible;
      const decalage = phase.trace >= 1 ? total : Math.round(total * phase.trace * 100) / 100;
      const roues: JSX.Element[] = [];
      for (let k = 0; k < total + 1; k++) {
        roues.push(
          <text key={k} data-role="roue" x={0} y={(k * ligne).toFixed(1)} textAnchor="middle" fontFamily={PILE_CSS} fontWeight={800} fontSize={taille.toFixed(1)} fill={couleur} style={{ fontVariantNumeric: "tabular-nums" }}>
            {k % 10}
          </text>,
        );
      }
      colonnes.push(
        <g key={i} data-role="colonne" data-cible={cible} data-decalage={decalage} transform={`translate(${cx.toFixed(1)} ${base})`}>
          <clipPath id={`rouleau-${idInstance}-${i}`}>
            <rect x={(-largeur / 2).toFixed(1)} y={(-taille * 0.82).toFixed(1)} width={largeur.toFixed(1)} height={ligne.toFixed(1)} />
          </clipPath>
          <g clipPath={`url(#rouleau-${idInstance}-${i})`}>
            <g transform={`translate(0 ${(-decalage * ligne).toFixed(2)})`}>{roues}</g>
          </g>
        </g>,
      );
    });
    return (
      <svg viewBox={`0 0 ${L} ${H}`} width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <g opacity={phase.opacite} role="img" aria-label={complet}>
          {colonnes}
        </g>
      </svg>
    );
  },
};

/** Données de planche (entrées valides), lues plus tard par N-08c. */
export const EXEMPLES_ROULEAU: readonly ParametresRouleau[] = [
  { valeur: 20, suffixe: "min" },
  { valeur: 98, prefixe: "+", suffixe: "%" },
  { valeur: 1250 },
  { valeur: 4.5, decimales: 1 },
];
