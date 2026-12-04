/**
 * PETITS OBJETS — anneau (ou camembert) de part (N-08a) : « 30 % » dessiné en arc. Pièce pure, NON inscrite (rien ne l'importe).
 * L'arc monte de 0 à la part pendant l'entrée ; le chiffre affiché est la valeur reçue, écrite comme `gros-chiffre.tsx`, jamais
 * arrondie ni animée. Aucun nombre n'est fabriqué ici (`donnees: "nombres-dits"`). Part en ton `accent`, reste en ton `neutre`.
 * CORRECTIONS-PLANCHES-V4 (défauts 3 et 4) : la figure occupe le HAUT de la toile, le chiffre et son libellé sont POSÉS SOUS
 * elle — ils ne chevauchent donc ni le trait de l'anneau, ni la tête de la silhouette témoin des planches (zone du visage :
 * 14 à 56 % de la case). Le libellé ne descend jamais sous le plancher lisible (32 px sur 1080 de large).
 * PLANCHES-DEFAUTS-TENDANCES-V3 (défaut 3) : l'anneau est tracé d'un seul arc (`cheminArc`), dont l'extrémité est un
 * point exact de la toile — le motif de tirets d'avant y laissait un petit cran (9 h pour « 3 sur 4 »).
 * Imports relatifs seulement (dossier lu par le rendu).
 */
import type { JSX } from "react";
import { PILE_CSS } from "../../charte/axion-2026";
import { TAILLE_TEXTE_OBJET_MIN } from "../jetons";
import type { DefinitionObjet } from "./contrat";
import { ecrireNombreFr } from "./gros-chiffre";
import { phaseObjet } from "./progres";
import { couleurDuTon } from "./tons";
import { largeurMot } from "../../sous-titres/mesure";

export interface ParametresAnneauDonnees {
  valeur: number;
  /** Défaut 100. */
  total?: number;
  /** Trois mots au plus, sans chiffre. */
  libelle?: string;
  forme?: "anneau" | "camembert";
}

const L = 1000;
const H = 1000;
const TOILE = { largeur: L, hauteur: H } as const;
const DUREE = { min: 1, max: 4 } as const;
const TOTAL_DEFAUT = 100;
const VALEUR_MAX = 1e12;
const DECIMALES_MAX = 2;
const MOTS_LIBELLE_MAX = 3;
const LONGUEUR_LIBELLE_MAX = 24;
/** Figure posée dans le HAUT de la toile : son bord bas (330 + 200 + 26 = 556) reste au-dessus du chiffre. */
const ANNEAU = { cx: 500, cy: 330, r: 200, epaisseur: 52 } as const;
const DISQUE = { cx: 500, cy: 330, r: 170 } as const;
const TAILLE_CHIFFRE_MAX = 150;
const LARGEUR_CHIFFRE = 330;
/** Défaut 3 : le libellé ne descend jamais sous le plancher lisible (50 unités × 0,653 = 32,6 px sur 1080 de large). */
const TAILLE_LIBELLE = TAILLE_TEXTE_OBJET_MIN;
/**
 * FINITIONS-PLANCHES-V4 (défaut 3) : le « % » est écrit SUR LA MÊME LIGNE que le nombre, juste après lui (écart de
 * 6 unités), au lieu d'être rejeté sur une ligne séparée. Sa taille reste celle du plancher (50 unités = 54 px sur
 * une planche de 1080 de large), donc au moins 32 px.
 */
const TAILLE_UNITE = TAILLE_TEXTE_OBJET_MIN;
const ECART_UNITE = 6;
/** Lignes de texte SOUS la figure (bord bas 556) : chiffre (et « % » sur la même ligne), puis le libellé. */
const Y_CHIFFRE = 700;
const Y_LIBELLE_SANS_UNITE = 790;
const Y_LIBELLE = 850;
const OPACITE_RESTE = 0.25;
/**
 * Défaut 3 : à partir de ce seuil, l'arc fait le tour complet. Ses deux extrémités se confondraient alors au centième
 * près (`cheminArc` les écrit à deux décimales) et la spec SVG omet l'arc — l'anneau disparaîtrait le temps d'une image.
 */
