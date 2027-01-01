/**
 * COUPER AU CREUX DU SON (B-07). PURE : aucun dépôt, aucun réseau.
 *
 * Les temps de la transcription situent une coupe à peu près ; la mesure du son (énergie, silences réels, probabilité
 * de parole) la pose là où le son est au plus bas, sans jamais entrer dans un mot gardé. Réglage
 * `coupes.coupeAuCreux`, éteint par défaut.
 */
import type { CoupeFacecam } from "@/domaine/facecam";
import type { MotHorodate } from "@/domaine/types";

/** Écrite par l'aligneur dans le fichier compressé de la transcription, sous `mesureSon`. */
export interface MesureSon {
  pasSec: number;
  /** Énergie de chaque pas, au dB près. */
  energieDb: number[];
  /** Vrais blancs du son. */
  silences: { debutSec: number; finSec: number }[];
  /** Probabilité de parole par pas d'environ 30 ms ; `null` : détecteur indisponible. */
  parole: { pasSec: number; probabilite: number[] } | null;
}

export const RAYON_CREUX_SEC = 0.08;
const PAROLE_PROBABLE = 0.5;
/** Part de la coupe d'origine que la coupe au creux doit recouvrir pour la remplacer. */
const RECOUVREMENT_MIN = 0.5;
const EPS = 1e-6;

const arrondi = (x: number) => +x.toFixed(3);

const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const pas = (x: unknown): x is number => nombre(x) && x > 0;

/** Lecture tolérante : champ absent ou mal formé → pas de mesure. Ne lève jamais. */
export function lireMesureSon(brut: unknown): MesureSon | undefined {
  const m = brut as Partial<MesureSon> | null | undefined;
  if (!m || !pas(m.pasSec) || !Array.isArray(m.energieDb) || !m.energieDb.every(nombre)) return undefined;
  if (!Array.isArray(m.silences) || !m.silences.every((s) => nombre(s?.debutSec) && nombre(s?.finSec))) return undefined;
  const p = m.parole;
  if (p !== null && !(p && pas(p.pasSec) && Array.isArray(p.probabilite) && p.probabilite.every(nombre))) return undefined;
  return m as MesureSon;
}

/**
 * Le pas d'énergie la plus basse dans `[point − rayonSec, point + rayonSec]`, borné par `[min, max]` (égalité : le plus
 * proche de `point`, puis le plus tôt). Sûr : ce pas est dans un silence ET la parole y est peu probable.
 * Aucun pas dans la plage : point inchangé, non sûr.
 */
export function poserAuCreux(point: number, mesureSon: MesureSon, o: { rayonSec: number; min: number; max: number }): { point: number; sur: boolean } {
  const { pasSec, energieDb, silences, parole } = mesureSon;
  const bas = Math.max(point - o.rayonSec, o.min);
  const haut = Math.min(point + o.rayonSec, o.max);
  // L'instant d'un pas est son milieu.
  let choisi: { t: number; db: number } | null = null;
  for (let i = Math.max(0, Math.ceil(bas / pasSec - 0.5 - EPS)); i < energieDb.length; i++) {
    const t = (i + 0.5) * pasSec;
    if (t > haut + EPS) break;
    const db = energieDb[i];
    if (!choisi || db < choisi.db || (db === choisi.db && Math.abs(t - point) < Math.abs(choisi.t - point) - EPS)) choisi = { t, db };
  }
  if (!choisi) return { point, sur: false };
  const { t } = choisi;
  const probabilite = parole ? (parole.probabilite[Math.floor(t / parole.pasSec)] ?? 1) : 1;
  const sur = probabilite < PAROLE_PROBABLE && silences.some((s) => t >= s.debutSec - EPS && t <= s.finSec + EPS);
  return { point: arrondi(t), sur };
}

