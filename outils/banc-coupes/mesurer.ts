/**
 * Banc des coupes (fiche B-01) : note les coupes du moteur sur les 12 prises de synthèse de `tests/fixtures/banc-coupes/`.
 * Outil hors production. Aucun réseau, aucune mise en texte : les mots donnés au moteur viennent de la vérité.
 *
 *   pnpm exec tsx outils/banc-coupes/mesurer.ts   → écrit depart.json et affiche le tableau.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { calculerCoupes } from "../../src/briques/coupes";
import type { CoupeFacecam } from "../../src/domaine/facecam";

export interface VeritePrise {
  version: 1; nom: string; dureeSec: number; voix: string; licenceVoix: string; graine: number;
  mots: { texte: string; debutSec: number; finSec: number; role: "voulu" | "euh" | "reprise-ratee" }[];
  silences: { debutSec: number; finSec: number }[];
  reprises: { rates: [number, number][]; gardee: [number, number] }[]; // indices dans mots
  coupesAttendues: { debutSec: number; finSec: number; raison: "euh" | "reprise" | "blanc" }[];
}
export interface NotePrise { nom: string; motsVoulusGardes: number; motsVoulus: number; motsRognes: number; motsRetiresATort: number; euhRetires: number; euh: number; reprisesBonnes: number; reprises: number; blancsTraites: number; blancs: number } // blancs de plus de 0,6 s

export const DOSSIER_PRISES = fileURLToPath(new URL("../../tests/fixtures/banc-coupes/", import.meta.url));
const FICHIER_DEPART = fileURLToPath(new URL("./depart.json", import.meta.url));

/** Tolérance des bords, partout. */
const TOLERANCE_SEC = 0.08;
const PART_EUH = 0.8;
const BLANC_LONG_SEC = 0.6;
const EPS = 1e-9;

type Plage = { debutSec: number; finSec: number };

/** Coupes mises bout à bout : deux coupes qui se touchent n'en font qu'une. */
function fusionner(coupes: Plage[]): Plage[] {
  const sortie: Plage[] = [];
  for (const c of [...coupes].sort((a, b) => a.debutSec - b.debutSec)) {
    const p = sortie[sortie.length - 1];
    if (p && c.debutSec <= p.finSec + EPS) p.finSec = Math.max(p.finSec, c.finSec);
    else sortie.push({ debutSec: c.debutSec, finSec: c.finSec });
  }
  return sortie;
}

const recouvre = (a: Plage, b: Plage) => Math.max(0, Math.min(a.finSec, b.finSec) - Math.max(a.debutSec, b.debutSec));

export function noterPrise(verite: VeritePrise, coupes: Pick<CoupeFacecam, "debutSec" | "finSec">[]): NotePrise {
  const plages = fusionner(coupes);
  const coupe = (m: Plage) => plages.reduce((s, c) => s + recouvre(m, c), 0);
  // Couvert en entier, à la tolérance près à chaque bord (et au moins à moitié : un mot très court n'est pas « retiré » par un éclat).
  const retire = (m: Plage) =>
    plages.some((c) => c.debutSec <= m.debutSec + TOLERANCE_SEC + EPS && c.finSec >= m.finSec - TOLERANCE_SEC - EPS && recouvre(m, c) >= (m.finSec - m.debutSec) / 2 - EPS);
  const voulus = verite.mots.filter((m) => m.role === "voulu");
  const euh = verite.mots.filter((m) => m.role === "euh");
  const blancs = verite.silences.filter((s) => s.finSec - s.debutSec > BLANC_LONG_SEC + EPS);
  const motsRetiresATort = voulus.filter(retire).length;
  const version = ([a, b]: [number, number]) => verite.mots.slice(a, b + 1);
  return {
    nom: verite.nom,
    motsVoulusGardes: voulus.length - motsRetiresATort,
    motsVoulus: voulus.length,
    motsRognes: voulus.filter((m) => !retire(m) && coupe(m) > TOLERANCE_SEC + EPS).length,
    motsRetiresATort,
    euhRetires: euh.filter((m) => coupe(m) >= PART_EUH * (m.finSec - m.debutSec) - EPS).length,
    euh: euh.length,
    reprisesBonnes: verite.reprises.filter((r) => r.rates.every((v) => version(v).every(retire)) && !version(r.gardee).some(retire)).length,
    reprises: verite.reprises.length,
    blancsTraites: blancs.filter((s) => coupe(s) > EPS).length,
    blancs: blancs.length,
  };
}

/** Les coupes du moteur actuel (vidéo libre, réglages par défaut) sur les mots de la vérité. */
export function couper(verite: VeritePrise): CoupeFacecam[] {
  const mots = verite.mots.map((m) => ({ mot: m.texte, debutSec: m.debutSec, finSec: m.finSec }));
  return calculerCoupes({ mots, dureeSec: verite.dureeSec }).coupes;
}

export function lireVerites(dossier = DOSSIER_PRISES): VeritePrise[] {
  return readdirSync(dossier)
    .filter((f) => f.endsWith(".verite.json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dossier, f), "utf8")) as VeritePrise);
}

function principal(): void {
  const notes = lireVerites().map((v) => noterPrise(v, couper(v)));
  writeFileSync(FICHIER_DEPART, `${JSON.stringify({ version: 1, notes }, null, 2)}\n`);
  console.table(
    notes.map((n) => ({
      prise: n.nom,
      "mots gardés": `${n.motsVoulusGardes}/${n.motsVoulus}`,
      rognés: n.motsRognes,
      "retirés à tort": n.motsRetiresATort,
      euh: `${n.euhRetires}/${n.euh}`,
      reprises: `${n.reprisesBonnes}/${n.reprises}`,
      blancs: `${n.blancsTraites}/${n.blancs}`,
    })),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) principal();