const ARC_TOUR_COMPLET = 360 - 0.005;

const decimalesOk = (v: number): boolean => {
  for (let d = 0; d <= DECIMALES_MAX; d++) if (Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-9) return true;
  return false;
};
const decimalesDe = (v: number): number => {
  for (let d = 0; d <= DECIMALES_MAX; d++) if (Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-9) return d;
  return 0;
};

function valider(p: unknown): ParametresAnneauDonnees | null {
  try {
    if (typeof p !== "object" || p === null) return null;
    const r = p as Record<string, unknown>;
    const v = r.valeur;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v >= VALEUR_MAX || !decimalesOk(v)) return null;
    let total = TOTAL_DEFAUT;
    if (r.total !== undefined) {
      const t = r.total;
      if (typeof t !== "number" || !Number.isFinite(t) || t <= 0 || t >= VALEUR_MAX || !decimalesOk(t)) return null;
      total = t;
    }
    if (v > total) return null;
    const sortie: ParametresAnneauDonnees = { valeur: v };
    if (r.total !== undefined) sortie.total = total;
    if (r.libelle !== undefined) {
      if (typeof r.libelle !== "string") return null;
      const m = r.libelle.trim();
      if (m === "" || m.length > LONGUEUR_LIBELLE_MAX || /\d/.test(m) || m.split(/\s+/).length > MOTS_LIBELLE_MAX) return null;
      sortie.libelle = m;
    }
    if (r.forme !== undefined) {
      if (r.forme !== "anneau" && r.forme !== "camembert") return null;
      sortie.forme = r.forme;
    }
    return sortie;
  } catch {
    return null;
  }
}

/** Angle final de la part, en degrés. Pur. */
export function angleDePart(valeur: number, total: number = TOTAL_DEFAUT): number {
  return total > 0 ? (valeur / total) * 360 : 0;
}

/**
 * PLANCHES-DEFAUTS-TENDANCES-V3 (défaut 3) : l'anneau est UN arc, tracé d'un seul `A` — son extrémité est un point
 * EXACT de la toile (9 h pour 270°, soit cx − r, cy). Le motif de tirets d'avant (`pathLength` + `strokeDasharray`)
 * arrêtait le tiret au millième de degré près ; sur « 3 sur 4 », cette fin tombait juste sur une jonction du cercle et
 * y laissait un petit cran, visible selon l'échelle de la planche (9:16, 4:5).
 */
function cheminArc(cx: number, cy: number, r: number, angle: number): string {
  const a = ((angle - 90) * Math.PI) / 180;
  const x = cx + r * Math.cos(a);
  const y = cy + r * Math.sin(a);
  return `M ${cx} ${cy - r} A ${r} ${r} 0 ${angle > 180 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}`;
}

