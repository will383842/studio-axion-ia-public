/**
 * RÉÉCOUTE de la vidéo finie (B-16) : comparaison à la prise, et décision. PUR. Pas encore branché à la chaîne.
 *
 * On compare deux mises en texte de la même machine : les mots attendus sont ceux de la PRISE, recalés et remis au temps
 * du montage ; jamais le texte écrit. Dans le doute, aucune faute, et rien n'est refait.
 */
import { estHesitation, memeMot, normaliser, tokens } from "@/briques/coupes/texte";
import type { CoupeFacecam } from "@/domaine/facecam";
import type { MotHorodate } from "@/domaine/types";

/** Les temps sont ceux de la vidéo montée. */
export interface FauteReecoute {
  type: "manquant" | "double" | "euh";
  mot: string;
  instantSec: number;
  /** Seule une faute sûre peut faire refaire la vidéo. */
  sure: boolean;
  coupeId?: string;
}

const PROBA_MIN = 0.5;
const EUH_ATTENDU_SEC = 0.3;
const RACCORD_SUR_SEC = 1.5;
const LETTRES_MIN = 3;
const MOTS_DOUBLE_MIN = 2;
/** Une coupe « touche » un raccord à moins d'une image près. */
const COUPE_AU_RACCORD_SEC = 0.05;
const EPS = 1e-9;

interface Jeton {
  forme: string;
  mot: number;
}

const jetons = (mots: readonly MotHorodate[]): Jeton[] => mots.flatMap((m, i) => (estHesitation(m.mot) ? [] : tokens(m.mot).map((forme) => ({ forme, mot: i }))));

/** Blocs communs : le plus long d'un seul tenant, puis de même à sa gauche et à sa droite (une redite reste entière). */
function aligner(a: Jeton[], b: Jeton[]): [number, number][] {
  const paires: [number, number][] = [];
  const zones: [number, number, number, number][] = [[0, a.length, 0, b.length]];
  while (zones.length) {
    const [a0, a1, b0, b1] = zones.pop()!;
    if (a0 >= a1 || b0 >= b1) continue;
    let taille = 0;
    let finA = 0;
    let finB = 0;
    let prec = new Array<number>(b1 - b0 + 1).fill(0);
    for (let i = a0; i < a1; i++) {
      const cour = new Array<number>(b1 - b0 + 1).fill(0);
      for (let j = b0; j < b1; j++) {
        if (!memeMot(a[i].forme, b[j].forme)) continue;
        const n = (cour[j - b0 + 1] = prec[j - b0] + 1);
        if (n > taille) [taille, finA, finB] = [n, i + 1, j + 1];
      }
      prec = cour;
    }
    if (!taille) continue;
    for (let k = 0; k < taille; k++) paires.push([finA - taille + k, finB - taille + k]);
    zones.push([a0, finA - taille, b0, finB - taille], [finA, a1, finB, b1]);
  }
  return paires.sort((x, y) => x[0] - y[0]);
}

/**
 * Dans la suite non alignée [s, f) des jetons entendus, la plus longue fenêtre d'au moins 2 mots qui répète ce qui la
 * précède ou la suit immédiatement.
 */
function redite(dits: Jeton[], s: number, f: number): [number, number] | null {
  for (let n = f - s; n >= MOTS_DOUBLE_MIN; n--) {
    for (let d = s; d + n <= f; d++) {
      if (new Set(dits.slice(d, d + n).map((j) => j.mot)).size < MOTS_DOUBLE_MIN) continue;
      const egale = (x: number) => x >= 0 && x + n <= dits.length && dits.slice(d, d + n).every((j, k) => memeMot(j.forme, dits[x + k].forme));
      if (egale(d - n) || egale(d + n)) return [d, d + n];
    }
  }
  return null;
}

