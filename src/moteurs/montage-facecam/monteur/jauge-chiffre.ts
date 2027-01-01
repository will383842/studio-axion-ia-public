/**
 * X-23c · un chiffre en jauge. PUR. Jamais un chiffre inventé, arrondi ou sans source : la valeur et le maximum sont DITS
 * dans la vidéo, la source vient de la personne.
 */
import type { CarteExpliquer } from "@/briques/motion/expliquer";
import { nombresDits } from "@/moteurs/montage-facecam-animee/realisateur/mots";
import { horloge, type MotMonteur } from "./temps";

export type CarteJauge = Extract<CarteExpliquer, { sorte: "jauge-chiffre" }>;

export const PHRASE_SOURCE = "Dites-moi d'où vient ce chiffre et je pose la jauge.";
export const SOURCE_PERSONNE = "notre mesure";
const SOURCE_MAX = 60;
const TITRE_MOTS = 5;

export interface JaugeLue {
  valeur?: number;
  maximum?: number;
  unite?: string;
  titre?: string;
  source?: string;
  /** Le moment donné (« à 0:40 »), quand le chiffre est dit plusieurs fois. */
  momentSec?: number;
}

const NOMBRE = String.raw`(-?\d+(?:[ \u00A0\u202F]\d{3})*(?:[.,]\d+)?)`;
const versNombre = (t: string) => Number(t.replace(/[ \u00A0\u202F]/g, "").replace(",", "."));
const GUILLEMETS = /«\s*([^»]*?)\s*»|"([^"]*)"|“([^”]*)”/g;

/** Les champs d'une demande ou d'une réponse, sans juger de rien. */
export function champsJauge(demande: string): JaugeLue {
  const lue: JaugeLue = {};
  let t = demande.replace(/[’]/g, "'");
  const titre = /\btitre\s*:?\s*(?:«\s*([^»]*?)\s*»|"([^"]*)"|“([^”]*)”)/i.exec(t) ?? [...t.matchAll(GUILLEMETS)].find((m) => !/quand je dis\s*$/i.test(t.slice(0, m.index)));
  const dit = titre && (titre[1] ?? titre[2] ?? titre[3])?.trim();
  if (dit) lue.titre = dit.split(/\s+/).slice(0, TITRE_MOTS).join(" ");
  t = t.replace(GUILLEMETS, " ");
  if (/\bc'est (mon chiffre|moi)\b/i.test(t)) lue.source = SOURCE_PERSONNE;
  const source = /\bsource\s*:?\s+(.+)$/i.exec(t);
  if (source) {
    const s = source[1].replace(/[\s.!,;]+$/, "").trim();
    lue.source = /^(c'est )?(mon chiffre|moi)$/i.test(s) ? SOURCE_PERSONNE : s.slice(0, SOURCE_MAX);
    t = t.slice(0, source.index);
  }
  const moment = /(?:^|\s)à (\d{1,2}):(\d{2})\b/i.exec(t);
  if (moment) {
    lue.momentSec = Number(moment[1]) * 60 + Number(moment[2]);
    t = t.replace(moment[0], " ");
  }
  const pourcent = new RegExp(`${NOMBRE}\\s*(?:%|pour ?cents?\\b)`, "i").exec(t);
  const surTotal = new RegExp(`${NOMBRE}(?:\\s+(\\p{L}+))??\\s+sur\\s+${NOMBRE}`, "iu").exec(t);
  const seul = new RegExp(`${NOMBRE}(?:\\s+(\\p{L}+))?`, "u").exec(t);
  const maximumSeul = new RegExp(`(?:^|\\s)sur\\s+${NOMBRE}`, "i").exec(t);
  if (pourcent) Object.assign(lue, { valeur: versNombre(pourcent[1]), maximum: 100, unite: "%" });
  else if (surTotal) Object.assign(lue, { valeur: versNombre(surTotal[1]), maximum: versNombre(surTotal[3]), unite: surTotal[2] ?? "sur" });
  else if (maximumSeul) lue.maximum = versNombre(maximumSeul[1]);
  else if (seul) Object.assign(lue, { valeur: versNombre(seul[1]), unite: seul[2] && !/^(en|dans|de|la|une)$/i.test(seul[2]) ? seul[2] : "sur" });
  return lue;
}

/** `null` : pas une demande de jauge. */
export function lireJauge(demande: string): JaugeLue | null {
  const t = demande.trim().toLowerCase();
  if (!/\bjauge\b/.test(t) || /^(enl[eè]ve|retire|supprime)/.test(t)) return null;
  if (!/\b(affiche|affichez|montre|mets|mettez|ajoute|fais|pose)\b|\ben jauge\b/.test(t)) return null;
  // « Montre la jauge plus longtemps », « mets la jauge à gauche » : un réglage de ce qui est posé, sans chiffre.
  if (!/\d/.test(t) && /(?:^|\s)(longtemps|à gauche|à droite)(?!\p{L})/u.test(t)) return null;
  return champsJauge(demande);
}

/** Les mots montés où ce nombre est dit (seul, ou avec « million »…). */
function endroits(n: number, mots: readonly MotMonteur[]): MotMonteur[] {
  const montes = mots.filter((m) => m.monteeSec !== null);
  const dit = (liste: MotMonteur[]) => nombresDits(liste.map((m) => ({ w: m.mot, a: 0, f: 0 }))).has(Math.abs(n)) && (n >= 0 || liste.some((m) => /(^|\s)[-−]\d|moins/.test(m.mot)));
  return montes.filter((m, i) => dit([m]) || (i > 0 && !dit([montes[i - 1]]) && dit([montes[i - 1], m])));
}

export function jaugePermise(x: { lue: JaugeLue; mots: readonly MotMonteur[] }): { ok: true; carte: CarteJauge; debutMot: number; finMot: number } | { ok: false; dire: string } {
  const { valeur, maximum, unite = "sur", titre, source, momentSec } = x.lue;
  const non = (dire: string) => ({ ok: false as const, dire });
  const jamais = (n: number) => non(`Vous ne dites pas ${String(n).replace(".", ",")} dans cette vidéo : je ne peux pas l'afficher.`);
  if (valeur === undefined) return non("Quel chiffre ?");
  let lieux = endroits(valeur, x.mots);
  if (!lieux.length) return jamais(valeur);
  if (momentSec !== undefined) lieux = [lieux.find((m) => m.monteeSec! >= momentSec - 1) ?? lieux[lieux.length - 1]];
  if (lieux.length > 1) {
    const instants = lieux.map((m) => `à ${horloge(m.monteeSec!)}`);
    return non(`Vous le dites ${lieux.length === 2 ? "deux" : lieux.length} fois : ${instants.slice(0, -1).join(", ")} ou ${instants.at(-1)} ?`);
  }
  if (maximum === undefined) return non("Sur combien ?");
  if (unite !== "%" && !endroits(maximum, x.mots).length) return jamais(maximum);
  if (!(maximum > 0 && valeur >= 0 && valeur <= maximum)) return non(`${String(valeur).replace(".", ",")}${unite === "%" ? " %" : ""} ne tient pas dans une jauge. Je peux le montrer en grand chiffre.`);
  if (!source) return non(PHRASE_SOURCE);
  const mot = lieux[0];
  return { ok: true, carte: { sorte: "jauge-chiffre", valeur, maximum, unite, source, ...(titre ? { titre } : {}) }, debutMot: mot.index, finMot: mot.index };
}
