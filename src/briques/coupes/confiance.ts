/**
 * BRIQUE COUPES — note de confiance par coupe (fiche B-10). PURE : aucun dépôt, aucun réseau. Ne modifie pas ses
 * entrées, n'importe pas `index.ts`.
 *
 * La machine dit elle-même où elle n'est pas sûre : seule une coupe « sur » est faite, les autres deviennent des doutes
 * (`niveau`, `raisons`) que la personne peut relire. Aucun texte dit dans les raisons.
 */
import type { CoupeFacecam } from "@/domaine/facecam";
import type { MotHorodate } from "@/domaine/types";
import { estHesitation, memeMot, tokens } from "./texte";

export type NiveauCoupe = NonNullable<CoupeFacecam["niveau"]>;

/** Un mot tel que l'aligneur l'écrit dans le fichier complet : sa probabilité et son origine, quand elles existent. */
export type MotNote = MotHorodate & { proba?: number; source?: string };

// ponytail: même forme que `MesureSon` d'`au-creux.ts` (B-07, pas sur cette branche) ; à importer de là au branchement.
export interface MesureSon {
  pasSec: number;
  energieDb: number[];
  silences: { debutSec: number; finSec: number }[];
  parole: { pasSec: number; probabilite: number[] } | null;
}

export const PROBA_BASSE = 0.4;
export const BLANC_SUSPECT_SEC = 0.6;
export const EUH_MAX_SEC = 1.5;

const PAROLE_PROBABLE = 0.5;
const PART_SILENCE = 0.8;
const MOTS_REDITS = 4;
const MOTS_APRES = 12;
/** Une image à 25 i/s : l'arrondi des bornes écarte d'autant deux coupes du même trou. */
const COLLE_SEC = 0.04;
const EPS = 1e-6;

export interface ContexteNote {
  mots: readonly MotNote[];
  mode: "texte" | "libre";
  mesureSon?: MesureSon;
  /** Les essais écartés d'une phrase du texte entendue au moins deux fois (temps de la prise). */
  essaisPhrases: readonly { debutSec: number; finSec: number }[];
}

const milieu = (p: { debutSec: number; finSec: number }) => (p.debutSec + p.finSec) / 2;
const dans = (p: { debutSec: number; finSec: number }, plage: { debutSec: number; finSec: number }) =>
  milieu(p) >= plage.debutSec - EPS && milieu(p) <= plage.finSec + EPS;

type Note = { niveau: NiveauCoupe; raisons: string[] };
const SUR: Note = { niveau: "sur", raisons: [] };
const probable = (raison: string): Note => ({ niveau: "probable", raisons: [raison] });

/** `coupes` : toutes les coupes connues, pour que « les mots gardés qui suivent » ne comptent aucun mot retiré. */
function noterReprise(c: CoupeFacecam, x: ContexteNote, siens: MotNote[], coupes: readonly CoupeFacecam[]): Note {
  if (x.mode === "texte" && siens.length && siens.every((m) => x.essaisPhrases.some((e) => dans(m, e)))) return SUR;
  const formes = (mots: readonly MotNote[]) => mots.filter((m) => !estHesitation(m.mot)).flatMap((m) => tokens(m.mot));
  // Une entrée par MOT (« c'est » fait deux formes mais un seul mot redit).
  const retires = siens.map((m) => formes([m]).join(" ")).filter(Boolean);
  const apres = x.mots.filter((m) => milieu(m) > c.finSec && !estHesitation(m.mot) && !coupes.some((k) => dans(m, k)));
  const suite = ` ${formes(apres.slice(0, MOTS_APRES)).join(" ")} `;
  const redit = retires.some((_, i) => i + MOTS_REDITS <= retires.length && suite.includes(` ${retires.slice(i, i + MOTS_REDITS).join(" ")} `));
  return redit ? SUR : probable("sans-preuve");
}

function noterHesitation(c: CoupeFacecam, x: ContexteNote, siens: MotNote[]): Note {
  if (!siens.length) return probable("sans-preuve");
  // Un « euh » relevé dans le son : sa `proba` de 0 est posée par construction, elle ne dit rien.
  if (siens.every((m) => m.source === "acoustique")) return c.finSec - c.debutSec <= EUH_MAX_SEC + EPS ? SUR : probable("long-euh");
  // Bégaiement d'un ou plusieurs mots : chacun revient à la même place juste après (ou juste avant).
  const dits = siens.filter((m) => !estHesitation(m.mot));
  const n = dits.length;
  const premier = x.mots.indexOf(siens[0]);
  const dernier = x.mots.indexOf(siens[siens.length - 1]);
  const forme = (m: MotNote | undefined) => (m ? tokens(m.mot).join(" ") : "");
  const repete = (voisins: readonly MotNote[]) => voisins.length === n && dits.every((m, k) => memeMot(forme(m), forme(voisins[k])));
  return n === 0 || repete(x.mots.slice(dernier + 1, dernier + 1 + n)) || repete(x.mots.slice(Math.max(0, premier - n), premier))
    ? SUR
    : probable("sans-preuve");
}

