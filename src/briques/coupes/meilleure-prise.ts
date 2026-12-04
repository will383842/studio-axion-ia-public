/**
 * BRIQUE COUPES — la MEILLEURE PRISE d'une phrase redite (fiche COUPES-MEILLEURE-PRISE, pièce 1 : la règle pure).
 * PURE : aucun dépôt, aucun réseau, aucune horloge, aucun hasard ; les entrées ne sont jamais modifiées.
 *
 * Aujourd'hui `index.ts` garde la DERNIÈRE occurrence d'une phrase redite (« on garde ainsi le dernier essai complet de
 * chaque phrase »). Cette règle-ci désigne la MEILLEURE : celle qui couvre le plus la phrase, puis celle qui a le moins
 * de mots inachevés, le moins d'hésitations et le moins de pauses ; à égalité totale, la plus tard — c'est-à-dire le
 * comportement actuel.
 *
 * ÉTEINTE : `MEILLEURE_PRISE_ACTIVE` vaut `false` et aucun appelant ne s'en sert ; la chaîne existante est inchangée.
 * Un appelant futur passera l'interrupteur (ou `actif`) pour allumer la règle.
 */
import type { MotHorodate } from "../../domaine/types";
import { estHesitation, estMotInacheve } from "./texte";

/** Interrupteur de la règle : ÉTEINT. Tant qu'il est `false`, la chaîne existante garde la dernière occurrence. */
export const MEILLEURE_PRISE_ACTIVE = false;

/** Un essai (une tentative) d'une phrase redite : sa plage dans la prise, et la part des mots de la phrase reconnus. */
export interface Essai {
  debutSec: number;
  finSec: number;
  /** 0 à 1. */
  couverture: number;
}

/** Ce qui se voit et s'entend mal dans un essai : à réduire d'un essai à l'autre. */
export interface NoteEssai {
  /** Mots d'hésitation (« euh », « hum »…). */
  hesitations: number;
  /** Mots coupés en leur milieu (« impor- », « ré… »). */
  inacheves: number;
  /** Blancs de plus de 0,25 s entre deux mots consécutifs de l'essai. */
  pauses: number;
}

/** Blanc, entre deux mots, au-delà duquel l'essai marque une pause (même seuil que `seuilSilenceSec` des coupes). */
export const SEUIL_PAUSE_SEC = 0.25;

/** Tolérance des comparaisons : les instants viennent de calculs en flottants (0,55 − 0,3 n'est pas 0,25 exactement). */
const EPS = 1e-9;

/** Les mots de la prise ENTIÈREMENT dans la plage de l'essai, dans l'ordre du temps (copie : l'entrée n'est pas touchée). */
function motsDeLEssai(essai: Essai, mots: MotHorodate[]): MotHorodate[] {
  return mots
    .filter((m) => Number.isFinite(m.debutSec) && Number.isFinite(m.finSec) && m.debutSec >= essai.debutSec && m.finSec <= essai.finSec)
    .sort((a, b) => a.debutSec - b.debutSec || a.finSec - b.finSec);
}

/**
 * Note d'un essai : hésitations, mots inachevés et pauses comptés sur les SEULS mots dont `debutSec >= essai.debutSec` et
 * `finSec <= essai.finSec` (les mots à cheval sur un bord ne comptent pas). Une pause est un blanc de plus de 0,25 s
 * entre deux mots consécutifs de l'essai.
 */
export function noterEssai(essai: Essai, mots: MotHorodate[]): NoteEssai {
  const dedans = motsDeLEssai(essai, mots);
  const note: NoteEssai = { hesitations: 0, inacheves: 0, pauses: 0 };
  dedans.forEach((m, i) => {
    if (estHesitation(m.mot)) note.hesitations++;
    if (estMotInacheve(m.mot)) note.inacheves++;
    if (i > 0 && m.debutSec - dedans[i - 1].finSec > SEUIL_PAUSE_SEC + EPS) note.pauses++;
  });
  return note;
}

/**
 * L'essai `a` est-il au moins aussi bon que `b` ? Ordre des critères : couverture la plus haute, puis le moins
 * d'inachevés, d'hésitations et de pauses. L'égalité totale renvoie `true` (au choix appelant de garder le plus tard).
 */
function auMoinsAussiBon(a: Essai, na: NoteEssai, b: Essai, nb: NoteEssai): boolean {
  if (Math.abs(a.couverture - b.couverture) > EPS) return a.couverture > b.couverture;
  if (na.inacheves !== nb.inacheves) return na.inacheves < nb.inacheves;
  if (na.hesitations !== nb.hesitations) return na.hesitations < nb.hesitations;
  if (na.pauses !== nb.pauses) return na.pauses < nb.pauses;
  return true;
}

/**
 * L'indice du meilleur essai dans `essais` (−1 si la liste est vide).
 * `actif !== true` (règle éteinte) : le DERNIER essai, comme aujourd'hui.
 * `actif === true` : couverture la plus haute, puis le moins d'inachevés, puis le moins d'hésitations, puis le moins de
 * pauses, puis le plus TARD. Fonction pure : ni `essais` ni `mots` ne sont modifiés.
 */
export function choisirMeilleurEssai(essais: Essai[], mots: MotHorodate[], actif?: boolean): number {
  if (!essais.length) return -1;
  if (actif !== true) return essais.length - 1;
  const notes = essais.map((e) => noterEssai(e, mots));
  let meilleur = 0;
  // Balayage vers l'avant avec une comparaison NON stricte : à égalité totale, le dernier essai l'emporte.
  for (let i = 1; i < essais.length; i++) if (auMoinsAussiBon(essais[i], notes[i], essais[meilleur], notes[meilleur])) meilleur = i;
  return meilleur;
}
