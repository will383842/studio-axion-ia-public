/**
 * PETITS OBJETS — nuage de papiers (effet « nuage-papiers » du plan des effets V4, fiche 25).
 * Pièce PURE, NON branchée : rien ne l'importe hors `plan-scenes/briques/objets-inscrits.ts` (porte fermée).
 * Des feuilles de papier déchirées, posées en nuage, qui apparaissent une à une au fil de l'objet.
 * Les bords viennent de `papier-decoupe` (bord déchiré borné, graine pure) ; aucune image, aucun filtre,
 * aucun hasard non graîné. Imports relatifs seulement (dossier lu par le rendu).
 */
import type { JSX } from "react";
import { CHARTE_AXION, type FondAxion } from "../../jetons-motion";
import type { DefinitionObjet, ProprietesObjet } from "./contrat";
import { aleaGraine } from "./graine";
import { bordDechire, COULEURS_PAPIER } from "./papier-decoupe";
import { IMAGES_ENTREE, phaseObjet } from "./progres";
import { couleurDuTon } from "./tons";

export interface ParametresNuagePapiers {
  /** Nombre de feuilles (3 à 8), réparti en nuage. Absent : 5. */
  nombre?: number;
}

export const NOMBRE_MIN = 3;
export const NOMBRE_MAX = 8;
export const NOMBRE_DEFAUT = 5;

const L = 1000;
const H = 1000;
const TOILE = { largeur: L, hauteur: H } as const;
const DUREE = { min: 1, max: 3 } as const;

/** Nombre de points du bord déchiré de chaque feuille. */
const POINTS_BORD = 12;
/** Épaisseur du trait de contour, en px de la toile. */
const EPAISSEUR_CONTOUR = 3;
/** Décalage d'apparition entre deux feuilles, en images. */
const DECALAGE_FEUILLE = 2;

const borne = (n: number, min: number, max: number): number => (Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : min);

function valider(p: unknown): ParametresNuagePapiers | null {
  try {
    if (typeof p !== "object" || p === null || Array.isArray(p)) return null;
    const nombre = (p as Record<string, unknown>).nombre;
    if (nombre === undefined) return {};
    if (typeof nombre !== "number" || !Number.isInteger(nombre) || nombre < NOMBRE_MIN || nombre > NOMBRE_MAX) return null;
    return { nombre };
  } catch {
    return null;
  }
}

/** Teintes de papier visibles sur le fond : l'ivoire disparaît sur ivoire, les trois teintes tiennent sur noir. */
function couleursSurFond(fond: FondAxion): readonly string[] {
  if (fond !== "ivoire") return COULEURS_PAPIER;
  const ivoire = CHARTE_AXION.ivoire.toLowerCase();
  const visibles = COULEURS_PAPIER.filter((c) => c.toLowerCase() !== ivoire);
  return visibles.length > 0 ? visibles : COULEURS_PAPIER;
}

interface Feuille {
  points: string;
  couleur: string;
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
  angle: number;
  entree: number;
}

/** Une feuille déchirée : deux bords irréguliers (haut et bas), côtés droits ; placement et teinte tirés de la graine. */
function feuille(graine: number, i: number, couleurs: readonly string[]): Feuille {
  const g = (graine + i * 7919) >>> 0;
  const largeur = 170 + aleaGraine(g, 1) * 130;
  const hauteur = largeur * (0.6 + aleaGraine(g, 2) * 0.25);
  const x = 150 + aleaGraine(g, 3) * (L - 300 - largeur);
  const y = 150 + aleaGraine(g, 4) * (H - 300 - hauteur);
  const angle = -20 + aleaGraine(g, 5) * 40;
  const couleur = couleurs[Math.floor(aleaGraine(g, 6) * couleurs.length) % couleurs.length] ?? couleurs[0]!;
  const haut = bordDechire(g, POINTS_BORD).map((d, k) => {
    const px = (k / (POINTS_BORD - 1)) * largeur;
    const py = (d / 100) * largeur;
    return `${px.toFixed(1)},${py.toFixed(1)}`;
  });
  const bas = bordDechire(g + 1, POINTS_BORD).map((d, k) => {
    const px = largeur - (k / (POINTS_BORD - 1)) * largeur;
    const py = hauteur + (d / 100) * largeur;
    return `${px.toFixed(1)},${py.toFixed(1)}`;
  });
  return { points: [...haut, ...bas].join(" "), couleur, x, y, largeur, hauteur, angle, entree: i * DECALAGE_FEUILLE };
}

function NuagePapiers(pr: ProprietesObjet<ParametresNuagePapiers>): JSX.Element {
  const { image, dureeImages, fond, graine } = pr;
  const parametres = pr.parametres as ParametresNuagePapiers | null;
  const vide = <svg viewBox={`0 0 ${L} ${H}`} width="100%" height="100%" aria-hidden="true" />;
  if (!parametres || typeof parametres !== "object") return vide;
  const nombre = borne(parametres.nombre ?? NOMBRE_DEFAUT, NOMBRE_MIN, NOMBRE_MAX);
  const couleurs = couleursSurFond(fond);
  const encre = couleurDuTon("neutre", fond);
  const phase = phaseObjet(image, dureeImages);
  const feuilles = Array.from({ length: nombre }, (_, i) => feuille(graine, i, couleurs));
  return (
    <svg viewBox={`0 0 ${L} ${H}`} width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }} aria-hidden="true">
      <g opacity={phase.opacite}>
        {feuilles.map((f, i) => {
          const t = phaseObjet(image - Math.min(f.entree, Math.max(0, IMAGES_ENTREE - 1)), dureeImages).trace;
          const echelle = 0.86 + 0.14 * t;
          return (
            <g
              key={i}
              data-feuille={i}
              opacity={t}
              transform={`translate(${f.x.toFixed(1)} ${f.y.toFixed(1)}) rotate(${f.angle.toFixed(1)}) scale(${echelle.toFixed(3)}) translate(${(-f.largeur / 2).toFixed(1)} ${(-f.hauteur / 2).toFixed(1)})`}
            >
              <polygon points={f.points} fill={f.couleur} stroke={encre} strokeWidth={EPAISSEUR_CONTOUR} strokeLinejoin="round" />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

export const OBJET_NUAGE_PAPIERS: DefinitionObjet<ParametresNuagePapiers> = {
  id: "objet-nuage-papiers",
  famille: "manuscrit",
  capacite: "objet.manuscrit",
  valider,
  toile: TOILE,
  dureeSec: DUREE,
  donnees: "aucune",
  Rendu: NuagePapiers,
};

/** Données de planche : entrées valides (défaut et nuage plein). */
export const EXEMPLES_NUAGE_PAPIERS: readonly ParametresNuagePapiers[] = Object.freeze([{ nombre: 5 }, { nombre: NOMBRE_MAX }, {}]);
