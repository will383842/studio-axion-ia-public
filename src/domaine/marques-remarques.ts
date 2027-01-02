/** X-19c : les marques du carnet sous la vidéo. PUR. */
import type { Id } from "./types";

export interface Marque {
  ids: Id[];
  sec: number;
  pct: number;
}

/** Deux marques plus proches que la zone touchable n'en font qu'une. */
const ECART_PX = 44;
/** Un instant qui dépasse la fin d'un rien (arrondi de durée) reste sur la barre. */
const TOLERANCE_SEC = 0.5;

export function marques(r: readonly { id: Id; place: { sec: number } | { retire: true } }[], dureeSec: number, largeurPx: number): Marque[] {
  if (!Number.isFinite(dureeSec) || dureeSec <= 0) return [];
  const placees = r
    .flatMap((x) => ("sec" in x.place && x.place.sec >= 0 && x.place.sec <= dureeSec + TOLERANCE_SEC ? [{ id: x.id, sec: Math.min(x.place.sec, dureeSec) }] : []))
    .sort((a, b) => a.sec - b.sec);
  const groupes: Marque[] = [];
  for (const p of placees) {
    const dernier = groupes.at(-1);
    if (dernier && ((p.sec - dernier.sec) / dureeSec) * largeurPx < ECART_PX) dernier.ids.push(p.id);
    else groupes.push({ ids: [p.id], sec: p.sec, pct: (p.sec / dureeSec) * 100 });
  }
  return groupes;
}
