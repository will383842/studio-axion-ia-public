/**
 * D-13 : captures d'écran de la personne, données privées cachées dans son navigateur. PUR : importable côté client et
 * serveur. Seule la copie masquée quitte l'appareil ; rien n'est envoyé à Claude ici.
 */
import { normaliser } from "@/briques/coupes/texte";
import type { Id } from "./types";

export const CAPTURES_MAX = 6;
export const PHRASE_CAPTURE_MAX = 80;
export const NOM_CAPTURE_MAX = 60;

/** Rectangle à cacher, en fractions (0 à 1) de l'image affichée. */
export interface Cadre01 {
  x: number;
  y: number;
  l: number;
  h: number;
}

export interface CaptureFacecam {
  id: string;
  fichierId: Id;
  nom: string;
  phrase: string;
  largeur: number;
  hauteur: number;
  rienACacher: boolean;
  zonesCachees: number;
  valideLe: string;
  /** D-10, X-23d : « ce qu'il faut regarder », dessiné à l'ajout. Absente : toute la capture. */
  zone?: Cadre01;
}

/** Une capture retirée reste rangée (son fichier part avec la vidéo), mais n'est plus lue. */
export type CaptureRangee = CaptureFacecam & { retireLe?: string };

const texte = (v: unknown, max: number) => typeof v === "string" && v.length <= max;

/** La capture a été regardée : au moins une zone cachée, ou « rien à cacher » touché exprès. */
export function estValidee(c: Partial<CaptureFacecam>): boolean {
  return typeof c.valideLe === "string" && c.valideLe !== "" && (c.rienACacher === true || (Number.isInteger(c.zonesCachees) && (c.zonesCachees as number) > 0));
}

/** D-10 : un rectangle non vide, tout entier dans l'image ; sinon rien. */
export function lireZone(v: unknown): Cadre01 | undefined {
  const { x, y, l, h } = (v ?? {}) as Partial<Cadre01>;
  const nombre = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  if (!nombre(x) || !nombre(y) || !nombre(l) || !nombre(h)) return undefined;
  return x >= 0 && y >= 0 && l > 0 && h > 0 && x + l <= 1.001 && y + h <= 1.001 ? { x, y, l, h } : undefined;
}

/** Illisible, non validée ou retirée : écartée. Une zone illisible est oubliée, la capture reste. */
export function lireCaptures(brut: unknown): CaptureFacecam[] {
  if (!Array.isArray(brut)) return [];
  return brut.filter((v): v is CaptureFacecam => {
    const c = (v ?? {}) as CaptureRangee;
    return !c.retireLe && !!c.id && typeof c.id === "string" && !!c.fichierId && typeof c.fichierId === "string" && texte(c.nom, NOM_CAPTURE_MAX) && texte(c.phrase, PHRASE_CAPTURE_MAX) && c.largeur > 0 && c.hauteur > 0 && estValidee(c);
  }).map((c) => {
    if (c.zone === undefined) return c;
    const { zone, ...reste } = c;
    const lue = lireZone(zone);
    return lue ? { ...reste, zone: lue } : reste;
  });
}

/** La phrase entière, sinon sa plus longue suite d'au moins trois mots ; première occurrence. */
function chercher(phrase: string[], mots: string[]): number {
  for (let taille = phrase.length; taille >= Math.min(3, phrase.length) && taille > 0; taille--) {
    for (let debut = 0; debut + taille <= phrase.length; debut++) {
      const suite = phrase.slice(debut, debut + taille);
      const i = mots.findIndex((_, k) => suite.every((m, j) => mots[k + j] === m));
      if (i >= 0) return i;
    }
  }
  return -1;
}

/** Place chaque capture sur les mots montés. Deux captures au même mot : la seconde est introuvable. */
export function placerCaptures(
  captures: readonly CaptureFacecam[],
  mots: readonly { mot: string; debutSec: number; finSec: number }[],
): { placees: { id: string; mot: number; debutSec: number }[]; introuvables: string[] } {
  // Un mot sans lettre ni chiffre ne compte pas : l'indice rendu reste celui de la liste reçue.
  const utiles = mots.map((m, indice) => ({ indice, n: normaliser(m.mot) })).filter((m) => m.n);
  const dits = utiles.map((m) => m.n);
  const placees: { id: string; mot: number; debutSec: number }[] = [];
  const introuvables: string[] = [];
  for (const c of captures) {
    const i = chercher(c.phrase.split(/\s+/).map(normaliser).filter(Boolean), dits);
    const mot = i < 0 ? -1 : utiles[i].indice;
    if (mot < 0 || placees.some((p) => p.mot === mot)) introuvables.push(c.id);
    else placees.push({ id: c.id, mot, debutSec: mots[mot].debutSec });
  }
  return { placees, introuvables };
}