export function comparerReecoute(o: { attendus: readonly (MotHorodate & { proba?: number })[]; entendus: readonly MotHorodate[]; raccordsSec: readonly number[] }): FauteReecoute[] {
  const { attendus, entendus } = o;
  const a = jetons(attendus);
  const b = jetons(entendus);
  const paires = aligner(a, b);
  const alignes = new Set(paires.map(([i]) => a[i].mot));
  const fautes: FauteReecoute[] = [];

  const auRaccord = (m: MotHorodate) => o.raccordsSec.some((r) => Math.max(m.debutSec - r, r - m.finSec, 0) <= RACCORD_SUR_SEC + EPS);
  const bornes: [number, number][] = [[-1, -1], ...paires, [a.length, b.length]];
  for (let k = 0; k + 1 < bornes.length; k++) {
    const [i0, j0] = bornes[k];
    const [i1, j1] = bornes[k + 1];
    let inconnus = j1 - j0 - 1;
    const r = redite(b, j0 + 1, j1);
    if (r) {
      const m = entendus[b[r[0]].mot];
      fautes.push({ type: "double", mot: m.mot, instantSec: m.debutSec, sure: false });
      inconnus -= r[1] - r[0];
    }
    // Un mot inconnu entendu à la place : la machine a mal entendu, rien n'est dit manquant.
    if (inconnus > 0) continue;
    for (const i of new Set(a.slice(i0 + 1, i1).map((j) => j.mot))) {
      const m = attendus[i];
      if (alignes.has(i) || !((m.proba ?? 0) >= PROBA_MIN)) continue;
      fautes.push({ type: "manquant", mot: m.mot, instantSec: m.debutSec, sure: normaliser(m.mot).length >= LETTRES_MIN && auRaccord(m) });
    }
  }

  const euhAttendus = attendus.filter((m) => estHesitation(m.mot));
  for (const m of entendus) {
    if (!estHesitation(m.mot) || euhAttendus.some((x) => Math.abs(x.debutSec - m.debutSec) < EUH_ATTENDU_SEC)) continue;
    fautes.push({ type: "euh", mot: m.mot, instantSec: m.debutSec, sure: false });
  }
  return fautes.sort((x, y) => x.instantSec - y.instantSec);
}

/** Les raccords de la vidéo montée, début et fin compris, avec la zone retirée de la prise à cet endroit. */
function raccords(gardes: readonly { debutSec: number; finSec: number }[]): { monteSec: number; debutSec: number; finSec: number; saut: boolean }[] {
  let monte = 0;
  // Un saut : les deux passages ne se suivent pas dans la prise (phrase déplacée) ; aucune coupe à rétablir là.
  const parPrise = [...gardes].sort((a, b) => a.debutSec - b.debutSec);
  const rang = (g?: { debutSec: number; finSec: number }) => (g ? parPrise.indexOf(g) : -1);
  const liste = [{ monteSec: 0, debutSec: 0, finSec: gardes[0]?.debutSec ?? 0, saut: rang(gardes[0]) > 0 }];
  gardes.forEach((g, k) => {
    monte += g.finSec - g.debutSec;
    liste.push({ monteSec: monte, debutSec: g.finSec, finSec: gardes[k + 1]?.debutSec ?? Number.POSITIVE_INFINITY, saut: k + 1 < gardes.length ? rang(gardes[k + 1]) !== rang(g) + 1 : rang(g) !== gardes.length - 1 });
  });
  return liste;
}

/**
 * Ce qu'on répare, une seule fois : pour chaque faute sûre, la coupe du studio qui touche le raccord le plus proche, du
 * côté du mot, si c'est un blanc ou une hésitation. Les coupes demandées par la personne ne sont pas dans `liste` : de
 * leur côté, rien n'est rétabli.
 */
export function decider(o: { fautes: readonly FauteReecoute[]; liste: readonly CoupeFacecam[]; retablies: readonly string[]; gardes: readonly { debutSec: number; finSec: number }[]; tour: 0 | 1; tempsTropLong: boolean }): { retablir: string[] } {
  const retablir = new Set<string>();
  if (o.tour !== 0 || o.tempsTropLong) return { retablir: [] };
  const points = raccords(o.gardes);
  const actives = o.liste.filter((c) => !o.retablies.includes(c.id));
  for (const f of o.fautes) {
    if (!f.sure) continue;
    const p = points.reduce((m, x) => (Math.abs(x.monteSec - f.instantSec) < Math.abs(m.monteSec - f.instantSec) ? x : m));
    if (p.saut) continue;
    const avant = f.instantSec < p.monteSec - EPS;
    const coupe = actives.find((c) => Math.abs(avant ? c.debutSec - p.debutSec : c.finSec - p.finSec) <= COUPE_AU_RACCORD_SEC);
    if (coupe && (coupe.type === "silence" || coupe.type === "hesitation")) retablir.add(coupe.id);
  }
  return { retablir: [...retablir] };
}
