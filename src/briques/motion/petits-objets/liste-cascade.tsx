/**
 * PETITS OBJETS — liste qui se construit et liste en cascade (fiche 20 des effets V4, #15 / #20).
 * Pièce pure, NON inscrite (rien ne l'importe). Deux à cinq lignes de quatre mots au plus, en Manrope.
 * « construite » : chaque ligne entre au début du mot qui la dit (ou à répartition égale), et la ligne choisie
 * se marque d'une coche à la fin. « cascade » : sans instants de mots, la descente est décalée de 3 images par ligne.
 * Disposition : une colonne ; en toile 16:9 et dès quatre lignes, deux colonnes (`dispositionListe`, pure et testée).
 * Aucun filtre, aucune couleur libre : des tons. Imports relatifs seulement (dossier lu par le rendu).
 */
import type { JSX } from "react";
import { GRAISSES, PILE_CSS } from "../../charte/axion-2026";
import { FPS_AXION, msEnImages } from "../../jetons-motion";
import { MOTS_MAX, type DefinitionObjet, type ProprietesObjet } from "./contrat";
import { IMAGES_ENTREE, IMAGES_SORTIE, phaseObjet } from "./progres";
import { couleurDuTon } from "./tons";
import { TraceSvg } from "./TraceSvg";

export type ModeListeCascade = "construite" | "cascade";

export interface ParametresListeCascade {
  /** 2 à 5 lignes, chacune de 4 mots au plus. */
  lignes: string[];
  mode: ModeListeCascade;
  /** Indice (à partir de 0) de la ligne cochée à la fin, en mode « construite ». */
  choisie?: number;
  /** Début du mot qui dit chaque ligne, en ms depuis le début de l'objet ; absent = répartition égale. */
  instantsMs?: number[];
}

/** Toile de dessin : 16:9, pour que quatre ou cinq lignes passent en deux colonnes. */
const L = 1600;
const H = 900;
const TOILE = { largeur: L, hauteur: H } as const;
/** Une seconde suffit à une liste courte ; quatre secondes au plus, comme le contrat des objets. */
const DUREE = { min: 1, max: 4 } as const;

export const LIGNES_MIN = 2;
export const LIGNES_MAX = 5;
/** Décalage de la descente en mode « cascade », en images. */
export const DECALAGE_CASCADE = 3;

/* Mise en page, en fractions de la toile (0..1). */
const MARGE_X = 0.12;
const LARGEUR_UTILE = 0.76;
const ECART = 0.03;
const ECART_COLONNES = 0.04;
const HAUTEUR_TOTALE_CIBLE = 0.72;
const HAUTEUR_LIGNE_MAX = 0.16;
const HAUTEUR_TOTALE_CIBLE_2_COLONNES = 0.6;
const HAUTEUR_LIGNE_MAX_2_COLONNES = 0.2;

export interface ToileListe {
  largeur: number;
  hauteur: number;
}

