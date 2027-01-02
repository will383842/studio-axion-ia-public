import React from "react";
/**
 * D-16b · LA SCÈNE INVENTÉE (lot 7, éteint) : des mots dits, des icônes et des cases décrits par D-16, sur une seule carte
 * ivoire en zone haute. Rien d'autre ne s'écrit à l'écran. Images locales (0 = début). Aucun son.
 */
import { useCurrentFrame } from "remotion";
import type { PieceScene, SceneInventee as Scene } from "../../../../../src/domaine/scene-inventee";
import { MONTSERRAT, W } from "../lot1/commun-lot1";
import { Ico, ombre } from "../lot2/commun-lot2";
import { accents, COULEURS, RAYON, TRAIT } from "../communs/briques-v4";
import { entrer, police, sortir, taille } from "../communs/mouvement";

/** L'emprise M2 : 929 × 566 px, à 0,035 H du haut. */
export const EMPRISE = Object.freeze({ x: (W - 928) / 2, y: 67, l: 928, h: 566 });
const MARGE = 22;
/** La grille 6 × 4 dans l'emprise. */
export const GRILLE = Object.freeze({ x: EMPRISE.x + MARGE, y: EMPRISE.y + MARGE, colonne: (EMPRISE.l - 2 * MARGE) / 6, rangee: (EMPRISE.h - 2 * MARGE) / 4 });
/** Course d'arrivée : moins que la marge, aucune pièce ne sort de la carte. */
const COURSE = 20;
const IMAGES = { arrivee: 11, geste: 14, trait: 10, sortie: 6 } as const;
const CORPS_MIN = 44;
const CORPS_MOTS = 64;
const CORPS_NOMBRE = 96;
/** Chasse moyenne d'un bas de casse Montserrat Black, avec une marge. */
const CHASSE = 0.68;
const PAD = 8;
const VERS = { place: [0, 0], gauche: [-1, 0], droite: [1, 0], bas: [0, 1] } as const;

export interface EtatPiece {
  id: string;
  x: number;
  y: number;
  l: number;
  h: number;
  echelle: number;
  opacite: number;
  /** 0 → 1 : trait qui barre. */
  barre: number;
  /** 0 → 1 : entrée dans l'icône. */
  range: number;
}

const entre = (a: number, b: number, p: number) => a + (b - a) * p;

/** Une scène qu'on peut dessiner sans risque ; tout le reste ne dessine rien. */
function lisible(s: unknown): s is Scene {
  const x = s as Scene | undefined;
  return (
    x?.version === 1 &&
    Array.isArray(x.pieces) &&
    Array.isArray(x.gestes) &&
    x.pieces.every((p) => !!p?.case && [p.case.x, p.case.y, p.case.l, p.case.h, p.quand].every(Number.isFinite) && Object.hasOwn(VERS, p.depuis) && (p.sorte === "icone" ? !!p.icone : typeof p.texte === "string")) &&
    x.gestes.every((g) => !!g && Number.isFinite(g.quand))
  );
}

/** PUR : place, taille, opacité, barré et rangé de chaque pièce à l'image `image`. `instants` : images locales. */
export function etatScene(s: Scene, instants: readonly number[], image: number, duree: number): EtatPiece[] {
  const fin = sortir(image - (duree - 1 - IMAGES.sortie), IMAGES.sortie);
  const etats = new Map<string, EtatPiece>();
  for (const p of s.pieces) {
    const a = entrer(image - (instants[p.quand] ?? 0), IMAGES.arrivee);
    const [dx, dy] = VERS[p.depuis];
    etats.set(p.id, {
      id: p.id,
      x: GRILLE.x + p.case.x * GRILLE.colonne + dx * COURSE * (1 - a),
      y: GRILLE.y + p.case.y * GRILLE.rangee + dy * COURSE * (1 - a),
      l: p.case.l * GRILLE.colonne,
      h: p.case.h * GRILLE.rangee,
      echelle: taille(a),
      opacite: a * fin,
      barre: 0,
      range: 0,
    });
  }
  for (const g of [...s.gestes].sort((a, b) => a.quand - b.quand)) {
    const k = image - (instants[g.quand] ?? 0);
    if (g.type === "relier") continue;
    const e = etats.get(g.piece);
    if (!e) continue;
    if (g.type === "barrer") e.barre = entrer(k, IMAGES.trait);
    else if (g.type === "deplacer") {
      const a = entrer(k, IMAGES.geste);
      e.x = entre(e.x, GRILLE.x + g.vers.x * GRILLE.colonne, a);
      e.y = entre(e.y, GRILLE.y + g.vers.y * GRILLE.rangee, a);
    } else {
      const dans = etats.get(g.dans);
      if (!dans) continue;
      e.range = entrer(k, IMAGES.geste);
      e.x = entre(e.x, dans.x + (dans.l - e.l) / 2, e.range);
      e.y = entre(e.y, dans.y + (dans.h - e.h) / 2, e.range);
      e.echelle = entre(e.echelle, 0.5, e.range);
      e.opacite *= 1 - e.range;
    }
  }
  return s.pieces.map((p) => etats.get(p.id)!);
}

/** Les coupes possibles d'un texte de trois mots au plus. */
function coupes(mots: string[]): string[][] {
  if (mots.length < 2) return [mots];
  return coupes(mots.slice(1)).flatMap((reste) => [[mots[0], ...reste], [`${mots[0]} ${reste[0]}`, ...reste.slice(1)]]);
}

