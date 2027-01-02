/**
 * Références de la face caméra : tolérances, comparaison de deux relevés, acceptations écrites. Pur, sans ffmpeg.
 *
 * @typedef {{ cadence: number, dureeSec: number, coupes: number[][], niveauLufs: number, creteDbtp: number, peauLab: number[], decalageDebutMs: number | null, decalageFinMs: number | null }} PriseRelevee
 * @typedef {{ debutSec: number, finSec: number, yPx: number, taillePx: number, mots: number }} SousTitreReleve
 * @typedef {{ prise: string, mesure: string, avant: unknown, apres: unknown, raison: string }} Acceptation
 * @typedef {{ version?: number, ffmpeg?: string, prises: Record<string, PriseRelevee>, sousTitres: Record<string, SousTitreReleve[]>, acceptes?: Acceptation[] }} Releve
 * @typedef {{ prise: string, mesure: string, avant: unknown, apres: unknown, ecart: number | null, tolerance: number }} Ecart
 */
import { deltaE00 } from "../mesures-facecam/avant-apres.mjs";

export const TOLERANCES = { tempsMs: 40, lufs: 0.5, creteDb: 0.5, deltaE: 1, part: 0.01 };

const arrondi = (x) => Math.round(x * 1e6) / 1e6;
const identiques = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fini = (x) => typeof x === "number" && Number.isFinite(x);

const difference = (a, b) => (fini(a) && fini(b) ? arrondi(Math.abs(a - b)) : null);

/** Comment chaque mesure s'écarte : l'écart (null = incomparable, donc écart) et sa tolérance. */
const GENRES = {
  secondes: (a, b) => ({ ecart: difference(a * 1000, b * 1000), tolerance: TOLERANCES.tempsMs }),
  // Seule mesure qui peut valoir null : absente des deux côtés = identique, d'un seul = écart.
  decalage: (a, b) => ({ ecart: a === null && b === null ? 0 : a === null || b === null ? null : difference(a, b), tolerance: TOLERANCES.tempsMs }),
  lufs: (a, b) => ({ ecart: difference(a, b), tolerance: TOLERANCES.lufs }),
  crete: (a, b) => ({ ecart: difference(a, b), tolerance: TOLERANCES.creteDb }),
  part: (a, b) => {
    const d = difference(a, b);
    return { ecart: d === null ? null : a === 0 ? (d === 0 ? 0 : null) : arrondi(d / Math.abs(a)), tolerance: TOLERANCES.part };
  },
  lab: (a, b) => {
    const lisible = (c) => Array.isArray(c) && c.length === 3 && c.every(fini);
    return { ecart: lisible(a) && lisible(b) ? arrondi(deltaE00(a, b)) : null, tolerance: TOLERANCES.deltaE };
  },
  exact: (a, b) => ({ ecart: difference(a, b), tolerance: 0 }),
  // En-tête du relevé (version, ffmpeg).
  entete: (a, b) => ({ ecart: identiques(a, b) ? 0 : null, tolerance: 0 }),
  // Liste dont le nombre d'éléments change, prise présente d'un seul côté : toujours un écart.
  entier: () => ({ ecart: null, tolerance: 0 }),
};

const PRISE = { cadence: "part", dureeSec: "secondes", niveauLufs: "lufs", creteDbtp: "crete", peauLab: "lab", decalageDebutMs: "decalage", decalageFinMs: "decalage" };

/** Les valeurs qui se répondent d'un relevé à l'autre ; `garder` remet l'ancienne valeur dans une copie du nouveau. */
function paires(a, b) {
  const liste = [];
  const noter = (prise, mesure, genre, avant, apres, garder) => liste.push({ prise, mesure, genre, avant, apres, garder });
  noter("", "version", "entete", a.version, b.version, (r) => (r.version = a.version));
  noter("", "ffmpeg", "entete", a.ffmpeg, b.ffmpeg, (r) => (r.ffmpeg = a.ffmpeg));

  const ids = (x, y) => [...new Set([...Object.keys(x ?? {}), ...Object.keys(y ?? {})])];
  for (const id of ids(a.prises, b.prises)) {
    const [x, y] = [a.prises?.[id], b.prises?.[id]];
    if (!x || !y) {
      noter(id, "prise", "entier", x ?? null, y ?? null);
      continue;
    }
    for (const [champ, genre] of Object.entries(PRISE)) noter(id, champ, genre, x[champ], y[champ], (r) => (r.prises[id][champ] = x[champ]));
    if (x.coupes?.length !== y.coupes?.length) noter(id, "coupes", "entier", x.coupes ?? null, y.coupes ?? null);
    else {
      x.coupes?.forEach((morceau, i) => {
        for (const [j, borne] of [[0, "debut"], [1, "fin"]]) noter(id, `coupes[${i}].${borne}`, "secondes", morceau[j], y.coupes[i][j], (r) => (r.prises[id].coupes[i][j] = morceau[j]));
      });
    }
  }

  for (const id of ids(a.sousTitres, b.sousTitres)) {
    const [x, y] = [a.sousTitres?.[id], b.sousTitres?.[id]];
    if (!x || !y || x.length !== y.length) {
      noter(id, "sousTitres", "entier", x ?? null, y ?? null);
      continue;
    }
    x.forEach((groupe, i) => {
      for (const [champ, nom, genre] of [["debutSec", "debut", "secondes"], ["finSec", "fin", "secondes"], ["yPx", "yPx", "part"], ["taillePx", "taillePx", "part"], ["mots", "mots", "exact"]]) {
        noter(id, `sousTitres[${i}].${nom}`, genre, groupe[champ], y[i][champ], (r) => (r.sousTitres[id][i][champ] = groupe[champ]));
      }
    });
  }
  return liste;
}

