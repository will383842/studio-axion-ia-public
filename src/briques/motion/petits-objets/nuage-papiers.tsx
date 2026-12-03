/**
 * PETITS OBJETS — nuage de papiers découpés (fiche 25 du plan des effets V4, porte fermée). PUR, non inscrit hors
 * de `plan-scenes/briques/objets-inscrits.ts` : aucun appel, aucune horloge, aucun `Math.random`.
 * Trois à sept papiers à bord déchiré, posés par la graine (`bordDechire`, `aleaGraine`) ; même graine = même nuage.
 * Aucun texte, aucun chiffre : c'est un décor de papier. Imports relatifs seulement (dossier lu par le rendu).
 */
import type { JSX } from "react";
import { CHARTE_AXION } from "../../jetons-motion";
import type { DefinitionObjet } from "./contrat";
import { aleaGraine } from "./graine";
import { bordDechire, COULEURS_PAPIER } from "./papier-decoupe";
import { phaseObjet } from "./progres";
import { couleurDuTon } from "./tons";

export interface ParametresNuagePapiers {
  /** 3 à 7 papiers. */
  papiers: number;
}

const L = 1000;
const H = 700;
const TOILE = { largeur: L, hauteur: H } as const;
const DUREE = { min: 1, max: 4 } as const;
export const PAPIERS_MIN = 3;
export const PAPIERS_MAX = 7;
/** Nombre de points du bord déchiré de chaque papier. */
const POINTS_BORD = 10;

function valider(p: unknown): ParametresNuagePapiers | null {
  try {
    if (typeof p !== "object" || p === null || Array.isArray(p)) return null;
    const cles = Object.keys(p);
    if (cles.length !== 1 || cles[0] !== "papiers") return null;
    const n = (p as Record<string, unknown>).papiers;
    if (typeof n !== "number" || !Number.isInteger(n) || n < PAPIERS_MIN || n > PAPIERS_MAX) return null;
    return { papiers: n };
  } catch {
    return null;
  }
}

const f = (n: number): string => n.toFixed(1);
const borne01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** Contour d'un papier : trois bords droits, le bas déchiré (décalages en % de la largeur). */
function contour(x0: number, y0: number, largeur: number, hauteur: number, bord: readonly number[]): string {
  const x1 = x0 + largeur;
  const y1 = y0 + hauteur;
  const points = [`M ${f(x0)} ${f(y0)}`, `L ${f(x1)} ${f(y0)}`];
  for (let i = 0; i < bord.length; i += 1) {
    const k = bord.length > 1 ? i / (bord.length - 1) : 0;
    points.push(`L ${f(x1 - largeur * k)} ${f(y1 + ((bord[i] ?? 0) / 100) * largeur)}`);
  }
  points.push("Z");
  return points.join(" ");
}

export const OBJET_NUAGE_PAPIERS: DefinitionObjet<ParametresNuagePapiers> = {
  id: "objet-nuage-papiers",
  famille: "marque",
  capacite: "objet.marque",
  valider,
  toile: TOILE,
  dureeSec: DUREE,
  donnees: "aucune",
  Rendu(pr): JSX.Element {
    const { image, dureeImages, fond, parametres, graine } = pr;
    const ton = pr.ton ?? "neutre";
    const phase = phaseObjet(image, dureeImages);
    const trait = couleurDuTon(ton, fond);
    const papiers: JSX.Element[] = [];
    for (let i = 0; i < parametres.papiers; i += 1) {
      const base = i * 7;
      const largeur = L * (0.2 + aleaGraine(graine, base + 1) * 0.08);
      const hauteur = H * (0.14 + aleaGraine(graine, base + 2) * 0.08);
      const cx = L * (0.2 + aleaGraine(graine, base + 3) * 0.6);
      const cy = H * (0.2 + aleaGraine(graine, base + 4) * 0.6);
      const angle = (aleaGraine(graine, base + 5) * 2 - 1) * 8;
      const avance = borne01((phase.trace - i * 0.07) / 0.6);
      const couleur = COULEURS_PAPIER[Math.floor(aleaGraine(graine, base + 6) * COULEURS_PAPIER.length) % COULEURS_PAPIER.length] ?? CHARTE_AXION.ivoire;
      const d = contour(cx - largeur / 2, cy - hauteur / 2, largeur, hauteur, bordDechire(graine + i * 31, POINTS_BORD));
      const ruban = { x: cx - largeur * 0.09, y: cy - hauteur / 2 - 6, largeur: largeur * 0.18, hauteur: 12 };
      papiers.push(
        <g key={i} opacity={borne01(avance * phase.opacite)} transform={`translate(0 ${f((1 - avance) * 24)}) rotate(${f(angle)} ${f(cx)} ${f(cy)})`}>
          <path d={d} fill={couleur} fillOpacity={0.94} stroke={trait} strokeWidth={3} strokeLinejoin="round" />
          <rect x={f(ruban.x)} y={f(ruban.y)} width={f(ruban.largeur)} height={f(ruban.hauteur)} fill={CHARTE_AXION.ivoire} opacity={0.7} transform={`rotate(${f(-angle)} ${f(cx)} ${f(cy)})`} />
        </g>,
      );
    }
    return (
      <svg viewBox={`0 0 ${L} ${H}`} width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {papiers}
      </svg>
    );
  },
};

/** Données de planche (entrées valides), lues plus tard par C9-39 / C9-40. */
export const EXEMPLES_NUAGE_PAPIERS: readonly ParametresNuagePapiers[] = [{ papiers: 3 }, { papiers: 5 }, { papiers: 7 }];
