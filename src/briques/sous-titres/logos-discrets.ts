/**
 * D-12 : quand un logo se montre. PUR. La première mention possible de chaque outil, deux secondes, un seul à la fois,
 * trois par vidéo. Les instants viennent des mots dits, jamais du découpage en groupes (donc les mêmes dans chaque format).
 */
import type { DessinLogo } from "../motion/logos-outils/types";
import { motsOutils } from "./noms-outils";
import type { SegmentRendu as SegmentSousTitres } from "./types-rendu";

export interface Intervalle {
  debutSec: number;
  finSec: number;
}
export interface PoseLogoDiscret extends Intervalle {
  outil: string;
}

export const LOGO_DISCRET = Object.freeze({ dureeSec: 2, debutMinSec: 0.8, maxParVideo: 3, ecartSec: 1 });
/** Sous cette durée, le logo ne ferait qu'un éclair. */
const DUREE_MIN_SEC = 1;
const FIN_PHRASE = /[.!?…]["»”]?$/;

export function poserLogos(x: { segments: readonly SegmentSousTitres[]; table: Readonly<Record<string, DessinLogo>>; dureeSec: number; occupes: readonly Intervalle[] }): PoseLogoDiscret[] {
  const mots = x.segments.flatMap((s) => s.mots);
  const poses: PoseLogoDiscret[] = [];
  for (let k = 0; k < mots.length && poses.length < LOGO_DISCRET.maxParVideo; k++) {
    const debutPhrase = k === 0 || FIN_PHRASE.test(mots[k - 1]!.mot.trim());
    // Deux mots au plus : le plus long nom du lexique (« Google Sheets »).
    const trouve = motsOutils({ mots: mots.slice(k, k + 2) }, () => debutPhrase).find((m) => m.debut === 0);
    if (!trouve || !Object.hasOwn(x.table, trouve.id) || poses.some((p) => p.outil === trouve.id)) continue;
    const debutSec = +mots[k]!.debutSec.toFixed(3);
    const finSec = +Math.min(x.dureeSec, debutSec + LOGO_DISCRET.dureeSec).toFixed(3);
    const avant = poses.at(-1);
    if (debutSec < LOGO_DISCRET.debutMinSec || finSec - debutSec < DUREE_MIN_SEC) continue;
    if (avant && debutSec - avant.finSec < LOGO_DISCRET.ecartSec) continue;
    if (x.occupes.some((o) => debutSec < o.finSec && finSec > o.debutSec)) continue;
    poses.push({ outil: trouve.id, debutSec, finSec });
  }
  return poses;
}