const dansLaTolerance = ({ genre, avant, apres }) => {
  const { ecart, tolerance } = GENRES[genre](avant, apres);
  return ecart !== null && ecart <= tolerance;
};

/**
 * Deux versions différentes de ffmpeg : un seul écart, « ffmpeg » (le relevé est à refaire).
 * @param {Releve} reference
 * @param {Releve} mesure
 * @returns {Ecart[]} vide = identique
 */
export function comparer(reference, mesure) {
  const ecarts = paires(reference, mesure)
    .filter((p) => !dansLaTolerance(p))
    .map(({ prise, mesure: nom, genre, avant, apres }) => ({ prise, mesure: nom, avant, apres, ...GENRES[genre](avant, apres) }));
  const ffmpeg = ecarts.find((e) => e.prise === "" && e.mesure === "ffmpeg");
  return ffmpeg ? [ffmpeg] : ecarts;
}

const changements = (a, b) => paires(a, b).filter((p) => !identiques(p.avant, p.apres)).map(({ prise, mesure, avant, apres }) => ({ prise, mesure, avant, apres }));

// Sans la raison : reformuler celle d'une ancienne acceptation ne la fait pas resservir.
const cle = (l) => JSON.stringify([l.prise, l.mesure, l.avant, l.apres]);

/** Les acceptations ajoutées par la demande : celles de l'ancien relevé ne servent pas une seconde fois. */
function lignesNeuves(ancien, nouveau) {
  const deja = new Map();
  for (const l of ancien.acceptes ?? []) deja.set(cle(l), (deja.get(cle(l)) ?? 0) + 1);
  return (nouveau.acceptes ?? []).filter((l) => {
    const reste = deja.get(cle(l)) ?? 0;
    deja.set(cle(l), reste - 1);
    return reste <= 0 && typeof l.raison === "string" && l.raison.trim() !== "";
  });
}

/** Vrai si les lignes, prises dans l'ordre d'écriture, mènent de l'ancienne valeur à la nouvelle. */
function accepte(lignes, c) {
  const atteintes = new Set([JSON.stringify(c.avant)]);
  for (const l of lignes) if (l.prise === c.prise && l.mesure === c.mesure && atteintes.has(JSON.stringify(l.avant))) atteintes.add(JSON.stringify(l.apres));
  return atteintes.has(JSON.stringify(c.apres));
}

/**
 * Valeurs du relevé changées par la demande et non acceptées. Plusieurs lignes neuves qui se suivent (-14 vers -12,
 * puis -12 vers -11) acceptent le changement total.
 * @param {Releve} ancien
 * @param {Releve} nouveau
 */
export function changementsNonAcceptes(ancien, nouveau) {
  const lignes = lignesNeuves(ancien, nouveau);
  return changements(ancien, nouveau).filter((c) => !accepte(lignes, c));
}

/**
 * Réécriture : une valeur restée dans sa tolérance garde son ANCIENNE valeur, pour que les petits glissements ne
 * s'additionnent pas. Chaque valeur changée reçoit une ligne dans `acceptes` ; sans raison, elle reste refusée.
 * @param {Releve | undefined} ancien
 * @param {Releve} mesure
 * @param {string} raison
 * @returns {Releve}
 */
export function nouveauReleve(ancien, mesure, raison) {
  const releve = structuredClone({ version: 1, ffmpeg: mesure.ffmpeg, prises: mesure.prises, sousTitres: mesure.sousTitres, acceptes: [] });
  if (!ancien) return releve;
  for (const p of paires(ancien, releve)) if (p.garder && dansLaTolerance(p)) p.garder(releve);
  releve.acceptes = [...(ancien.acceptes ?? []), ...changements(ancien, releve).map((c) => ({ ...structuredClone(c), raison }))];
  return releve;
}