/** Secteur plein de 0 à `angle` degrés (départ en haut, sens horaire). */
function cheminSecteur(cx: number, cy: number, r: number, angle: number): string {
  const a = ((angle - 90) * Math.PI) / 180;
  const x = cx + r * Math.cos(a);
  const y = cy + r * Math.sin(a);
  return `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 ${angle > 180 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
}

export const OBJET_ANNEAU_DONNEES: DefinitionObjet<ParametresAnneauDonnees> = {
  id: "objet-anneau-donnees",
  famille: "chiffre",
  capacite: "objet.chiffre",
  valider,
  toile: TOILE,
  dureeSec: DUREE,
  donnees: "nombres-dits",
  Rendu(pr): JSX.Element {
    const { image, dureeImages, fond, parametres } = pr;
    const phase = phaseObjet(image, dureeImages);
    const total = parametres.total ?? TOTAL_DEFAUT;
    const forme = parametres.forme ?? "anneau";
    const angle = Math.min(360, angleDePart(parametres.valeur, total) * phase.trace);
    const cPart = couleurDuTon("accent", fond);
    const cReste = couleurDuTon("neutre", fond);
    const texte = ecrireNombreFr(parametres.valeur, decimalesDe(parametres.valeur));
    const taille = Math.min(TAILLE_CHIFFRE_MAX, LARGEUR_CHIFFRE / (texte.length * 0.62));
    const anneau = forme === "anneau";
    const avecUnite = total === TOTAL_DEFAUT;
    const yLibelle = avecUnite ? Y_LIBELLE : Y_LIBELLE_SANS_UNITE;
    // Défaut 3 : le nombre et son « % » forment UN groupe centré, séparés de `ECART_UNITE` seulement.
    const largeurChiffre = largeurMot(texte, "Manrope ExtraBold", taille);
    const largeurUnite = largeurMot("%", "Manrope SemiBold", TAILLE_UNITE);
    const xChiffre = avecUnite ? (L - (largeurChiffre + ECART_UNITE + largeurUnite)) / 2 : 500;
    const xUnite = xChiffre + largeurChiffre + ECART_UNITE;
    return (
      <svg viewBox={`0 0 ${L} ${H}`} width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <g opacity={phase.opacite}>
          {anneau ? (
            <>
              <circle data-role="reste" cx={ANNEAU.cx} cy={ANNEAU.cy} r={ANNEAU.r} fill="none" stroke={cReste} strokeWidth={ANNEAU.epaisseur} opacity={OPACITE_RESTE} />
              {angle >= ARC_TOUR_COMPLET ? (
                <circle data-role="part" data-angle={angle.toFixed(2)} cx={ANNEAU.cx} cy={ANNEAU.cy} r={ANNEAU.r} fill="none" stroke={cPart} strokeWidth={ANNEAU.epaisseur} />
              ) : (
                <path
                  data-role="part"
                  data-angle={angle.toFixed(2)}
                  d={angle > 0 ? cheminArc(ANNEAU.cx, ANNEAU.cy, ANNEAU.r, angle) : "M 0 0"}
                  fill="none"
                  stroke={angle > 0 ? cPart : "none"}
                  strokeWidth={ANNEAU.epaisseur}
                />
              )}
            </>
          ) : (
            <>
              <circle data-role="reste" cx={DISQUE.cx} cy={DISQUE.cy} r={DISQUE.r} fill={cReste} opacity={OPACITE_RESTE} />
              {angle >= 360 ? (
                <circle data-role="part" data-angle={angle.toFixed(2)} cx={DISQUE.cx} cy={DISQUE.cy} r={DISQUE.r} fill={cPart} />
              ) : (
                <path data-role="part" data-angle={angle.toFixed(2)} d={angle > 0 ? cheminSecteur(DISQUE.cx, DISQUE.cy, DISQUE.r, angle) : "M 0 0"} fill={angle > 0 ? cPart : "none"} />
              )}
            </>
          )}
          <text data-role="chiffre" x={xChiffre.toFixed(1)} y={Y_CHIFFRE} textAnchor={avecUnite ? "start" : "middle"} fontFamily={PILE_CSS} fontWeight={800} fontSize={taille.toFixed(1)} fill={cReste}>
            {texte}
          </text>
          {avecUnite ? (
            <text data-role="unite" x={xUnite.toFixed(1)} y={Y_CHIFFRE} textAnchor="start" fontFamily={PILE_CSS} fontWeight={600} fontSize={TAILLE_UNITE} fill={cReste}>
              %
            </text>
          ) : null}
          {parametres.libelle ? (
            <text data-role="libelle" x={500} y={yLibelle} textAnchor="middle" fontFamily={PILE_CSS} fontWeight={600} fontSize={TAILLE_LIBELLE} fill={cReste}>
              {parametres.libelle}
            </text>
          ) : null}
        </g>
      </svg>
    );
  },
};

/** Données de planche (entrées valides), lues plus tard par la planche (N-08c). */
export const EXEMPLES_ANNEAU: readonly ParametresAnneauDonnees[] = [
  { valeur: 30, libelle: "des visiteurs" },
  { valeur: 12.5, forme: "camembert" },
  { valeur: 3, total: 4, libelle: "sur quatre" },
];
