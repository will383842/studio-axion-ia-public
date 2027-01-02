/**
 * OUVERTURE FORTE : une phrase de la prise passe au début de la vidéo montée (déplacée, jamais répétée). PUR.
 *
 * La liste des coupes porte l'ouverture (temps de la PRISE) : les conversions prise ↔ vidéo montée la lisent elles-mêmes.
 * La phrase occupe `[a, b[` dans la vidéo montée ordinaire (`L = b − a`) ; la durée totale ne change pas.
 * Attention : `.map`, `.filter` et `JSON.stringify` perdent la propriété ; passer la liste rendue par `coupesActives`.
 */
import type { Intervalle } from "./temps";

export type CoupesMontage = Intervalle[] & { ouverture?: Intervalle };

/** Un mot à peine mordu par une coupe (borne à quelques centièmes) reste avec ce qui suit. */
export const MORDU_SEC = 0.1;
const EPS = 1e-6;

/** Montée d'avant → montée d'après. À une borne : un début va avec ce qui suit, une fin avec ce qui précède. */
export function deplacer(sec: number, bloc: Intervalle, cote: "debut" | "fin"): number {
  const { debutSec: a, finSec: b } = bloc;
  if (!(a > EPS) || !(b > a)) return sec;
  const avant = (x: number) => (cote === "debut" ? sec < x - EPS : sec <= x + EPS);
  if (avant(a)) return sec + (b - a);
  if (avant(b)) return Math.max(0, sec - a);
  return sec;
}

/** Montée d'après → montée d'avant (l'inverse de `deplacer`, du même côté). */
export function replacer(sec: number, bloc: Intervalle, cote: "debut" | "fin" = "debut"): number {
  const { debutSec: a, finSec: b } = bloc;
  if (!(a > EPS) || !(b > a)) return sec;
  const avant = (x: number) => (cote === "debut" ? sec < x - EPS : sec <= x + EPS);
  if (avant(b - a)) return sec + a;
  if (avant(b)) return sec - (b - a);
  return sec;
}

/** Les passages gardés, coupés aux bornes de la phrase, celle-ci devant. Deux fois de suite : rien ne change. */
export function reordonner(gardes: Intervalle[], ouverture?: Intervalle): Intervalle[] {
  if (!ouverture) return gardes;
  const { debutSec, finSec } = ouverture;
  const dedans: Intervalle[] = [];
  const dehors: Intervalle[] = [];
  for (const g of gardes) {
    const points = [g.debutSec, ...[debutSec, finSec].filter((x) => x > g.debutSec + EPS && x < g.finSec - EPS), g.finSec];
    for (let i = 0; i + 1 < points.length; i++) {
      const milieu = (points[i] + points[i + 1]) / 2;
      (milieu > debutSec && milieu < finSec ? dedans : dehors).push({ debutSec: points[i], finSec: points[i + 1] });
    }
  }
  const parPrise = (a: Intervalle, b: Intervalle) => a.debutSec - b.debutSec;
  return [...dedans.sort(parPrise), ...dehors.sort(parPrise)];
}

/** Les passages gardés ne suivent plus l'ordre de la prise. */
export function estReordonne(gardes: readonly Intervalle[]): boolean {
  return gardes.some((g, i) => i > 0 && g.debutSec < gardes[i - 1].debutSec);
}

/** Temps de la vidéo montée SANS déplacement. Dans une coupe : le raccord. */
export function montee(sec: number, coupes: Intervalle[]): number {
  let retire = 0;
  for (const c of coupes) {
    if (c.debutSec >= sec) break;
    if (sec < c.finSec) return Math.max(0, c.debutSec - retire);
    retire += c.finSec - c.debutSec;
  }
  return Math.max(0, sec - retire);
}

function priseDepuisMontee(sec: number, coupes: Intervalle[]): number {
  let t = sec;
  for (const c of coupes) {
    if (c.debutSec > t) break;
    t += c.finSec - c.debutSec;
  }
  return t;
}

/** La phrase dans la vidéo montée ordinaire. */
const blocMonte = (coupes: Intervalle[], o: Intervalle): Intervalle => ({ debutSec: montee(o.debutSec, coupes), finSec: montee(o.finSec, coupes) });

/** Instant de la prise → instant de la vidéo montée. Dans une coupe : le raccord qui la précède dans la prise. */
export function priseVersMontee(sec: number, coupes: CoupesMontage): number {
  const t = montee(sec, coupes);
  if (!coupes.ouverture) return t;
  const coupe = coupes.some((c) => sec >= c.debutSec && c.finSec - sec > MORDU_SEC);
  return deplacer(t, blocMonte(coupes, coupes.ouverture), coupe ? "fin" : "debut");
}

/** Instant de la vidéo montée → instant de la prise. */
export function monteeVersPrise(sec: number, coupes: CoupesMontage): number {
  return priseDepuisMontee(coupes.ouverture ? replacer(sec, blocMonte(coupes, coupes.ouverture)) : sec, coupes);
}

/**
 * La FIN d'un passage qui commence à `debutPriseSec` : jamais avant son début, et coupée à la fin du bloc (avant la
 * phrase, la phrase, après) où il commence.
 */
export function finVersMontee(debutPriseSec: number, finPriseSec: number, coupes: CoupesMontage): number {
  const debut = priseVersMontee(debutPriseSec, coupes);
  if (!coupes.ouverture) return Math.max(debut, priseVersMontee(finPriseSec, coupes));
  const bloc = blocMonte(coupes, coupes.ouverture);
  const d = replacer(debut, bloc);
  const borne = [bloc.debutSec, bloc.finSec].find((x) => d < x - EPS) ?? Number.POSITIVE_INFINITY;
  const f = Math.min(borne, montee(finPriseSec, coupes));
  return f <= d + EPS ? debut : deplacer(f, bloc, "fin");
}

/** L'ancre de fin (prise) d'un passage posé dans la vidéo montée de `debutSec` à `finSec`, sans sortir de son bloc. */
export function finPriseDepuisMontee(debutSec: number, finSec: number, coupes: CoupesMontage): number {
  if (!coupes.ouverture) return monteeVersPrise(finSec, coupes);
  const bloc = blocMonte(coupes, coupes.ouverture);
  const borne = [bloc.finSec - bloc.debutSec, bloc.finSec].find((x) => debutSec < x - EPS) ?? Number.POSITIVE_INFINITY;
  return priseDepuisMontee(replacer(Math.min(finSec, borne), bloc, "fin"), coupes);
}