/** La durée écrite dans un libellé suit les bornes ; les libellés qui citent des mots n'en portent pas. */
function libelleAuCreux(libelle: string, dureeSec: number): string {
  const duree = `${dureeSec.toFixed(1).replace(".", ",")} s`;
  return libelle.replace(/^(Blanc de )\d+,\d s$|^((?:Début à jeter|Fin à jeter|Phrase reprise) \()\d+,\d s\)$/, (_t, blanc?: string, autre?: string) => (blanc ? `${blanc}${duree}` : `${autre}${duree})`));
}

/**
 * Passe chaque coupe une fois. Les deux bords sûrs : coupe aux nouvelles bornes, identifiant gardé (les coupes rétablies
 * le restent). Un bord non sûr : un blanc ou une hésitation n'est pas coupé et devient un doute ; un début, une fin, une
 * reprise ou une consigne est coupé comme sans creux (la laisser ferait entendre une phrase en double ou une consigne).
 * Sans mesure de parole : coupes inchangées. Ne modifie pas ses entrées.
 */
export function recalerCoupesAuCreux(e: { coupes: CoupeFacecam[]; mesureSon: MesureSon | undefined; motsGardes: MotHorodate[]; dureeSec: number; imagesParSec: number }): { coupes: CoupeFacecam[]; doutes: CoupeFacecam[] } {
  const { mesureSon, motsGardes, dureeSec } = e;
  if (!mesureSon?.parole) return { coupes: e.coupes, doutes: [] };
  const image = 1 / e.imagesParSec;
  const versLeHaut = (x: number) => arrondi(Math.ceil(x / image - EPS) * image);
  const versLeBas = (x: number) => arrondi(Math.floor(x / image + EPS) * image);
  const coupes: CoupeFacecam[] = [];
  const doutes: CoupeFacecam[] = [];

  e.coupes.forEach((c, k) => {
    const milieu = (c.debutSec + c.finSec) / 2;
    const avant = motsGardes.filter((m) => (m.debutSec + m.finSec) / 2 < milieu).map((m) => m.finSec);
    const apres = motsGardes.filter((m) => (m.debutSec + m.finSec) / 2 > milieu).map((m) => m.debutSec);
    const precedente = e.coupes[k - 1];
    const suivante = e.coupes[k + 1];
    // Deux coupes séparées d'une image au plus ont le même bord (l'arrondi seul les écarte).
    const debutFixe = c.debutSec <= EPS || (!!precedente && c.debutSec - precedente.finSec <= image + EPS);
    const finFixe = c.finSec >= dureeSec - EPS || (!!suivante && suivante.debutSec - c.finSec <= image + EPS);
    const debut = debutFixe
      ? { point: c.debutSec, sur: true }
      : poserAuCreux(c.debutSec, mesureSon, { rayonSec: RAYON_CREUX_SEC, min: Math.max(0, precedente?.finSec ?? 0, ...avant), max: c.finSec });
    const fin = finFixe
      ? { point: c.finSec, sur: true }
      : poserAuCreux(c.finSec, mesureSon, { rayonSec: RAYON_CREUX_SEC, min: c.debutSec, max: Math.min(dureeSec, suivante?.debutSec ?? dureeSec, ...apres) });

    if (!debut.sur || !fin.sur) {
      (c.type === "silence" || c.type === "hesitation" ? doutes : coupes).push(c);
      return;
    }
    const debutSec = debutFixe ? c.debutSec : versLeHaut(debut.point);
    const finSec = finFixe ? c.finSec : versLeBas(fin.point);
    const commun = Math.min(finSec, c.finSec) - Math.max(debutSec, c.debutSec);
    if ((debutSec === c.debutSec && finSec === c.finSec) || finSec - debutSec < image - EPS || commun < RECOUVREMENT_MIN * (c.finSec - c.debutSec) - EPS) {
      coupes.push(c);
      return;
    }
    coupes.push({ ...c, debutSec, finSec, ...(c.libelle ? { libelle: libelleAuCreux(c.libelle, finSec - debutSec) } : {}) });
  });

  return { coupes, doutes };
}