function noterSilence(c: CoupeFacecam, x: ContexteNote): Note {
  const duree = c.finSec - c.debutSec;
  const parole = x.mesureSon?.parole;
  if (x.mesureSon && parole) {
    const couvert = x.mesureSon.silences.reduce((s, z) => s + Math.max(0, Math.min(z.finSec, c.finSec) - Math.max(z.debutSec, c.debutSec)), 0);
    let calme = true;
    for (let i = Math.floor(c.debutSec / parole.pasSec + EPS); i < Math.ceil(c.finSec / parole.pasSec - EPS); i++) {
      if ((parole.probabilite[i] ?? 1) >= PAROLE_PROBABLE) calme = false;
    }
    return calme && couvert >= PART_SILENCE * duree - EPS ? SUR : { niveau: "doute", raisons: ["parole-probable"] };
  }
  if (duree <= BLANC_SUSPECT_SEC + EPS) return SUR;
  const avant = x.mots.filter((m) => milieu(m) < milieu(c)).pop();
  const apres = x.mots.find((m) => milieu(m) > milieu(c));
  const malEntendu = [avant, apres].some((m) => m?.proba !== undefined && m.proba < PROBA_BASSE);
  return malEntendu ? probable("mot-mal-entendu") : SUR;
}

function noter(c: CoupeFacecam, x: ContexteNote, coupes: readonly CoupeFacecam[]): Note {
  const siens = x.mots.filter((m) => dans(m, c));
  // Début, fin, consigne : les laisser ferait entendre l'installation ou une consigne.
  const note =
    c.type === "reprise" ? noterReprise(c, x, siens, coupes)
    : c.type === "hesitation" ? noterHesitation(c, x, siens)
    : c.type === "silence" ? noterSilence(c, x)
    : SUR;
  return { niveau: note.niveau, raisons: [...new Set([...(c.raisons ?? []), ...note.raisons])] };
}

/** La note d'une coupe seule (table de la fiche). Les mots sont rangés dans l'ordre de la prise. */
export function noterCoupe(c: CoupeFacecam, x: ContexteNote): { niveau: NiveauCoupe; raisons: string[] } {
  return noter(c, x, [c]);
}

const RANG: Record<NiveauCoupe, number> = { sur: 0, probable: 1, doute: 2 };

/**
 * Sépare les coupes à faire des doutes. Des coupes collées (un même trou découpé) se jugent ensemble : un bloc avec un
 * début, une fin ou une consigne est fait en entier, sinon il prend la note la plus faible. Les coupes faites sortent
 * telles quelles (`niveau` absent, lu « sur ») ; les doutes, triés par début, gardent leur identifiant.
 */
export function trierCoupes(coupes: CoupeFacecam[], x: ContexteNote): { coupes: CoupeFacecam[]; doutes: CoupeFacecam[] } {
  const blocs: CoupeFacecam[][] = [];
  let fin = -Infinity;
  for (const c of [...coupes].sort((a, b) => a.debutSec - b.debutSec)) {
    if (c.debutSec - fin <= COLLE_SEC + EPS) blocs[blocs.length - 1].push(c);
    else blocs.push([c]);
    fin = Math.max(fin, c.finSec);
  }
  const faites: CoupeFacecam[] = [];
  const doutes: CoupeFacecam[] = [];
  const vus = new Set<string>();
  for (const bloc of blocs) {
    const notes = bloc.map((c) => noter(c, x, coupes));
    const niveau = notes.reduce<NiveauCoupe>((pire, n) => (RANG[n.niveau] > RANG[pire] ? n.niveau : pire), "sur");
    if (niveau === "sur" || bloc.some((c) => c.type === "debut" || c.type === "fin" || c.type === "consigne")) {
      faites.push(...bloc);
      continue;
    }
    const duBloc = [...new Set(notes.flatMap((n) => n.raisons))];
    bloc.forEach((c, i) => {
      if (vus.has(c.id)) return;
      vus.add(c.id);
      doutes.push({ ...c, niveau, raisons: notes[i].raisons.length ? notes[i].raisons : duBloc });
    });
  }
  return { coupes: faites, doutes };
}
