/**
 * Fiche A-09b : l'image et le son des animations compressés UNE seule fois avec perte. PUR : des listes d'arguments,
 * aucun processus lancé.
 */
import { VMAF } from "../composition/ffmpeg.js";

/** Qualité des images passées du navigateur à l'encodeur. */
export const QUALITE_IMAGES_JPEG = 95;
export const DEBIT_SON = "320k";

/** Passages AVEC PERTE seulement. */
export interface CompteEncodages {
  image: number;
  son: number;
}

/** Étiquettes de couleur de la copie de travail. */
export const ETIQUETTES_BT709 = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"];

/** Copie de travail H.264 8 bits SANS perte (voie `copie-h264`), son recopié tel quel. */
export function argumentsCopieSansPerte(piste: string, copie: string): string[] {
  return ["-hide_banner", "-v", "error", "-y", "-i", piste, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "libx264", "-qp", "0", "-preset", "ultrafast", "-pix_fmt", "yuv420p", ...ETIQUETTES_BT709, "-g", "30", "-c:a", "copy", copie];
}

/** Image rendue recopiée, son de la piste d'origine en AAC. Jamais `-shortest` : il rogne la dernière image. */
export function argumentsPoserSon(o: { image: string; piste: string; dureeSec: number; sortie: string }): string[] {
  return ["-hide_banner", "-v", "error", "-y", "-i", o.image, "-i", o.piste, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", DEBIT_SON, "-ar", "48000", "-t", String(o.dureeSec), "-movflags", "+faststart", o.sortie];
}

const MARGE_PLAQUETTE_SEC = 0.6;
const PLAGE_MIN_SEC = 1;
const PLAGES_MAX = 3;
const TOTAL_MAX_SEC = 10;

/** Plages SANS plaquette, où la vidéo rendue doit ressembler à la piste. Un instant illisible : aucune plage. */
export function plagesComparables(plan: { elementsV4?: readonly { debut?: unknown; fin?: unknown }[] }, dureeSec: number): { debutSec: number; finSec: number }[] {
  const pris: [number, number][] = [];
  for (const e of plan.elementsV4 ?? []) {
    if (typeof e.debut !== "number" || typeof e.fin !== "number") return [];
    pris.push([e.debut - MARGE_PLAQUETTE_SEC, e.fin + MARGE_PLAQUETTE_SEC]);
  }
  pris.sort((a, b) => a[0] - b[0]);
  const plages: { debutSec: number; finSec: number }[] = [];
  const parPlage = TOTAL_MAX_SEC / PLAGES_MAX;
  let libre = 0;
  for (const [debut, fin] of [...pris, [dureeSec, dureeSec]]) {
    const jusque = Math.min(debut, dureeSec);
    if (plages.length < PLAGES_MAX && jusque - libre >= PLAGE_MIN_SEC) plages.push({ debutSec: +libre.toFixed(3), finSec: +Math.min(jusque, libre + parPlage).toFixed(3) });
    libre = Math.max(libre, fin);
  }
  return plages;
}

/** Note VMAF d'une plage : `[0:v]` la vidéo rendue, `[1:v]` la piste ramenée en 8 bits ; journal JSON. */
export function argumentsVmafPiste(o: { video: string; piste: string; plage: { debutSec: number; finSec: number }; journal: string }): string[] {
  const coupe = ["-ss", String(o.plage.debutSec), "-t", String(+(o.plage.finSec - o.plage.debutSec).toFixed(3))];
  const graphe = `[0:v]setpts=PTS-STARTPTS,settb=AVTB[dist];[1:v]format=yuv420p,setpts=PTS-STARTPTS,settb=AVTB[ref];[dist][ref]libvmaf=model=${VMAF.modele}:log_fmt=json:log_path=${o.journal}:shortest=1`;
  return ["-hide_banner", "-nostats", ...coupe, "-i", o.video, ...coupe, "-i", o.piste, "-filter_complex", graphe, "-an", "-f", "null", "-"];
}