/** Boîte d'une ligne, en fractions de la toile (origine : coin haut gauche). */
export interface BoiteLigne {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

export interface DispositionListe {
  colonnes: 1 | 2;
  /** Une boîte par ligne, dans l'ordre des lignes (remplissage colonne par colonne). */
  boites: BoiteLigne[];
  /** Boîte englobante de toute la liste. */
  cadre: BoiteLigne;
  /** Surface du cadre, en fraction de la toile (0..1). */
  surface: number;
  ligneHauteur: number;
  ecart: number;
  ecartColonnes: number;
}

const f = (n: number): string => n.toFixed(1);
const borne01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const nbMots = (t: string): number => t.trim().split(/\s+/).filter(Boolean).length;

/** Vrai si la toile est au format 16:9 (à 2 % près, pour 1920×1080 comme pour 1600×900). */
function estSeizeNeuf(toile: ToileListe): boolean {
  const largeur = Number.isFinite(toile.largeur) ? toile.largeur : 0;
  const hauteur = Number.isFinite(toile.hauteur) ? toile.hauteur : 0;
  if (largeur <= 0 || hauteur <= 0) return false;
  return Math.abs(largeur / hauteur - 16 / 9) <= 0.02;
}

/**
 * Disposition pure de `n` lignes dans `toile` : colonne par défaut ; deux colonnes seulement en 16:9 et dès
 * quatre lignes. Les boîtes sont dans l'ordre des lignes et restent dans la toile ; la surface du cadre ne
 * dépasse jamais 0,6 de la toile (la plus haute liste, cinq lignes en colonne, vaut 0,76 × 0,72 = 0,5472).
 */
export function dispositionListe(n: number, toile: ToileListe): DispositionListe {
  const compte = Number.isFinite(n) ? Math.max(0, Math.min(LIGNES_MAX, Math.floor(n))) : 0;
  const colonnes: 1 | 2 = compte >= 4 && estSeizeNeuf(toile) ? 2 : 1;
  const ecart = ECART;
  const ecartColonnes = colonnes === 1 ? 0 : ECART_COLONNES;
  const largeurColonne = colonnes === 1 ? LARGEUR_UTILE : (LARGEUR_UTILE - ECART_COLONNES) / 2;
  const parColonne = colonnes === 1 ? compte : Math.ceil(compte / 2);
  if (parColonne === 0) {
    return { colonnes, boites: [], cadre: { x: MARGE_X, y: 0.5, largeur: 0, hauteur: 0 }, surface: 0, ligneHauteur: 0, ecart, ecartColonnes };
  }
  const cible = colonnes === 1 ? HAUTEUR_TOTALE_CIBLE : HAUTEUR_TOTALE_CIBLE_2_COLONNES;
  const plafond = colonnes === 1 ? HAUTEUR_LIGNE_MAX : HAUTEUR_LIGNE_MAX_2_COLONNES;
  const ligneHauteur = Math.min(plafond, (cible - (parColonne - 1) * ecart) / parColonne);
  const hauteurBloc = parColonne * ligneHauteur + (parColonne - 1) * ecart;
  const y0 = (1 - hauteurBloc) / 2;
  const boites: BoiteLigne[] = Array.from({ length: compte }, (_, i) => {
    const colonne = colonnes === 1 ? 0 : Math.floor(i / parColonne);
    const rang = colonnes === 1 ? i : i % parColonne;
    return {
      x: MARGE_X + colonne * (largeurColonne + ecartColonnes),
      y: y0 + rang * (ligneHauteur + ecart),
      largeur: largeurColonne,
      hauteur: ligneHauteur,
    };
  });
  const cadre: BoiteLigne = { x: MARGE_X, y: y0, largeur: LARGEUR_UTILE, hauteur: hauteurBloc };
  return { colonnes, boites, cadre, surface: cadre.largeur * cadre.hauteur, ligneHauteur, ecart, ecartColonnes };
}

/**
 * Images d'entrée de chaque ligne. Les instants de mots, quand ils sont fournis, commandent dans les deux modes.
 * Sans instants : répartition égale avant la sortie en mode « construite », descente à 3 images d'écart en « cascade ».
 */
export function instantsLignes(p: ParametresListeCascade, dureeImages: number, fps: number): number[] {
  const n = p.lignes.length;
  const cadence = Number.isFinite(fps) && fps > 0 ? fps : FPS_AXION;
  if (p.instantsMs && p.instantsMs.length === n) return p.instantsMs.map((ms) => msEnImages(ms, cadence));
  if (p.mode === "cascade") return Array.from({ length: n }, (_, i) => i * DECALAGE_CASCADE);
  const duree = Number.isFinite(dureeImages) ? Math.max(0, dureeImages) : 0;
  const fenetre = Math.max(0, duree - IMAGES_SORTIE - IMAGES_ENTREE);
  const ecart = fenetre / Math.max(1, n);
  return Array.from({ length: n }, (_, i) => Math.round(i * ecart));
}

function valider(p: unknown): ParametresListeCascade | null {
  try {
    if (typeof p !== "object" || p === null) return null;
    const r = p as Record<string, unknown>;
    if (!Array.isArray(r.lignes) || r.lignes.length < LIGNES_MIN || r.lignes.length > LIGNES_MAX) return null;
    const lignes: string[] = [];
    for (const ligne of r.lignes) {
      if (typeof ligne !== "string") return null;
      const texte = ligne.trim();
      if (texte === "" || nbMots(texte) > MOTS_MAX) return null;
      lignes.push(texte);
    }
    const mode = r.mode;
    if (mode !== "construite" && mode !== "cascade") return null;
    const n = lignes.length;
    const sortie: ParametresListeCascade = { lignes, mode };
    if (r.choisie !== undefined) {
      if (typeof r.choisie !== "number" || !Number.isInteger(r.choisie) || r.choisie < 0 || r.choisie >= n) return null;
      sortie.choisie = r.choisie;
    }
    if (r.instantsMs !== undefined) {
      if (!Array.isArray(r.instantsMs) || r.instantsMs.length !== n) return null;
      const instants: number[] = [];
      for (const ms of r.instantsMs) {
        if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return null;
        instants.push(ms);
      }
      // L'ordre d'entrée est celui des lignes : les instants ne reculent jamais.
      for (let i = 1; i < instants.length; i++) if (instants[i]! < instants[i - 1]!) return null;
      sortie.instantsMs = instants;
    }
    return sortie;
  } catch {
    return null;
  }
}

/** Cercle tracé d'un seul trait (pastille de chaque ligne). */
function cheminCercle(cx: number, cy: number, r: number): string {
  return `M ${f(cx - r)} ${f(cy)} A ${f(r)} ${f(r)} 0 1 1 ${f(cx + r)} ${f(cy)} A ${f(r)} ${f(r)} 0 1 1 ${f(cx - r)} ${f(cy)}`;
}

/** Coche de la ligne choisie, dessinée dans sa pastille. */
function cheminCoche(cx: number, cy: number, r: number): string {
  return `M ${f(cx - r * 0.5)} ${f(cy)} L ${f(cx - r * 0.12)} ${f(cy + r * 0.38)} L ${f(cx + r * 0.55)} ${f(cy - r * 0.4)}`;
}

function TexteLigne({ texte, x, y, taille, fond }: { texte: string; x: number; y: number; taille: number; fond: ProprietesObjet<unknown>["fond"] }): JSX.Element {
  return (
    <text x={f(x)} y={f(y)} dominantBaseline="central" fontFamily={PILE_CSS} fontWeight={GRAISSES.appui} fontSize={f(taille)} fill={couleurDuTon("neutre", fond)}>
      {texte}
    </text>
  );
}

function ListeCascade(pr: ProprietesObjet<ParametresListeCascade>): JSX.Element {
  const { image, fps, dureeImages, fond, parametres } = pr;
  const tonDemande = pr.ton ?? "neutre";
  const { lignes, mode } = parametres;
  const disposition = dispositionListe(lignes.length, TOILE);
  const entrees = instantsLignes(parametres, dureeImages, fps);
  const phase = phaseObjet(image, dureeImages);
  const derniereEntree = entrees.reduce((a, e) => Math.max(a, e), 0);
  const finUtile = Math.max(0, dureeImages - IMAGES_SORTIE - IMAGES_ENTREE);
  const debutCoche = Math.min(Math.max(0, dureeImages - 1), Math.max(finUtile, derniereEntree));
  const coche = mode === "construite" && parametres.choisie !== undefined ? parametres.choisie : -1;
  const tc = phaseObjet(image - debutCoche, dureeImages).trace;
  return (
    <svg
      viewBox={`0 0 ${L} ${H}`}
      width="100%"
      height="100%"
      style={{ position: "absolute", inset: 0, overflow: "visible" }}
      data-mode={mode}
      data-colonnes={disposition.colonnes}
      data-surface={disposition.surface.toFixed(4)}
    >
      <g opacity={phase.opacite}>
        {disposition.boites.map((boite, i) => {
          const texte = lignes[i]!;
          const entree = entrees[i] ?? 0;
          const t = phaseObjet(image - entree, dureeImages).trace;
          const bx = boite.x * L;
          const by = boite.y * H;
          const bw = boite.largeur * L;
          const bh = boite.hauteur * H;
          const rayon = Math.min(bh * 0.24, 28);
          const cx = bx + rayon + 6;
          const cy = by + bh / 2;
          const xTexte = cx + rayon + 20;
          const dispoTexte = Math.max(0, bx + bw - xTexte - 4);
          const taille = Math.max(12, Math.min(bh * 0.38, dispoTexte / Math.max(1, texte.length) / 0.58));
          const colonne = disposition.colonnes === 1 ? 0 : Math.floor(i / Math.ceil(lignes.length / 2));
          const descente = mode === "cascade" ? (1 - borne01(t)) * bh * 0.8 : 0;
          const tonLigne = i === coche ? "accent" : tonDemande;
          return (
            <g
              key={i}
              data-ligne={i}
              data-entree={entree}
              data-colonne={colonne}
              data-x={f(bx)}
              data-y={f(by)}
              data-l={f(bw)}
              data-h={f(bh)}
              opacity={t}
              transform={mode === "cascade" ? `translate(0 ${f(-descente)})` : undefined}
            >
              <TraceSvg d={cheminCercle(cx, cy, rayon)} t={t} ton={tonLigne} fond={fond} epaisseur={5} />
              {i === coche ? (
                <g data-coche={i}>
                  <TraceSvg d={cheminCoche(cx, cy, rayon)} t={tc} ton="valide" fond={fond} epaisseur={8} />
                </g>
              ) : null}
              <TexteLigne texte={texte} x={xTexte} y={cy} taille={taille} fond={fond} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

export const OBJET_LISTE_CASCADE: DefinitionObjet<ParametresListeCascade> = {
  id: "objet-liste-cascade",
  famille: "etiquette",
  capacite: "objet.cartes",
  valider,
  toile: TOILE,
  dureeSec: DUREE,
  donnees: "mots-dits",
  Rendu: ListeCascade,
};

/** Données de planche (entrées valides), pour les essais visuels. */
export const EXEMPLES_LISTE_CASCADE: readonly ParametresListeCascade[] = [
  { lignes: ["Premier point", "Deuxième point"], mode: "construite" },
  { lignes: ["Un", "Deux", "Trois"], mode: "construite", choisie: 1, instantsMs: [0, 600, 1200] },
  { lignes: ["Un", "Deux", "Trois", "Quatre"], mode: "cascade" },
  { lignes: ["Un", "Deux", "Trois", "Quatre", "Cinq"], mode: "cascade" },
];