/** Le plus grand corps qui tient dans la case ; jamais sous 44 px, puis resserré en largeur. */
function mesurer(texte: string, l: number, h: number, max: number) {
  const place = l - 2 * PAD;
  let meilleur = { lignes: [texte], corps: 0 };
  for (const lignes of coupes(texte.split(/\s+/).filter(Boolean))) {
    const signes = Math.max(1, ...lignes.map((x) => x.length));
    const corps = Math.min(max, Math.floor(place / (signes * CHASSE)), Math.floor(h / (1.15 * lignes.length)));
    if (corps > meilleur.corps) meilleur = { lignes, corps };
  }
  const corps = Math.max(CORPS_MIN, meilleur.corps);
  const naturelle = Math.max(1, ...meilleur.lignes.map((x) => x.length)) * corps * CHASSE;
  return { lignes: meilleur.lignes, corps, naturelle, serrage: Math.min(1, place / naturelle) };
}

function Contenu({ piece, e }: { piece: PieceScene; e: EtatPiece }) {
  if (piece.sorte === "icone") return <Ico nom={piece.icone} taille={Math.round(Math.min(e.l, e.h) * 0.8)} />;
  const m = mesurer(piece.texte, e.l, e.h, piece.sorte === "nombre" ? CORPS_NOMBRE : CORPS_MOTS);
  return (
    <div style={{ flex: "none", width: m.naturelle, textAlign: "center", transform: m.serrage < 1 ? `scaleX(${m.serrage.toFixed(4)})` : undefined, fontFamily: `${police(MONTSERRAT)}, sans-serif`, fontWeight: 900, fontSize: m.corps, lineHeight: 1.12, whiteSpace: "pre", color: piece.fort ? accents().ACCENT_SOMBRE : COULEURS.ENCRE }}>
      {m.lignes.join("\n")}
    </div>
  );
}

/** Largeur du trait qui barre : celle du texte, un peu débordante, jamais hors de la case. */
function barree(piece: PieceScene, e: EtatPiece): number {
  const place = e.l - 2 * PAD;
  if (piece.sorte === "icone") return place;
  const m = mesurer(piece.texte, e.l, e.h, piece.sorte === "nombre" ? CORPS_NOMBRE : CORPS_MOTS);
  return Math.min(place, m.naturelle * m.serrage + 2 * PAD);
}

/** Le trait droit d'un bord à l'autre, au milieu de la bande commune ; `null` : les pièces sont en biais. */
function lien(a: EtatPiece, b: EtatPiece): [number, number, number, number] | null {
  const [hx, hy] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const [bx, by] = [Math.min(a.x + a.l, b.x + b.l), Math.min(a.y + a.h, b.y + b.h)];
  if (by > hy) {
    const y = (hy + by) / 2;
    return a.x < b.x ? [a.x + a.l, y, b.x, y] : [a.x, y, b.x + b.l, y];
  }
  if (bx > hx) {
    const x = (hx + bx) / 2;
    return a.y < b.y ? [x, a.y + a.h, x, b.y] : [x, a.y, x, b.y + b.h];
  }
  return null;
}

export function SceneInventee({ scene, instants, duree }: { scene?: unknown; instants: readonly number[]; duree: number }): React.ReactNode {
  const i = useCurrentFrame();
  if (!lisible(scene)) return null;
  const etats = etatScene(scene, instants, i, duree);
  const parId = new Map(etats.map((e) => [e.id, e]));
  const a = entrer(i, IMAGES.arrivee);
  const fin = sortir(i - (duree - 1 - IMAGES.sortie), IMAGES.sortie);
  const liens = scene.gestes.flatMap((g) => {
    if (g.type !== "relier") return [];
    const p = entrer(i - (instants[g.quand] ?? 0), IMAGES.trait);
    const [de, vers] = [parId.get(g.de), parId.get(g.vers)];
    const t = p > 0 && de && vers && !de.range && !vers.range ? lien(de, vers) : null;
    return t ? [{ t, p, cle: `${g.de}-${g.vers}`, opacite: Math.min(de!.opacite, vers!.opacite) }] : [];
  });
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <div data-carte="scene" style={{ position: "absolute", left: EMPRISE.x, top: EMPRISE.y, width: EMPRISE.l, height: EMPRISE.h, boxSizing: "border-box", background: COULEURS.IVOIRE, border: `${TRAIT.MOYEN}px solid ${COULEURS.ENCRE}`, borderRadius: RAYON.CARTE, boxShadow: ombre("M"), opacity: a * fin, transform: `scale(${taille(a).toFixed(4)})` }} />
      <svg width={W} height={EMPRISE.y + EMPRISE.h} style={{ position: "absolute", left: 0, top: 0 }}>
        {liens.map(({ t: [x1, y1, x2, y2], p, cle, opacite }) => (
          <line key={cle} data-lien="true" x1={x1} y1={y1} x2={entre(x1, x2, p)} y2={entre(y1, y2, p)} stroke={COULEURS.ENCRE} strokeWidth={TRAIT.FORT} strokeLinecap="round" opacity={opacite} />
        ))}
      </svg>
      {scene.pieces.map((piece, k) => {
        const e = etats[k];
        if (e.opacite <= 0) return null;
        return (
          <div key={piece.id} style={{ position: "absolute", left: e.x, top: e.y, width: e.l, height: e.h, display: "flex", alignItems: "center", justifyContent: "center", opacity: e.opacite, transform: `scale(${e.echelle.toFixed(4)})` }}>
            <Contenu piece={piece} e={e} />
            {e.barre > 0 ? <div data-barre="true" style={{ position: "absolute", left: (e.l - barree(piece, e)) / 2, top: e.h / 2, width: barree(piece, e) * e.barre, height: TRAIT.FORT, background: COULEURS.ENCRE }} /> : null}
          </div>
        );
      })}
    </div>
  );
}
