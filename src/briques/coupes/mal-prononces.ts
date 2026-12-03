/**
 * BRIQUE COUPES — MOTS MAL PRONONCÉS (fiche « coupes-mots-mal-prononces », pièce 1 : SIGNALEMENT PUR, aucune coupe). PUR.
 *
 * Le texte validé est comparé à la transcription LIBRE de la prise (Whisper) : chaque mot du texte que la
 * transcription n'a PAS entendu tel quel est signalé « à réécouter ». `MotHorodate` ne porte aucun score de
 * confiance : on n'en invente donc aucun, on dit seulement « ce mot du texte n'a pas été entendu ici ». C'est un
 * signal, jamais une preuve, jamais une coupe : rien n'est retiré de la prise.
 *
 * Alignement par plus longue sous-suite commune sur les formes comparables (`tokens`) avec la tolérance de `memeMot`
 * (accents, majuscules, ponctuation, accords, fautes de Whisper sur les noms) :
 *  1. mot du texte remplacé par un mot dit → `entendu` = le mot dit, temps de ce mot dit ;
 *  2. mot du texte sans aucun mot dit en face → `entendu` = null, temps = fin du mot aligné précédent
 *     (`debutSec` = `finSec` : on pointe l'instant où le mot aurait dû être dit) ;
 *  3. hésitations (`estHesitation`) et mots dits en plus : ignorés (jamais signalés, jamais pris pour un remplacement).
 * Si moins de la moitié des mots du texte s'alignent (passage non reconnu : dit autrement, autre prise, bruit) ou si
 * l'une des deux entrées est vide, rien n'est signalé (`[]`) : mieux vaut ne rien dire que signaler à tort.
 * `attendu` et `entendu` sont les mots ÉCRITS (texte validé, transcription), pas leurs formes comparables : le
 * signalement se relit tel quel. Entrées jamais modifiées, ne lève jamais, aucun réseau, aucun réglage, aucun hasard.
 */
import type { MotHorodate } from "@/domaine/types";
import { estHesitation, jetonsDits, memeMot, tokens, type JetonDit } from "./texte";

/** Éteint par défaut : seul `true` allume (aucun appelant aujourd'hui). */
export const MOTS_MAL_PRONONCES_ACTIF = false;

/** Part des mots du texte qui doivent s'aligner pour qu'un signalement ait un sens. */
const PART_ALIGNEE_MIN = 0.5;

/** Un mot du texte validé que la transcription libre n'a pas entendu tel quel (à réécouter, jamais à couper). */
export interface MotSuspect {
  /** Le mot du texte validé, tel qu'il est écrit. */
  attendu: string;
  /** Le mot entendu à sa place, ou null si rien n'a été dit à cet endroit. */
  entendu: string | null;
  debutSec: number;
  finSec: number;
}

/** Un mot du texte validé ramené à ses formes comparables (`tokens`), avec le mot écrit d'origine. */
interface FormeTexte {
  forme: string;
  /** « Château, » : le mot tel qu'il est écrit dans le texte validé. */
  brut: string;
}

/**
 * Les formes comparables d'une phrase, chacune rattachée au mot écrit dont elle vient (« l'entreprise » → 2 formes).
 * Les hésitations écrites dans le texte validé (« euh », « hum »…) sont écartées : jamais signalées (règle 3), comme
 * celles de la transcription.
 */
function formesDuTexte(phrase: string): FormeTexte[] {
  return phrase
    .split(/\s+/)
    .filter(Boolean)
    .filter((brut) => !estHesitation(brut))
    .flatMap((brut) => tokens(brut).map((forme) => ({ forme, brut })));
}

/** Un mot dit utilisable : mot écrit et horodatage lisibles (une entrée bancale est écartée, jamais devinée). */
function utilisable(mot: MotHorodate | undefined): mot is MotHorodate {
  return !!mot && typeof mot.mot === "string" && Number.isFinite(mot.debutSec) && Number.isFinite(mot.finSec);
}

/**
 * Appariements (forme du texte, jeton dit) de la plus longue sous-suite commune. À égalité, on avance dans le texte :
 * un mot du texte en trop se signale, un mot dit en trop s'ignore.
 */
function apparier(texte: string[], dits: string[]): [number, number][] {
  const L = Array.from({ length: texte.length + 1 }, () => new Array<number>(dits.length + 1).fill(0));
  for (let i = texte.length - 1; i >= 0; i--)
    for (let j = dits.length - 1; j >= 0; j--)
      L[i][j] = memeMot(texte[i], dits[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const paires: [number, number][] = [];
  for (let i = 0, j = 0; i < texte.length && j < dits.length; ) {
    if (memeMot(texte[i], dits[j])) {
      paires.push([i, j]);
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  return paires;
}

/**
 * Les mots du texte validé que la transcription libre n'a pas entendus tels quels, dans l'ordre du texte.
 * `[]` si le passage n'est pas reconnu (moins de la moitié des mots alignés) ou si une entrée est vide.
 */
export function motsSuspects(phraseTexte: string, motsLibres: MotHorodate[]): MotSuspect[] {
  try {
    if (typeof phraseTexte !== "string" || !Array.isArray(motsLibres) || motsLibres.length === 0) return [];
    const formes = formesDuTexte(phraseTexte);
    if (formes.length === 0) return [];
    const dits: JetonDit[] = jetonsDits(motsLibres, (i) => utilisable(motsLibres[i]) && !estHesitation(motsLibres[i].mot));
    if (dits.length === 0) return [];
    const paires = apparier(
      formes.map((f) => f.forme),
      dits.map((j) => j.forme),
    );
    if (paires.length / formes.length < PART_ALIGNEE_MIN) return [];

    const suspects: MotSuspect[] = [];
    /** Dernier mot dit aligné : repère de temps d'un mot du texte que personne n'a dit. */
    let precedent: MotHorodate | null = null;
    /** Mot manquant : signalé à la fin du mot aligné précédent (début du mot dit suivant s'il n'y a rien avant). */
    const manquant = (brut: string, suivant: MotHorodate | null): MotSuspect => {
      const t = precedent ? precedent.finSec : suivant ? suivant.debutSec : 0;
      return { attendu: brut, entendu: null, debutSec: t, finSec: t };
    };
    let i = 0;
    let j = 0;
    for (const [pi, pj] of [...paires, [formes.length, dits.length] as [number, number]]) {
      const suivant = pi < formes.length && pj < dits.length ? motsLibres[dits[pj].mot] : null;
      if (pi > i) {
        // Entre deux appariements : les mots du texte et les mots dits restés en face se répondent un à un
        // (remplacements) ; les mots du texte qui restent n'ont rien eu en face (manquants) ; les mots dits qui
        // restent ont été dits en plus (ignorés).
        const remplaces = Math.min(pi - i, pj - j);
        for (let k = 0; k < remplaces; k++) {
          const dit = motsLibres[dits[j + k].mot];
          suspects.push({ attendu: formes[i + k].brut, entendu: dit.mot, debutSec: dit.debutSec, finSec: dit.finSec });
        }
        for (let k = remplaces; k < pi - i; k++) suspects.push(manquant(formes[i + k].brut, suivant));
      }
      if (pi < formes.length) precedent = motsLibres[dits[pj].mot];
      i = pi + 1;
      j = pj + 1;
    }
    return suspects;
  } catch {
    return [];
  }
}
