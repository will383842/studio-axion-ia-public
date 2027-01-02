/**
 * BRIQUE COUPES (plan facecam v4, lot B ; EXIGENCES-WILL n° 6 et 7). PURE : aucun dépôt, aucun réseau.
 *
 * À partir de la transcription horodatée au mot de la PRISE D'ORIGINE (jamais modifiée), elle propose les passages à
 * retirer ; tout se rétablit d'un toucher (rétablir = assemblage seul).
 *  1. consignes « Monteur, … » repérées AVANT tout le reste, y compris dans les passages jetés (type `consigne`) ;
 *  2. avec le texte validé : chaque phrase est retrouvée dans la prise, et on garde sa DERNIÈRE occurrence complète
 *     (les essais abandonnés ou refaits sont des `reprise`) ; ce qui précède la première phrase est le `debut` à jeter,
 *     ce qui suit la dernière est la `fin` à jeter. Si trop peu de phrases sont retrouvées : bascule en vidéo libre ;
 *  3. sans texte (vidéo libre) : bavardage d'installation en début et en fin, redémarrages (« pardon », « je
 *     recommence », début de phrase répété) ;
 *  4. dans ce qui reste : « euh », mots bégayés et mots inachevés (`hesitation`) ;
 *  4 bis. (V6) aucune phrase en double : une suite d'au moins 4 mots redite à moins de 10 s est coupée la première
 *     fois (`reprise`), sauf si le texte validé la contient lui-même deux fois (répétition voulue) ;
 *  5. blancs de plus de 0,25 s ramenés à 0,10 s (dans une phrase) ou 0,15 s (entre deux phrases) ; une « chute » de
 *     0,35-0,6 s est gardée avant une phrase forte, 2 fois au plus par vidéo ;
 *  2 bis. mode texte : une reprise ABSORBÉE par l'alignement forcé (mots étirés, trous en pleine phrase) est retrouvée
 *     (`absorbees.ts`) ; la première tentative devient une `reprise` et les mots sont recalés sur la prise complète ;
 *  6. on coupe toujours entre deux mots, jamais dans un mot, bornes calées sur les images (25 i/s) ; on garde 3 images
 *     avant le premier mot et 7 images après le dernier (v4 n° 23 : fin 6 à 8 images après le dernier mot) ;
 *  7. (10/10) une phrase non retrouvée telle quelle mais DITE AUTREMENT à sa place (entre ses voisines retrouvées,
 *     passage gardé, assez de mots en commun) n'est plus « manquante » : les sous-titres y prennent les mots dits.
 */
import type { CoupeFacecam } from "@/domaine/facecam";
import type { MotHorodate } from "@/domaine/types";
import { reprisesAbsorbees } from "./absorbees";
import { recalerCoupesAuCreux, type MesureSon } from "./au-creux";
import { trierCoupes } from "./confiance";
import { reperesConsignes, type ConsigneReperee } from "./consignes";
import { corrigerLexique } from "./lexique";
import { motsSuspects, type MotSuspect } from "./mal-prononces";
import { choisirMeilleurEssai } from "./meilleure-prise";
import { passagesImprovises, reprisesPartielles } from "./raccord-reprise";
import { estRepetitionVoulue, jugerMarqueur, jugerMotDHesitation } from "./repetitions-voulues";
import { coupeDuBlanc, finirAuRythme, RYTHMES_COUPES, type RythmeCoupes } from "./rythme-coupes";
import { estHesitation, estMotInacheve, finitPhrase, jetonsDits, memeMot, normaliser, occurrences, phrasesDuTexte, tokens, type Occurrence } from "./texte";

export { reperesConsignes, versConsignesFacecam, type ConsigneReperee } from "./consignes";
export { phrasesDuTexte, normaliser } from "./texte";
export { corrigerLexique, LEXIQUE_MARQUE } from "./lexique";
export { reprisesAbsorbees, REGLES_ABSORBEES, type RepriseAbsorbee } from "./absorbees";

export const VERSION_BRIQUE_COUPES = "coupes-1";

export interface ReglesCoupes {
  /** Un blanc plus long est raccourci (v4 n° 18 : 0,25 s). */
  seuilSilenceSec: number;
  /** Respiration gardée : dans une phrase, puis entre deux phrases (v4 n° 18 : 0,10 à 0,15 s). */
  respirationSec: [number, number];
  /** Avant le premier mot gardé (3 images) et après le dernier (7 images). */
  margeDebutSec: number;
  margeFinSec: number;
  /** Chute gardée avant une phrase forte : au moins, au plus. */
  chuteSec: [number, number];
  chutesMax: number;
  imagesParSec: number;
  /** Part des phrases du texte à retrouver ; en dessous, la vidéo est montée comme une vidéo libre. */
  phrasesTrouveesMin: number;
  /** GV2-27 : fin (et début) mal entendus d'une prise lue : les mots dits collés à la dernière (première) phrase sont gardés. */
  garderBordsMalEntendus: boolean;
  /** GV2-27 : « une phrase par ligne » sans ponctuation : les retours à la ligne ouvrent aussi une phrase. */
  phrasesParLigne: boolean;
  /** GV2-27 : la première et la dernière phrase, et une suite de phrases non retrouvées, peuvent être « dites autrement ». */
  diteAutrementAuxBords: boolean;
  /** GV2-27 : vidéo libre, le bavardage et les reprises ne retirent plus une phrase réellement dite. */
  bavardageStrict: boolean;
  /** COUPES-MEILLEURE-PRISE : entre plusieurs essais COMPLETS d'une phrase, garder le meilleur (meilleure-prise.ts) au lieu du dernier. Éteint par défaut. */
  meilleurePrise: boolean;
  /** COUPES-MOTS-MAL-PRONONCES : signaler, phrase par phrase, les mots du texte que la transcription libre n'a pas entendus tels quels. Éteint par défaut. */
  motsMalPrononces: boolean;
  /** B-10 : seule une coupe sûre est faite, les autres deviennent des doutes (confiance.ts). Absent : éteint. */
  niveauxDeConfiance?: boolean;
  /** B-07 : chaque coupe est posée au creux du son (au-creux.ts), avec `mesureSon`. Absent : éteint. */
  coupeAuCreux?: boolean;
  /** B-08 : marges et rythme des coupes (rythme-coupes.ts). Absent : les durées d'aujourd'hui. */
  rythmeCoupes?: RythmeCoupes;
  /** B-09a : ne plus couper les mots voulus (repetitions-voulues.ts) ; dans le doute, signaler. Absent : éteint. */
  fauxPositifs?: boolean;
  /** B-09b : meilleure prise, raccord d'une reprise partielle, phrase improvisée gardée (raccord-reprise.ts). Absent : éteint. */
  reprisesAvecTexte?: boolean;
}

export const REGLES_COUPES_PAR_DEFAUT: ReglesCoupes = {
  seuilSilenceSec: 0.25,
  respirationSec: [0.1, 0.15],
  margeDebutSec: 0.12,
  margeFinSec: 0.28,
  chuteSec: [0.35, 0.6],
  chutesMax: 2,
  imagesParSec: 25,
  phrasesTrouveesMin: 0.6,
  garderBordsMalEntendus: false,
  phrasesParLigne: false,
  diteAutrementAuxBords: false,
  bavardageStrict: false,
  meilleurePrise: false,
  motsMalPrononces: false,
};

export interface EntreeCoupes {
  /** Transcription horodatée au mot de toute la prise (temps de la prise d'origine). */
  mots: MotHorodate[];
  dureeSec: number;
  /** Texte validé (mode « je lis ») ; absent : vidéo libre. */
  texteValide?: string;
  /** Index des phrases fortes (phrases du texte, ou phrases dites en vidéo libre) choisies ailleurs (Claude, D2). */
  phrasesFortes?: number[];
  /**
   * Transcription LIBRE facultative (Whisper, temps de la prise), quand `mots` vient d'un alignement forcé du texte :
   * elle situe exactement le départ d'une reprise absorbée. Absente : départ estimé au débit de la personne.
   */
  motsLibres?: MotHorodate[];
  /** Mesure du son écrite par l'aligneur ; lue seulement si `coupeAuCreux` est allumé. */
  mesureSon?: MesureSon;
  regles?: Partial<ReglesCoupes>;
}

/** Nouveaux temps d'un mot recalé sur la prise complète d'une reprise absorbée (repéré par son mot et son ancien début). */
export interface RecalageMot {
  mot: string;
  avantSec: number;
  debutSec: number;
  finSec: number;
}

export interface Intervalle {
  debutSec: number;
  finSec: number;
}

/** Une phrase du texte validé, retrouvée (ou non) dans la prise. */
export interface PhraseRetrouvee {
  index: number;
  texte: string;
  /** Occurrence gardée (temps de la prise), absente si la phrase n'a pas été retrouvée. */
  debutSec?: number;
  finSec?: number;
  couverture: number;
  /** Nombre d'essais entendus (1 = dite une fois ; 2 et plus = reprise). */
  essais: number;
  /**
   * (10/10) Phrase non retrouvée telle quelle mais DITE AUTREMENT à sa place, passage gardé au montage : ses temps
   * (prise), la part des mots du texte entendus, et les mots dits (lexique de marque appliqué) pour les sous-titres.
   */
  diteAutrement?: { debutSec: number; finSec: number; recouvrement: number; texteDit: string };
}

export interface PlanCoupes {
  version: string;
  mode: "texte" | "libre";
  /** Le texte validé n'a pas été retrouvé : bascule en vidéo libre (état « texte non retrouvé »). */
  texteNonRetrouve: boolean;
  /** Coupes proposées, triées, sans chevauchement (temps de la prise). */
  coupes: CoupeFacecam[];
  /** Passages gardés : le complément des coupes. */
  gardes: Intervalle[];
  consignes: ConsigneReperee[];
  /** Mode texte : chaque phrase du texte et l'occurrence gardée. */
  phrases: PhraseRetrouvee[];
  /** Chutes gardées avant une phrase forte (temps de la prise). */
  chutes: Intervalle[];
  /** Mode texte : mots recalés après une reprise absorbée (à appliquer aux mots de la prise : `appliquerRecalages`). */
  recalages: RecalageMot[];
  /** Mots à réécouter (signal, jamais une coupe). Absent : règle éteinte, pas de transcription libre, ou rien à signaler. */
  motsSuspects?: { phrase: number; mots: MotSuspect[] }[];
  /** Passages signalés, jamais retirés (niveau et raisons). Absent : aucun. */
  doutes?: CoupeFacecam[];
  dureeSourceSec: number;
  dureeSortieSec: number;
}

type Statut = "garde" | Exclude<CoupeFacecam["type"], "silence">;

const arrondi = (x: number) => +x.toFixed(3);

/** B-09a : un passage qu'on n'ose pas retirer (index des mots) ; il reste dans la vidéo et il est signalé. */
interface DouteDeMots {
  type: "hesitation" | "reprise";
  idx: number[];
  raison: string;
}

/* ------------------------------------------------------------------ */
/* Mode texte : dernière occurrence complète de chaque phrase          */
/* ------------------------------------------------------------------ */

interface ChoixTexte {
  phrases: PhraseRetrouvee[];
  /** Pour chaque phrase retrouvée : premier et dernier mot (index de la transcription). */
  bornes: ({ premier: number; dernier: number } | null)[];
  /**
   * COUPES-MEILLEURE-PRISE : index (dans `mots`) des mots des essais COMPLETS non choisis situés APRÈS l'essai choisi de
   * la même phrase. Vide si la règle est éteinte, ou si l'essai choisi est le dernier.
   */
  ecartes: number[];
  /** B-10 : les essais non choisis d'une phrase entendue au moins deux fois (temps de la prise). */
  essais: Intervalle[];
}

function choisirOccurrences(mots: MotHorodate[], texte: string, exclus: Set<number>, parLigne = false, meilleurePrise = false, voulus: ReadonlySet<number> = new Set()): ChoixTexte {
  const phrasesTexte = parLigne ? phrasesDuTexte(texte, { parLigne: true }) : phrasesDuTexte(texte);
  const dits = jetonsDits(mots, (i) => !exclus.has(i) && (!estHesitation(mots[i].mot) || voulus.has(i)));
  const occ = phrasesTexte.map((p) => occurrences(tokens(p), dits));
  const choix: (Occurrence | null)[] = phrasesTexte.map(() => null);
  const ecartes: number[] = [];
  // À rebours : la dernière phrase prend sa dernière occurrence complète, chaque phrase précédente la dernière qui
  // finit avant le départ de la suivante. On garde ainsi le dernier essai complet de chaque phrase.
  let limite = dits.length;
  for (let j = phrasesTexte.length - 1; j >= 0; j--) {
    const possibles = occ[j].filter((o) => o.fin < limite);
    const completes = possibles.filter((o) => o.complete).sort((a, b) => b.debut - a.debut);
    let complete = completes[0];
    if (meilleurePrise && completes.length > 1) {
      // Ordre chronologique : à égalité totale, choisirMeilleurEssai rend le dernier = comportement actuel.
      const ordre = [...completes].reverse();
      const k = choisirMeilleurEssai(ordre.map((o) => ({ debutSec: mots[dits[o.debut].mot].debutSec, finSec: mots[dits[o.fin].mot].finSec, couverture: o.couverture })), mots, true);
      if (k >= 0) complete = ordre[k];
      for (let e = k + 1; e < ordre.length; e++) {
        const o = ordre[e];
        for (let i = dits[o.debut].mot; i <= dits[o.fin].mot; i++) ecartes.push(i);
      }
    }
    const meilleure = complete ?? possibles.filter((o) => o.couverture >= 0.5).sort((a, b) => b.couverture - a.couverture || b.debut - a.debut)[0];
    if (!meilleure) continue;
    choix[j] = meilleure;
    limite = meilleure.debut;
  }
  const essais = occ.flatMap((liste, j) => {
    const o = choix[j];
    if (!o || liste.length < 2) return [];
    return liste.filter((x) => x.fin < o.debut || x.debut > o.fin).map((x) => ({ debutSec: mots[dits[x.debut].mot].debutSec, finSec: mots[dits[x.fin].mot].finSec }));
  });
  return {
    phrases: phrasesTexte.map((texteP, index) => {
      const o = choix[index];
      return {
        index,
        texte: texteP,
        ...(o ? { debutSec: mots[dits[o.debut].mot].debutSec, finSec: mots[dits[o.fin].mot].finSec } : {}),
        couverture: o ? +o.couverture.toFixed(2) : 0,
        essais: occ[index].length,
      };
    }),
    bornes: choix.map((o) => (o ? { premier: dits[o.debut].mot, dernier: dits[o.fin].mot } : null)),
    ecartes,
    essais,
  };
}

/** Blanc à partir duquel deux mots ne font plus la même phrase dite (seuil de `phrasesDites`). */
const BLANC_PHRASE_SEC = 0.7;

/**
 * GV2-27 (`garderBordsMalEntendus`) : la dernière phrase retrouvée est « complète » dès son avant-dernier mot ; un mot
 * mal entendu à la fin (« nous » pour « vous ») serait jeté. On étend la borne aux mots dits qui la suivent SANS blanc
 * (moins de 0,7 s entre deux mots), tant que leur nombre ne dépasse pas celui des mots que la phrase n'a pas retrouvés.
 * Même chose, à l'envers, au début pour la première phrase retrouvée. Les bornes sont modifiées sur place.
 */
function etendreBordsMalEntendus(mots: MotHorodate[], texte: string, exclus: Set<number>, bornes: ChoixTexte["bornes"], parLigne: boolean): void {
  const phrases = phrasesDuTexte(texte, parLigne ? { parLigne: true } : undefined);
  const compte = (i: number) => !exclus.has(i) && !estHesitation(mots[i].mot);
  const manquants = (j: number) => {
    const b = bornes[j]!;
    const entendus = mots.slice(b.premier, b.dernier + 1).filter((_, k) => compte(b.premier + k)).flatMap((m) => tokens(m.mot)).length;
    return Math.max(0, tokens(phrases[j]).length - entendus);
  };
  const dernierJ = bornes.reduce((acc, b, j) => (b ? j : acc), -1);
  if (dernierJ >= 0) {
    const b = bornes[dernierJ]!;
    const suite: number[] = [];
    for (let i = b.dernier + 1; i < mots.length && !exclus.has(i) && mots[i].debutSec - mots[i - 1].finSec < BLANC_PHRASE_SEC; i++) {
      suite.push(i);
      if (finitPhrase(mots[i].mot)) break;
    }
    const n = suite.filter(compte).length;
    if (suite.length && n > 0 && n <= manquants(dernierJ)) b.dernier = suite[suite.length - 1];
  }
  const premierJ = bornes.findIndex((b) => b);
  if (premierJ >= 0) {
    const b = bornes[premierJ]!;
    const suite: number[] = [];
    for (let i = b.premier - 1; i >= 0 && !exclus.has(i) && mots[i + 1].debutSec - mots[i].finSec < BLANC_PHRASE_SEC && !finitPhrase(mots[i].mot); i--) suite.push(i);
    const n = suite.filter(compte).length;
    if (suite.length && n > 0 && n <= manquants(premierJ)) b.premier = suite[suite.length - 1];
  }
}

/** Mots gardés regardés après un passage écarté pour y chercher son début redit (≈ une à deux phrases). */
const PORTEE_REDITE = 40;

/**
 * Dans le doute, on GARDE (une phrase de trop vaut mieux qu'une phrase perdue). Un passage écarté entre deux phrases
 * retrouvées n'est une `reprise` que s'il est RÉELLEMENT redit ensuite : ses premiers mots (3 au plus) reviennent tels
 * quels dans ce qui est gardé juste après — tout de suite (« Si vous sentez que… / Si vous sentez que du temps… »), ou
 * un peu plus loin pour un passage d'au moins 2 mots. Sinon c'est une phrase dite une seule fois que l'alignement n'a
 * pas su rattacher (mots mal entendus, fin mal transcrite, « ? » isolé) : elle reste.
 */
function garderCeQuiNEstPasRedit(mots: MotHorodate[], statut: Statut[], exclus: Set<number>): void {
  const compte = (i: number) => !exclus.has(i) && !estHesitation(mots[i].mot);
  let i = 0;
  while (i < mots.length) {
    if (statut[i] !== "reprise") {
      i++;
      continue;
    }
    let f = i;
    while (f + 1 < mots.length && (statut[f + 1] === "reprise" || exclus.has(f + 1))) f++;
    const passage = jetonsDits(mots.slice(i, f + 1), (k) => compte(i + k)).map((j) => j.forme);
    const suite: string[] = [];
    for (let k = f + 1; k < mots.length && suite.length < PORTEE_REDITE; k++) {
      if (statut[k] === "garde" && compte(k)) suite.push(...tokens(mots[k].mot));
    }
    const n = Math.min(3, passage.length);
    const reditA = (p: number) => passage.slice(0, n).every((forme, k) => p + k < suite.length && memeMot(forme, suite[p + k]));
    const redit = n > 0 && (reditA(0) || (n >= 2 && suite.some((_, p) => p > 0 && reditA(p))));
    if (!redit) for (let k = i; k <= f; k++) if (statut[k] === "reprise") statut[k] = "garde";
    i = f + 1;
  }
}

/* ------------------------------------------------------------------ */
/* Mode libre : bavardage, redémarrages                                */
/* ------------------------------------------------------------------ */

const BAVARDAGE_DEBUT = /^(ok|okay|bon|alors|allez|attends?|c ?est bon|c ?est parti|ca tourne|ca enregistre|on y va|vas ?y|action|top|je commence|on commence|c ?est bon ca tourne|ca marche|test|un deux)\b/;
const BAVARDAGE_FIN = /^(voila|c ?est bon|coupe|coupez|stop|termine|c ?est fini|ok|okay|et voila|bon)\b/;
const MARQUEURS_REPRISE = /\b(pardon|je recommence|je reprends|on recommence|on reprend|je refais|attendez|attends|non pardon|zut|mince)\b/;

function phrasesDites(mots: MotHorodate[], exclus: Set<number>): number[][] {
  const phrases: number[][] = [];
  let cour: number[] = [];
  let precedent = -1;
  mots.forEach((m, i) => {
    if (exclus.has(i)) return;
    if (cour.length && precedent >= 0 && m.debutSec - mots[precedent].finSec >= 0.7) {
      phrases.push(cour);
      cour = [];
    }
    cour.push(i);
    precedent = i;
    if (finitPhrase(m.mot)) {
      phrases.push(cour);
      cour = [];
    }
  });
  if (cour.length) phrases.push(cour);
  return phrases;
}

const formeDe = (mots: MotHorodate[], idx: number[]) => idx.map((i) => tokens(mots[i].mot).join(" ")).join(" ").trim();

/** GV2-27 : la phrase n'est faite QUE de mots de la liste de bavardage (« Ok c'est bon. »). */
function toutEstDeLaListe(re: RegExp, forme: string): boolean {
  const liste = re.source.slice(1, -2);
  return new RegExp(`^${liste}\\b(?:\\s+${liste}\\b)*$`).test(forme);
}

const BLANC_BAVARDAGE_SEC = 0.8;

function statutsLibres(mots: MotHorodate[], statut: Statut[], exclus: Set<number>, strict = false, faux?: { silenceSec: number; doutes: DouteDeMots[] }): number[][] {
  const phrases = phrasesDites(mots, exclus);
  const marquer = (idx: number[], s: Statut) => idx.forEach((i) => (statut[i] = s));
  // GV2-27 (bavardageStrict) : une phrase n'est du bavardage que si elle est faite UNIQUEMENT de mots de la liste (4 mots
  // au plus) ou séparée du reste par un blanc d'au moins 0,8 s (après elle pour l'installation du début, avant elle pour la fin).
  const blancEntre = (a: number[], b: number[]) => mots[b[0]].debutSec - mots[a[a.length - 1]].finSec;
  const bavardageDebut = (p: number) => !strict || (tokens(formeDe(mots, phrases[p])).length <= 4 && toutEstDeLaListe(BAVARDAGE_DEBUT, formeDe(mots, phrases[p]))) || blancEntre(phrases[p], phrases[p + 1]) >= BLANC_BAVARDAGE_SEC;
  const bavardageFin = (p: number) => !strict || (tokens(formeDe(mots, phrases[p])).length <= 4 && toutEstDeLaListe(BAVARDAGE_FIN, formeDe(mots, phrases[p]))) || blancEntre(phrases[p - 1], phrases[p]) >= BLANC_BAVARDAGE_SEC;
  // Bavardage d'installation (phrases courtes du début et de la fin).
  let p0 = 0;
  while (p0 < phrases.length - 1 && phrases[p0].length <= 8 && BAVARDAGE_DEBUT.test(formeDe(mots, phrases[p0])) && bavardageDebut(p0)) marquer(phrases[p0++], "debut");
  let p1 = phrases.length - 1;
  while (p1 > p0 && phrases[p1].length <= 6 && BAVARDAGE_FIN.test(formeDe(mots, phrases[p1])) && bavardageFin(p1)) marquer(phrases[p1--], "fin");
  for (let p = p0; p <= p1; p++) {
    const idx = phrases[p];
    const forme = formeDe(mots, idx);
    const suivante = p < p1 ? tokens(formeDe(mots, phrases[p + 1])) : [];
    const t = tokens(forme);
    // Début de phrase répété : « Si vous sentez que… / Si vous sentez que du temps vous échappe. »
    const prefixe = Math.min(3, t.length);
    const inachevee = !strict || !finitPhrase(mots[idx[idx.length - 1]].mot) || estMotInacheve(mots[idx[idx.length - 1]].mot) || t.length + 3 <= suivante.length;
    if (inachevee && suivante.length >= prefixe && prefixe >= 2 && t.slice(0, prefixe).every((x, k) => x === suivante[k]) && t.length <= suivante.length + 2) {
      marquer(idx, "reprise");
      continue;
    }
    const m = MARQUEURS_REPRISE.exec(forme);
    if (!m) continue;
    // Les mots du marqueur, et ceux qui le précèdent dans la phrase.
    const avantMarqueur = tokens(forme.slice(0, m.index)).length;
    const finMarqueur = avantMarqueur + tokens(m[0]).length;
    const jusquAuMarqueur: number[] = [];
    const marqueur: number[] = [];
    let lus = 0;
    for (const i of idx) {
      jusquAuMarqueur.push(i);
      lus += tokens(mots[i].mot).length;
      if (lus > avantMarqueur) marqueur.push(i);
      if (lus >= finMarqueur) break;
    }
    // 5 mots au plus (« Pardon, je recommence. ») : la phrase et celle d'avant (abandonnée) sont retirées. Marqueur au
    // milieu : du début de la phrase jusqu'au marqueur compris.
    const courte = t.length <= 5;
    const passage = courte ? [...(p > p0 && statut[phrases[p - 1][0]] === "garde" ? phrases[p - 1] : []), ...idx] : jusquAuMarqueur;
    // B-09a : un « attendez » ou un « pardon » sans preuve ne retire rien.
    if (faux) {
      const suite: number[] = [];
      for (let i = marqueur[marqueur.length - 1] + 1; i < mots.length && suite.length < 12; i++) if (!exclus.has(i)) suite.push(i);
      if (jugerMarqueur(mots, passage, marqueur, suite, faux) !== "ratee") {
        faux.doutes.push({ type: "reprise", idx: passage, raison: "marqueur" });
        continue;
      }
    }
    marquer(passage, "reprise");
  }
  return phrases;
}

/* ------------------------------------------------------------------ */
/* Hésitations dans ce qui est gardé                                   */
/* ------------------------------------------------------------------ */

function marquerHesitations(mots: MotHorodate[], statut: Statut[], faux?: { texteValide?: string; silenceSec: number; doutes: DouteDeMots[] }): void {
  const gardes = statut.map((s, i) => (s === "garde" ? i : -1)).filter((i) => i >= 0);
  for (const i of gardes) {
    const verdict = faux ? jugerMotDHesitation(mots, i, faux) : null;
    if (verdict === "coupe" || (verdict === null && (estHesitation(mots[i].mot) || estMotInacheve(mots[i].mot)))) statut[i] = "hesitation";
  }
  // Bégaiement : « le le », « il faut il faut » → le premier est retiré.
  const restants = statut.map((s, i) => (s === "garde" ? i : -1)).filter((i) => i >= 0);
  for (const taille of [2, 1]) {
    for (let k = 0; k + 2 * taille <= restants.length; k++) {
      const a = restants.slice(k, k + taille);
      const b = restants.slice(k + taille, k + 2 * taille);
      if (a.some((i) => statut[i] !== "garde") || b.some((i) => statut[i] !== "garde")) continue;
      const fa = a.map((i) => normaliser(mots[i].mot)).join(" ");
      const fb = b.map((i) => normaliser(mots[i].mot)).join(" ");
      const proches = mots[b[0]].debutSec - mots[a[taille - 1]].finSec < 0.6;
      if (fa && fa === fb && proches && (taille > 1 || fa.length <= 4) && !finitPhrase(mots[a[taille - 1]].mot)) {
        const verdict = faux ? estRepetitionVoulue(restants.map((i) => mots[i]), k, faux.texteValide, taille as 1 | 2) : "ratee";
        if (verdict === "ratee") a.forEach((i) => (statut[i] = "hesitation"));
        else if (verdict === "doute") faux!.doutes.push({ type: "hesitation", idx: a, raison: "repetition" });
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Phrases en double (V6 P0 n° 8)                                      */
/* ------------------------------------------------------------------ */

export const REGLES_DOUBLES = {
  /** Une redite compte à partir de 4 mots identiques à la suite. */
  motsMin: 4,
  /** … dite à moins de 10 s (entre la fin de la première et le début de la seconde). */
  ecartMaxSec: 10,
} as const;

/** Une suite de mots dite deux fois : index des mots de la première et de la seconde fois. */
export interface Double {
  premier: number[];
  second: number[];
  texte: string;
}

/** Suites de `motsMin` formes que le texte validé contient lui-même deux fois (répétition voulue : jamais coupée). */
function repetitionsVoulues(texte: string | undefined): Set<string> {
  const voulues = new Set<string>();
  if (!texte) return voulues;
  const t = tokens(texte);
  const vues = new Map<string, number>();
  for (let i = 0; i + REGLES_DOUBLES.motsMin <= t.length; i++) {
    const cle = t.slice(i, i + REGLES_DOUBLES.motsMin).join(" ");
    vues.set(cle, (vues.get(cle) ?? 0) + 1);
    if ((vues.get(cle) ?? 0) >= 2) voulues.add(cle);
  }
  return voulues;
}

/**
 * Suites de mots dites deux fois parmi les mots `gardes` (index, dans l'ordre), hésitations ignorées. La plus longue
 * suite commune est prise (au moins `motsMin` formes) ; la seconde fois commence au plus `ecartMaxSec` après la fin de
 * la première, et les deux ne se chevauchent pas.
 */
function doublesParmi(mots: MotHorodate[], gardes: number[], texteValide?: string): Double[] {
  const voulues = repetitionsVoulues(texteValide);
  // Une forme par jeton (« l'entreprise » → « l », « entreprise »), rattachée à son mot.
  const seq: { mot: number; forme: string }[] = [];
  for (const i of gardes) if (!estHesitation(mots[i].mot)) for (const f of tokens(mots[i].mot)) seq.push({ mot: i, forme: f });
  const doubles: Double[] = [];
  const pris = new Set<number>();
  for (let a = 0; a < seq.length; a++) {
    if (pris.has(a)) continue;
    let meilleur: { b: number; n: number } | null = null;
    for (let b = a + REGLES_DOUBLES.motsMin; b < seq.length; b++) {
      if (mots[seq[b].mot].debutSec - mots[seq[a].mot].finSec > REGLES_DOUBLES.ecartMaxSec + 30) break;
      let n = 0;
      while (a + n < b && b + n < seq.length && seq[a + n].forme === seq[b + n].forme) n++;
      if (n < REGLES_DOUBLES.motsMin) continue;
      const finPremier = mots[seq[a + n - 1].mot].finSec;
      if (mots[seq[b].mot].debutSec - finPremier > REGLES_DOUBLES.ecartMaxSec) continue;
      if (seq.slice(a, a + n).map((x) => x.forme).some((_, k, f) => k + REGLES_DOUBLES.motsMin <= f.length && voulues.has(f.slice(k, k + REGLES_DOUBLES.motsMin).join(" ")))) continue;
      if (!meilleur || n > meilleur.n) meilleur = { b, n };
    }
    if (!meilleur) continue;
    const premier = [...new Set(seq.slice(a, a + meilleur.n).map((x) => x.mot))];
    const second = [...new Set(seq.slice(meilleur.b, meilleur.b + meilleur.n).map((x) => x.mot))];
    if (premier.some((i) => second.includes(i))) continue;
    doubles.push({ premier, second, texte: premier.map((i) => mots[i].mot).join(" ") });
    for (let k = a; k < a + meilleur.n; k++) pris.add(k);
    for (let k = meilleur.b; k < meilleur.b + meilleur.n; k++) pris.add(k);
  }
  return doubles;
}

/**
 * Suites de mots entendues DEUX FOIS dans le montage (`gardes` : passages gardés de la prise) : le contrôle « aucune
 * phrase en double » (EXIGENCES-WILL l. 27).
 */
export function doublesDansLesGardes(mots: MotHorodate[], gardes: Intervalle[], texteValide?: string): Double[] {
  const dedans = (m: MotHorodate) => gardes.some((g) => (m.debutSec + m.finSec) / 2 >= g.debutSec - 1e-6 && (m.debutSec + m.finSec) / 2 <= g.finSec + 1e-6);
  return doublesParmi(mots, mots.map((m, i) => (dedans(m) ? i : -1)).filter((i) => i >= 0), texteValide);
}

/* ------------------------------------------------------------------ */
/* Phrases dites autrement (10/10)                                     */
/* ------------------------------------------------------------------ */

export const REGLES_DITE_AUTREMENT = {
  /** Part des mots de la phrase du texte entendus dans le passage, dans l'ordre. */
  recouvrementMin: 0.5,
  /** Part des mots dits du passage qui viennent de la phrase (un long passage sans rapport n'est pas la phrase). */
  precisionMin: 0.5,
} as const;

/** Plus longue sous-suite commune de deux suites de formes (mots proches acceptés : « possible » / « possibles »). */
function communs(a: string[], b: string[]): number {
  let prec = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cour = [0];
    for (let j = 1; j <= b.length; j++) cour[j] = memeMot(a[i - 1], b[j - 1]) ? prec[j - 1] + 1 : Math.max(prec[j], cour[j - 1]);
    prec = cour;
  }
  return prec[b.length];
}

/** Mots dits d'un passage, mis au propre pour les sous-titres : lexique de marque, majuscule et ponctuation finale du texte. */
function texteDitPropre(mots: string[], phraseTexte: string): string {
  const m = corrigerLexique(mots.filter((x) => tokens(x).length));
  if (!m.length) return "";
  if (/^[A-ZÀ-Ý]/.test(phraseTexte.trim())) m[0] = m[0].charAt(0).toUpperCase() + m[0].slice(1);
  const fin = /[.?!…]+["»”]?$/.exec(phraseTexte.trim())?.[0];
  const n = m.length - 1;
  if (fin) m[n] = m[n].replace(/[\s ]*[?!:;,.…]+$/, "") + (/^[?!]/.test(fin) ? ` ${fin}` : fin);
  return m.join(" ");
}

/**
 * Une phrase du texte non retrouvée, seule entre deux phrases retrouvées, est « dite autrement » quand le passage
 * GARDÉ entre ses voisines en reprend assez de mots dans l'ordre (et ne dit pas surtout autre chose). Rien ne change
 * aux coupes : la phrase garde `debutSec` absent ; seul l'état et le texte des sous-titres sont ajoutés.
 */
function reconnaitreDitesAutrement(mots: MotHorodate[], statut: Statut[], phrases: PhraseRetrouvee[], bornes: ChoixTexte["bornes"], auxBords = false): PhraseRetrouvee[] {
  if (auxBords) return reconnaitreDitesAutrementAuxBords(mots, statut, phrases, bornes);
  return phrases.map((p, j) => {
    const avant = bornes[j - 1];
    const apres = bornes[j + 1];
    if (bornes[j] || !avant || !apres) return p;
    const idx = range(avant.dernier + 1, apres.premier).filter((i) => statut[i] === "garde" && !estHesitation(mots[i].mot) && !estMotInacheve(mots[i].mot) && tokens(mots[i].mot).length);
    if (!idx.length) return p;
    const dits = idx.flatMap((i) => tokens(mots[i].mot));
    const attendus = tokens(p.texte);
    const n = communs(attendus, dits);
    const recouvrement = n / Math.max(1, attendus.length);
    if (recouvrement < REGLES_DITE_AUTREMENT.recouvrementMin || n / dits.length < REGLES_DITE_AUTREMENT.precisionMin) return p;
    const texteDit = texteDitPropre(idx.map((i) => mots[i].mot), p.texte);
    if (!texteDit) return p;
    return { ...p, diteAutrement: { debutSec: mots[idx[0]].debutSec, finSec: mots[idx[idx.length - 1]].finSec, recouvrement: +recouvrement.toFixed(2), texteDit } };
  });
}

/** Les mots d'un bord de prise sans le bavardage d'installation (début) ou de fin (« Voilà, c'est bon, coupe. »), phrase par phrase. */
function sansBavardageDeBord(mots: MotHorodate[], idx: number[], debut: boolean): number[] {
  const groupes: number[][] = [];
  let cour: number[] = [];
  idx.forEach((i, k) => {
    if (cour.length && (k > 0 && mots[i].debutSec - mots[idx[k - 1]].finSec >= BLANC_PHRASE_SEC)) {
      groupes.push(cour);
      cour = [];
    }
    cour.push(i);
    if (finitPhrase(mots[i].mot)) {
      groupes.push(cour);
      cour = [];
    }
  });
  if (cour.length) groupes.push(cour);
  if (debut) while (groupes.length && BAVARDAGE_DEBUT.test(formeDe(mots, groupes[0]))) groupes.shift();
  else while (groupes.length && BAVARDAGE_FIN.test(formeDe(mots, groupes[groupes.length - 1]))) groupes.pop();
  return groupes.flat();
}

/**
 * GV2-27 (`diteAutrementAuxBords`) : même reconnaissance, mais le « voisin » d'une suite de phrases non retrouvées peut
 * être le début ou la fin de la prise (première et dernière phrase), et la suite peut compter plusieurs phrases (même
 * seuil de ressemblance, sur leur texte mis bout à bout). Le passage reconnu est GARDÉ (même s'il était classé début ou fin).
 * Le texte dit est porté par la première phrase de la suite ; les suivantes reçoivent la même plage et un texte vide.
 */
function reconnaitreDitesAutrementAuxBords(mots: MotHorodate[], statut: Statut[], phrases: PhraseRetrouvee[], bornes: ChoixTexte["bornes"]): PhraseRetrouvee[] {
  const sortie = [...phrases];
  const poste = (i: number) => !estHesitation(mots[i].mot) && !estMotInacheve(mots[i].mot) && tokens(mots[i].mot).length > 0;
  let debut = 0;
  while (debut < phrases.length) {
    if (bornes[debut]) {
      debut++;
      continue;
    }
    let fin = debut;
    while (fin + 1 < phrases.length && !bornes[fin + 1]) fin++;
    const premiereSuite = debut;
    debut = fin + 1;
    // Aucune phrase retrouvée du tout : pas de voisin, rien à reconnaître.
    if (premiereSuite === 0 && fin === phrases.length - 1) continue;
    const bordOuvert = premiereSuite === 0 || fin === phrases.length - 1;
    const depart = premiereSuite === 0 ? -1 : bornes[premiereSuite - 1]!.dernier;
    const arrivee = fin === phrases.length - 1 ? mots.length : bornes[fin + 1]!.premier;
    const retenable = (i: number) => statut[i] === "garde" || (bordOuvert && (statut[i] === "debut" || statut[i] === "fin"));
    let idx = range(depart + 1, arrivee).filter((i) => retenable(i) && poste(i));
    if (bordOuvert) idx = sansBavardageDeBord(mots, idx, premiereSuite === 0);
    if (!idx.length) continue;
    const suite = phrases.slice(premiereSuite, fin + 1);
    const dits = idx.flatMap((i) => tokens(mots[i].mot));
    const attendus = suite.flatMap((p) => tokens(p.texte));
    const n = communs(attendus, dits);
    const recouvrement = n / Math.max(1, attendus.length);
    if (recouvrement < REGLES_DITE_AUTREMENT.recouvrementMin || n / dits.length < REGLES_DITE_AUTREMENT.precisionMin) continue;
    const texteDit = texteDitPropre(idx.map((i) => mots[i].mot), suite[suite.length - 1].texte);
    if (!texteDit) continue;
    // Le passage reconnu est gardé : ses mots ne sont plus un début ou une fin à jeter.
    for (const i of idx) if (statut[i] === "debut" || statut[i] === "fin") statut[i] = "garde";
    const ditAutrement = { debutSec: mots[idx[0]].debutSec, finSec: mots[idx[idx.length - 1]].finSec, recouvrement: +recouvrement.toFixed(2), texteDit };
    suite.forEach((p, k) => {
      sortie[premiereSuite + k] = { ...p, diteAutrement: k === 0 ? ditAutrement : { ...ditAutrement, texteDit: "" } };
    });
  }
  return sortie;
}

/**
 * Le texte des sous-titres en mode texte : les phrases gardées au montage, dans l'ordre, et pour une phrase dite
 * autrement les mots réellement dits (calés ensuite sur leurs vrais instants, au lieu d'un trou).
 */
export function texteDesSousTitres(phrases: PhraseRetrouvee[]): string {
  return phrases.flatMap((p) => (p.debutSec !== undefined ? [p.texte] : p.diteAutrement && p.diteAutrement.texteDit ? [p.diteAutrement.texteDit] : [])).join(" ");
}

/**
 * GV2-14 : le texte des sous-titres = TOUT ce qui est gardé dans le son, dans l'ordre de la prise. Une phrase retrouvée
 * garde le texte du fondateur (orthographe du script) ; une phrase dite autrement, les mots dits ; un mot gardé hors de
 * toute phrase (improvisation entre deux phrases du texte) est repris de la transcription (lexique de marque appliqué).
 * Jamais les consignes au monteur ni les « euh ». `gardes` : les passages gardés COURANTS (coupes demandées après coup) ;
 * sans eux, ceux du plan. Fonction pure : `texteDesSousTitres` et le calcul des coupes ne changent pas.
 */
export function texteSousTitresGardes(plan: { phrases: Pick<PhraseRetrouvee, "index" | "texte" | "debutSec" | "finSec" | "diteAutrement">[]; gardes: Intervalle[] } & Partial<Pick<PlanCoupes, "consignes" | "recalages">>, motsPrise: MotHorodate[], gardes?: Intervalle[]): string {
  const g = gardes ?? plan.gardes;
  const mots = appliquerRecalages(motsPrise, plan.recalages);
  const milieu = (m: MotHorodate) => (m.debutSec + m.finSec) / 2;
  const gardeA = (t: number) => g.some((x) => t >= x.debutSec - 1e-6 && t <= x.finSec + 1e-6);
  const dansPlage = (m: MotHorodate, a: number, b: number) => milieu(m) >= a - 1e-3 && milieu(m) <= b + 1e-3;
  const consigne = (m: MotHorodate) => (plan.consignes ?? []).some((c) => milieu(m) >= c.debutSec - 1e-3 && milieu(m) <= c.finSec + 1e-3);
  const compte = (m: MotHorodate) => !estHesitation(m.mot) && !consigne(m) && tokens(m.mot).length > 0;
  /** Plages de phrases (retrouvée : sa plage ; dite autrement : la plage des mots dits), avec le texte à écrire. */
  const plages = plan.phrases.flatMap((p) => {
    if (p.debutSec !== undefined && p.finSec !== undefined) return [{ debutSec: p.debutSec, finSec: p.finSec, texte: p.texte }];
    return p.diteAutrement ? [{ debutSec: p.diteAutrement.debutSec, finSec: p.diteAutrement.finSec, texte: p.diteAutrement.texteDit }] : [];
  });
  // Une suite de mots hors phrase COLLÉE à une phrase retrouvée et proche (lettres) des mots de cette phrase qui n'ont pas été
  // entendus est sa fin (ou son début) mal transcrite : déjà écrite par le texte du fondateur, jamais en double.
  const rang = new Map(mots.map((m, i) => [m, i] as const));
  const lettres = (s: string) => tokens(s).join("");
  const bigrammes = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
  const proximite = (a: string, b: string) => {
    const A = bigrammes(a);
    const B = bigrammes(b);
    let n = 0;
    for (const x of A) if (B.has(x)) n++;
    return A.size + B.size ? (2 * n) / (A.size + B.size) : 0;
  };
  const nonEntendus = (p: (typeof plages)[number]) => {
    const dits = new Set(mots.filter((x) => dansPlage(x, p.debutSec, p.finSec)).flatMap((x) => tokens(x.mot)));
    return tokens(p.texte).filter((t) => !dits.has(t)).join("");
  };
  const hors = mots.filter((m) => gardeA(milieu(m)) && compte(m) && !plages.some((x) => dansPlage(m, x.debutSec, x.finSec)));
  const absorbes = new Set<MotHorodate>();
  for (let i = 0; i < hors.length; ) {
    let j = i;
    while (j + 1 < hors.length && rang.get(hors[j + 1])! === rang.get(hors[j])! + 1) j++;
    const suite = hors.slice(i, j + 1);
    const debut = suite[0].debutSec;
    const fin = suite[suite.length - 1].finSec;
    const voisine = plages.find((p) => (debut >= p.finSec - 1e-3 && debut - p.finSec < 1.5) || (fin <= p.debutSec + 1e-3 && p.debutSec - fin < 1.5));
    const manque = voisine ? nonEntendus(voisine) : "";
    if (manque && proximite(lettres(suite.map((x) => x.mot).join(" ")), manque) >= 0.5) for (const x of suite) absorbes.add(x);
    i = j + 1;
  }
  const sortie: string[] = [];
  const faites = new Set<number>();
  // Une phrase déplacée : les mots sont lus dans l'ordre des passages gardés.
  const passage = (m: MotHorodate) => g.findIndex((x) => milieu(m) >= x.debutSec - 1e-6 && milieu(m) <= x.finSec + 1e-6);
  for (const m of estReordonne(g) ? [...mots].sort((a, b) => passage(a) - passage(b)) : mots) {
    if (!gardeA(milieu(m)) || !compte(m)) continue;
    const k = plages.findIndex((x) => dansPlage(m, x.debutSec, x.finSec));
    if (k < 0) {
      if (!absorbes.has(m)) sortie.push(...corrigerLexique([m.mot]));
      continue;
    }
    if (faites.has(k)) continue;
    faites.add(k);
    // Phrase presque entièrement gardée : son texte tel quel ; entamée par une coupe : seulement les mots encore gardés.
    const siens = mots.filter((x) => compte(x) && dansPlage(x, plages[k].debutSec, plages[k].finSec));
    const gardesDeLaPhrase = siens.filter((x) => gardeA(milieu(x)));
    sortie.push(...(gardesDeLaPhrase.length / siens.length >= 0.9 ? [plages[k].texte] : corrigerLexique(gardesDeLaPhrase.map((x) => x.mot))));
  }
  return sortie.join(" ");
}

/* ------------------------------------------------------------------ */
/* Phrases fortes (chute gardée avant)                                 */
/* ------------------------------------------------------------------ */

const DEBUTS_FORTS = /^(mais|resultat|la verite|le probleme|sauf que|attention|et la|et pourtant|imaginez|le secret|voici)\b/;

function scorePhraseForte(texte: string): number {
  const t = tokens(texte);
  let s = 0;
  if (/!["»”]?\s*$/.test(texte)) s += 2;
  if (/\?["»”]?\s*$/.test(texte)) s += 1;
  if (/\d/.test(texte)) s += 1;
  if (DEBUTS_FORTS.test(t.join(" "))) s += 1;
  if (t.length <= 6) s += 1;
  if (t.length > 14) s -= 2;
  return s;
}

/* ------------------------------------------------------------------ */
/* Construction des coupes                                             */
/* ------------------------------------------------------------------ */

function libelleDe(type: CoupeFacecam["type"], debutSec: number, finSec: number, mots: MotHorodate[], idx: number[]): string {
  const duree = `${(finSec - debutSec).toFixed(1).replace(".", ",")} s`;
  const extrait = (n: number) => {
    const t = idx.slice(0, n).map((i) => mots[i].mot).join(" ").replace(/[.,;:!?…]+$/, "");
    return idx.length > n ? `${t}…` : t;
  };
  switch (type) {
    case "debut":
      return `Début à jeter (${duree})`;
    case "fin":
      return `Fin à jeter (${duree})`;
    case "reprise":
      return idx.length ? `Phrase reprise : « ${extrait(7)} »` : `Phrase reprise (${duree})`;
    case "consigne":
      return `Consigne au monteur : « ${extrait(8)} »`;
    case "hesitation":
      return idx.length ? `Hésitation : « ${extrait(3)} »` : "Hésitation";
    default:
      return `Blanc de ${duree}`;
  }
}

/**
 * Calcule le plan de coupes. Ne lève jamais : une transcription vide rend une vidéo gardée en entier (aucune coupe).
 */
export function calculerCoupes(e: EntreeCoupes): PlanCoupes {
  const r: ReglesCoupes = { ...REGLES_COUPES_PAR_DEFAUT, ...e.regles };
  const mots = [...e.mots].filter((m) => Number.isFinite(m.debutSec) && Number.isFinite(m.finSec) && m.finSec >= m.debutSec).sort((a, b) => a.debutSec - b.debutSec);
  const duree = Math.max(e.dureeSec, mots.length ? mots[mots.length - 1].finSec : 0);
  const vide: PlanCoupes = { version: VERSION_BRIQUE_COUPES, mode: e.texteValide ? "texte" : "libre", texteNonRetrouve: false, coupes: [], gardes: [{ debutSec: 0, finSec: arrondi(duree) }], consignes: [], phrases: [], chutes: [], recalages: [], dureeSourceSec: duree, dureeSortieSec: duree };
  if (!mots.length) return vide;

  // 1. Consignes, avant tout le reste.
  const consignes = reperesConsignes(mots);
  const statut: Statut[] = mots.map(() => "garde");
  const exclus = new Set<number>();
  for (const c of consignes) for (let i = c.premierMot; i <= c.dernierMot; i++) exclus.add(i);

  // 2-3. Texte validé, sinon vidéo libre.
  let mode: PlanCoupes["mode"] = "libre";
  let texteNonRetrouve = false;
  let phrases: PhraseRetrouvee[] = [];
  /** Premier mot de chaque phrase gardée, et son texte (pour la chute). */
  let debutsPhrases: { mot: number; texte: string; index: number }[] = [];
  const recalages: RecalageMot[] = [];
  /** Reprises absorbées : première tentative retirée, mots recalés sur la prise complète. */
  const absorbees: { debutSec: number; finSec: number; idx: number[] }[] = [];
  let bornes: ChoixTexte["bornes"] = [];
  let essaisPhrases: Intervalle[] = [];
  const faux = r.fauxPositifs === true;
  const doutesDeMots: DouteDeMots[] = [];
  if (e.texteValide?.trim()) {
    // B-09a : un « ben » écrit dans le texte reste un mot dit, sinon la phrase qui commence par lui le perd.
    const voulus = new Set(faux ? mots.flatMap((_, i) => (jugerMotDHesitation(mots, i, { texteValide: e.texteValide, silenceSec: r.seuilSilenceSec }) === "garde" ? [i] : [])) : []);
    const choix = choisirOccurrences(mots, e.texteValide, exclus, r.phrasesParLigne, r.meilleurePrise || r.reprisesAvecTexte === true, voulus);
    if (r.garderBordsMalEntendus) etendreBordsMalEntendus(mots, e.texteValide, exclus, choix.bornes, r.phrasesParLigne);
    bornes = choix.bornes;
    const trouvees = choix.bornes.filter(Boolean).length;
    if (choix.phrases.length && trouvees / choix.phrases.length >= r.phrasesTrouveesMin) {
      mode = "texte";
      phrases = choix.phrases;
      essaisPhrases = choix.essais;
      const gardesTexte = new Set<number>();
      choix.bornes.forEach((b) => {
        if (b) for (let i = b.premier; i <= b.dernier; i++) gardesTexte.add(i);
      });
      const premier = Math.min(...choix.bornes.filter((b) => b).map((b) => b!.premier));
      const dernier = Math.max(...choix.bornes.filter((b) => b).map((b) => b!.dernier));
      mots.forEach((_, i) => {
        if (gardesTexte.has(i)) return;
        statut[i] = i < premier ? "debut" : i > dernier ? "fin" : "reprise";
      });
      garderCeQuiNEstPasRedit(mots, statut, exclus);
      // COUPES-MEILLEURE-PRISE : un essai plus tardif non choisi reste coupé (sinon il serait regardé comme non redit, puis l'essai choisi serait coupé comme doublon).
      for (const i of choix.ecartes) if (!gardesTexte.has(i) && !exclus.has(i)) statut[i] = "reprise";
      // B-09b : une phrase improvisée qu'on allait couper comme reprise reste, et se signale. Un essai écarté reste coupé.
      if (r.reprisesAvecTexte === true) {
        const ecartes = new Set(choix.ecartes);
        const passages: number[][] = [];
        statut.forEach((st, i) => {
          if (st !== "reprise" || ecartes.has(i) || exclus.has(i)) return;
          const dernier = passages[passages.length - 1];
          if (dernier && dernier[dernier.length - 1] === i - 1) dernier.push(i);
          else passages.push([i]);
        });
        for (const idx of passagesImprovises(mots, passages, statut.flatMap((st, i) => (st === "garde" ? [i] : [])))) {
          for (const i of idx) statut[i] = "garde";
          doutesDeMots.push({ type: "reprise", idx, raison: "dite-autrement" });
        }
      }
      debutsPhrases = choix.bornes.flatMap((b, index) => (b ? [{ mot: b.premier, texte: choix.phrases[index].texte, index }] : []));
      // 2 bis. Reprises absorbées par l'alignement forcé : mots recalés sur la prise complète (copies, jamais l'entrée).
      const gardesTexte2 = statut.map((st, i) => (st === "garde" && !exclus.has(i) ? i : -1)).filter((i) => i >= 0);
      for (const rep of reprisesAbsorbees(mots, gardesTexte2, debutsPhrases.map((d) => d.mot), e.motsLibres)) {
        for (const x of rep.recalages) {
          recalages.push({ mot: mots[x.index].mot, avantSec: mots[x.index].debutSec, debutSec: x.debutSec, finSec: x.finSec });
          mots[x.index] = { ...mots[x.index], debutSec: x.debutSec, finSec: x.finSec };
        }
        absorbees.push({ debutSec: rep.debutSec, finSec: rep.finSec, idx: rep.recalages.map((x) => x.index) });
      }
      if (absorbees.length) {
        phrases = phrases.map((p) => {
          const b = choix.bornes[p.index];
          if (!b) return p;
          const touchee = absorbees.some((z) => z.idx.some((i) => i >= b.premier && i <= b.dernier));
          return { ...p, debutSec: mots[b.premier].debutSec, finSec: mots[b.dernier].finSec, ...(touchee ? { essais: Math.max(2, p.essais) } : {}) };
        });
      }
    } else {
      texteNonRetrouve = true;
    }
  }
  if (mode === "libre") {
    const dites = statutsLibres(mots, statut, exclus, r.bavardageStrict, faux ? { silenceSec: r.seuilSilenceSec, doutes: doutesDeMots } : undefined);
    debutsPhrases = dites
      .map((idx, index) => ({ idx, index }))
      .filter(({ idx }) => statut[idx[0]] === "garde")
      .map(({ idx, index }) => ({ mot: idx[0], texte: idx.map((i) => mots[i].mot).join(" "), index }));
  }
  for (const i of exclus) statut[i] = "consigne";

  // 4. Hésitations dans ce qui est gardé.
  // Le texte ne juge les mots voulus que s'il a été retrouvé.
  marquerHesitations(mots, statut, faux ? { texteValide: mode === "texte" ? e.texteValide : undefined, silenceSec: r.seuilSilenceSec, doutes: doutesDeMots } : undefined);
  // B-09b : une fin de phrase redite après un blanc ne s'entend qu'une fois.
  if (r.reprisesAvecTexte === true) {
    const partielles = reprisesPartielles(mots, statut.flatMap((st, i) => (st === "garde" ? [i] : [])), mode === "texte" ? e.texteValide : undefined);
    for (const idx of partielles.retirer) {
      for (const i of idx) statut[i] = "reprise";
      // Pour B-10 : avec un texte, la première fois est un essai prouvé (sinon une reprise courte serait « probable »).
      if (mode === "texte") essaisPhrases.push({ debutSec: mots[idx[0]].debutSec, finSec: mots[idx[idx.length - 1]].finSec });
    }
    for (const idx of partielles.doutes) doutesDeMots.push({ type: "reprise", idx, raison: "reprise-partielle" });
  }
  // 4 bis. (V6) Aucune phrase en double : la première fois est coupée (on garde le dernier essai, comme en mode texte).
  for (const d of doublesParmi(mots, statut.map((st, i) => (st === "garde" ? i : -1)).filter((i) => i >= 0), e.texteValide)) {
    for (const i of d.premier) statut[i] = "reprise";
    // GV2-27 (bavardageStrict) : une suite commune coupée au milieu d'une phrase achevée laissait sa fin seule
    // (« relancer vos clients. ») : le reste de cette première phrase, jusqu'à sa ponctuation finale, part avec elle.
    if (r.bavardageStrict && !finitPhrase(mots[d.premier[d.premier.length - 1]].mot)) {
      const reste: number[] = [];
      for (let i = d.premier[d.premier.length - 1] + 1; i < d.second[0] && (statut[i] === "garde" || statut[i] === "hesitation"); i++) {
        reste.push(i);
        if (finitPhrase(mots[i].mot)) {
          for (const k of reste) statut[k] = "reprise";
          break;
        }
      }
    }
  }
  // 7. (10/10) Phrases dites autrement, d'après les mots finalement gardés.
  if (mode === "texte") phrases = reconnaitreDitesAutrement(mots, statut, phrases, bornes, r.diteAutrementAuxBords);

  const gardes = statut.map((s, i) => (s === "garde" ? i : -1)).filter((i) => i >= 0);
  if (!gardes.length) return { ...vide, mode, texteNonRetrouve, consignes, phrases };

  // 5. Chutes : avant les phrases fortes (choisies ailleurs, sinon les mieux notées), 2 au plus.
  const fortes = new Set<number>();
  const candidates = debutsPhrases.filter((d) => {
    if (absorbees.some((z) => z.idx[0] === d.mot)) return false;
    const k = gardes.indexOf(d.mot);
    return k > 0 && mots[d.mot].debutSec - mots[gardes[k - 1]].finSec >= r.chuteSec[0];
  });
  const choisies = e.phrasesFortes
    ? candidates.filter((d) => e.phrasesFortes!.includes(d.index))
    : candidates.map((d) => ({ d, s: scorePhraseForte(d.texte) })).filter((x) => x.s >= 2).sort((a, b) => b.s - a.s || a.d.mot - b.d.mot).map((x) => x.d);
  choisies.slice(0, r.chutesMax).forEach((d) => fortes.add(d.mot));

  // 6. Coupes : avant le premier mot gardé, entre deux mots gardés, après le dernier.
  const image = 1 / r.imagesParSec;
  const versLeHaut = (x: number) => Math.ceil(x / image - 1e-6) * image;
  const versLeBas = (x: number) => Math.floor(x / image + 1e-6) * image;
  /** Section 6, appelée une fois, deux avec un rythme (la coupe d'aujourd'hui donne les identifiants). */
  const construire = (rythme?: RythmeCoupes) => {
    const coupes: CoupeFacecam[] = [];
    const chutes: Intervalle[] = [];
    const ajouter = (type: CoupeFacecam["type"], debut: number, fin: number, idx: number[]) => {
      const d = arrondi(Math.max(0, versLeHaut(debut)));
      const f = arrondi(Math.min(duree, fin >= duree - 1e-6 ? duree : versLeBas(fin)));
      if (f - d < image - 1e-6) return;
      const precedente = coupes[coupes.length - 1];
      if (precedente && precedente.type === type && Math.abs(precedente.finSec - d) < 1e-6) {
        precedente.finSec = f;
        precedente.libelle = libelleDe(type, precedente.debutSec, f, mots, idx);
        return;
      }
      coupes.push({ id: `${type}-${Math.round(d * 100)}`, type, debutSec: d, finSec: f, libelle: libelleDe(type, d, f, mots, idx) });
    };
    /** Découpe une zone retirée [debut, fin] selon les mots retirés qu'elle contient (consigne, reprise, hésitation…). */
    const retirerZone = (debut: number, fin: number, retires: number[], typeVide: CoupeFacecam["type"], idxLibelle: number[] = []) => {
      if (!retires.length) return ajouter(typeVide, debut, fin, idxLibelle);
      const groupes: { type: Statut; idx: number[] }[] = [];
      for (const i of retires) {
        const g = groupes[groupes.length - 1];
        if (g && g.type === statut[i]) g.idx.push(i);
        else groupes.push({ type: statut[i], idx: [i] });
      }
      let d = debut;
      groupes.forEach((g, k) => {
        const suivant = groupes[k + 1];
        const f = suivant ? (mots[g.idx[g.idx.length - 1]].finSec + mots[suivant.idx[0]].debutSec) / 2 : fin;
        ajouter(g.type as CoupeFacecam["type"], d, f, g.idx);
        d = f;
      });
    };

    const premier = gardes[0];
    retirerZone(0, mots[premier].debutSec - r.margeDebutSec, range(0, premier), "debut");
    for (let k = 0; k + 1 < gardes.length; k++) {
      const a = gardes[k];
      const b = gardes[k + 1];
      const retires = range(a + 1, b);
      const blanc = mots[b].debutSec - mots[a].finSec;
      // Première tentative d'une reprise absorbée : plus aucun mot dedans, c'est une `reprise` (pas un blanc).
      const absorbee = absorbees.find((z) => z.idx[0] === b);
      const finDePhrase = finitPhrase(mots[a].mot) || debutsPhrases.some((d) => d.mot === b);
      const rythmee = rythme ? RYTHMES_COUPES[rythme] : undefined;
      let cible = rythmee ? (finDePhrase ? rythmee.entrePhrasesSec : rythmee.dansLaPhraseSec) : finDePhrase ? r.respirationSec[1] : r.respirationSec[0];
      const chute = fortes.has(b) && !retires.length && !absorbee;
      if (chute) {
        cible = Math.min(blanc, r.chuteSec[1]);
        chutes.push({ debutSec: arrondi(mots[b].debutSec - cible), finSec: arrondi(mots[b].debutSec) });
      }
      // B-08 : les marges du rythme ; la pause d'une chute reste celle d'aujourd'hui.
      if (rythme && !chute) {
        const z = coupeDuBlanc({ finAvant: mots[a].finSec, debutApres: mots[b].debutSec, retires: retires.map((i) => mots[i]), cibleSec: cible, seuilSilenceSec: r.seuilSilenceSec, imagesParSec: r.imagesParSec });
        if (z) retirerZone(z.debutSec, z.finSec, retires, absorbee ? "reprise" : "silence", absorbee?.idx ?? []);
        continue;
      }
      if (!retires.length && blanc <= r.seuilSilenceSec) continue;
      if (!retires.length && blanc <= cible + image) continue;
      const apresA = retires.length ? Math.min(cible / 2, Math.max(0.02, mots[retires[0]].debutSec - mots[a].finSec - 0.02)) : cible / 2;
      const avantB = retires.length ? Math.min(cible / 2, Math.max(0.02, mots[b].debutSec - mots[retires[retires.length - 1]].finSec - 0.02)) : cible / 2;
      retirerZone(mots[a].finSec + apresA, mots[b].debutSec - avantB, retires, absorbee ? "reprise" : "silence", absorbee?.idx ?? []);
    }
    const dernier = gardes[gardes.length - 1];
    retirerZone(mots[dernier].finSec + r.margeFinSec, duree, range(dernier + 1, mots.length), "fin");
    return { coupes, chutes };
  };
  const { coupes: dAujourdhui, chutes: chutesDAujourdhui } = construire();
  const auRythme = r.rythmeCoupes ? construire(r.rythmeCoupes) : undefined;
  const chutes = auRythme?.chutes ?? chutesDAujourdhui;

  // B-07 : avant les passages gardés, chaque coupe est recalée sur le creux du son ; un bord incertain devient un doute.
  // Avec un rythme (B-08), les passes qui le suivent contiennent déjà le creux.
  const motsGardes = gardes.map((i) => mots[i]);
  const mesure = r.coupeAuCreux === true ? e.mesureSon : undefined;
  const creux = auRythme
    ? finirAuRythme({ coupes: auRythme.coupes, motsGardes, euhs: mots.filter((m, i) => statut[i] === "hesitation" && estHesitation(m.mot)), mesureSon: mesure, chutes, dureeSec: duree, imagesParSec: r.imagesParSec, coupesDAujourdhui: dAujourdhui })
    : mesure
      ? recalerCoupesAuCreux({ coupes: dAujourdhui, mesureSon: mesure, motsGardes, dureeSec: duree, imagesParSec: r.imagesParSec })
      : { coupes: dAujourdhui, doutes: [] };
  // B-10 : le tri passe en TOUT DERNIER ; un passage douteux n'est pas retiré, il est signalé.
  const tri = r.niveauxDeConfiance === true ? trierCoupes(creux.coupes, { mots, mode, essaisPhrases, mesureSon: e.mesureSon }) : { coupes: creux.coupes, doutes: [] };
  const incertaines: CoupeFacecam[] = creux.doutes.map((c) => (c.niveau ? c : { ...c, niveau: "doute", raisons: ["parole-probable"] }));
  // B-09a : un doute dont tous les mots sont coupés par une autre règle n'a plus d'objet.
  const deMots: CoupeFacecam[] = doutesDeMots
    .filter((d) => d.idx.some((i) => statut[i] === "garde"))
    .map((d) => ({ id: `${d.type}-${Math.round(mots[d.idx[0]].debutSec * 100)}`, type: d.type, debutSec: arrondi(mots[d.idx[0]].debutSec), finSec: arrondi(mots[d.idx[d.idx.length - 1]].finSec), niveau: "doute", raisons: [d.raison] }));
  const doutes = [...incertaines, ...tri.doutes, ...deMots].sort((a, b) => a.debutSec - b.debutSec);
  const gardesSec = complement(tri.coupes, duree);
  // COUPES-MOTS-MAL-PRONONCES : signal phrase par phrase, jamais une coupe.
  const liste: { phrase: number; mots: MotSuspect[] }[] = [];
  const libresTous = e.motsLibres;
  if (r.motsMalPrononces === true && mode === "texte" && libresTous?.length) {
    for (const p of phrases) {
      const { debutSec, finSec } = p;
      if (typeof debutSec !== "number" || typeof finSec !== "number" || !Number.isFinite(debutSec) || !Number.isFinite(finSec)) continue;
      // La fenêtre va jusqu'à la phrase suivante (la dernière : jusqu'au bout) : un dernier mot mal prononcé, souvent
      // plus long à la transcription libre, dépasse de plus de 0,3 s la fin alignée.
      const suivante = phrases.find((x) => x.index > p.index && typeof x.debutSec === "number" && x.debutSec >= finSec);
      const limite = Math.max(finSec + 0.3, suivante?.debutSec ?? duree);
      const libres = libresTous.filter((m) => m.debutSec >= debutSec - 0.3 && m.finSec <= limite);
      const s = motsSuspects(p.texte, libres);
      if (s.length > 0) liste.push({ phrase: p.index, mots: s });
    }
  }
  return {
    version: VERSION_BRIQUE_COUPES,
    mode,
    texteNonRetrouve,
    coupes: tri.coupes,
    gardes: gardesSec,
    consignes,
    phrases,
    chutes,
    recalages,
    ...(liste.length ? { motsSuspects: liste } : {}),
    ...(doutes.length ? { doutes } : {}),
    dureeSourceSec: arrondi(duree),
    dureeSortieSec: arrondi(gardesSec.reduce((s, g) => s + g.finSec - g.debutSec, 0)),
  };
}

function range(debut: number, fin: number): number[] {
  return Array.from({ length: Math.max(0, fin - debut) }, (_, k) => debut + k);
}

/** Les passages gardés : le complément des coupes dans [0, durée]. */
export function complement(coupes: Pick<CoupeFacecam, "debutSec" | "finSec">[], dureeSec: number): Intervalle[] {
  const triees = [...coupes].sort((a, b) => a.debutSec - b.debutSec);
  const gardes: Intervalle[] = [];
  let t = 0;
  for (const c of triees) {
    if (c.debutSec > t + 1e-6) gardes.push({ debutSec: arrondi(t), finSec: arrondi(c.debutSec) });
    t = Math.max(t, c.finSec);
  }
  if (dureeSec > t + 1e-6) gardes.push({ debutSec: arrondi(t), finSec: arrondi(dureeSec) });
  return gardes;
}

/* ------------------------------------------------------------------ */
/* Rétablir, temps du montage, résumé, contrôles                       */
/* ------------------------------------------------------------------ */

/** Les coupes réellement appliquées (Will en a rétabli certaines d'un toucher : rétablir = assemblage seul). */
export function coupesAppliquees(coupes: CoupeFacecam[], retablies: string[] = []): CoupeFacecam[] {
  const r = new Set(retablies);
  return coupes.filter((c) => !r.has(c.id));
}

/** Passages gardés après les rétablissements de Will. */
export function gardesApres(plan: Pick<PlanCoupes, "coupes" | "dureeSourceSec">, retablies: string[] = []): Intervalle[] {
  return complement(coupesAppliquees(plan.coupes, retablies), plan.dureeSourceSec);
}

/** Ouverture forte : les passages gardés ne suivent plus l'ordre de la prise. */
const estReordonne = (gardes: readonly Intervalle[]) => gardes.some((g, i) => i > 0 && g.debutSec < gardes[i - 1].debutSec);

/** Instant du montage correspondant à un instant de la prise ; `null` s'il tombe dans un passage retiré. */
export function versMontage(tSec: number, gardes: Intervalle[]): number | null {
  // Une phrase déplacée : on cherche le passage qui CONTIENT l'instant (à une borne partagée, celui qui commence).
  if (estReordonne(gardes)) {
    const k = gardes.findIndex((g) => tSec >= g.debutSec - 1e-6 && tSec < g.finSec - 1e-6);
    const i = k >= 0 ? k : gardes.findIndex((g) => tSec >= g.debutSec - 1e-6 && tSec <= g.finSec + 1e-6);
    return i < 0 ? null : arrondi(gardes.slice(0, i).reduce((s, g) => s + g.finSec - g.debutSec, 0) + Math.min(tSec, gardes[i].finSec) - gardes[i].debutSec);
  }
  let cumul = 0;
  for (const g of gardes) {
    if (tSec < g.debutSec - 1e-6) return null;
    if (tSec <= g.finSec + 1e-6) return arrondi(cumul + Math.min(tSec, g.finSec) - g.debutSec);
    cumul += g.finSec - g.debutSec;
  }
  return null;
}

/** Instant de la prise correspondant à un instant du montage. */
export function versPrise(tMontageSec: number, gardes: Intervalle[]): number {
  let reste = Math.max(0, tMontageSec);
  for (const g of gardes) {
    const d = g.finSec - g.debutSec;
    if (reste <= d + 1e-9) return arrondi(g.debutSec + reste);
    reste -= d;
  }
  return gardes.length ? gardes[gardes.length - 1].finSec : 0;
}

/** Les mots entendus dans le montage, horodatés sur le temps du montage (pour les sous-titres et la réalisation). */
export function motsDuMontage(mots: MotHorodate[], gardes: Intervalle[]): MotHorodate[] {
  const sortie: MotHorodate[] = [];
  for (const m of mots) {
    const milieu = (m.debutSec + m.finSec) / 2;
    const g = gardes.find((x) => milieu >= x.debutSec && milieu <= x.finSec);
    if (!g) continue;
    // Dans SON passage : à une borne partagée par deux passages déplacés, l'instant seul ne suffit pas.
    const avant = gardes.slice(0, gardes.indexOf(g)).reduce((s, x) => s + x.finSec - x.debutSec, 0);
    sortie.push({ ...m, debutSec: arrondi(avant + Math.max(m.debutSec, g.debutSec) - g.debutSec), finSec: arrondi(avant + Math.min(m.finSec, g.finSec) - g.debutSec) });
  }
  return estReordonne(gardes) ? sortie.sort((a, b) => a.debutSec - b.debutSec) : sortie;
}

/** Écart maximal dont une borne demandée peut être déplacée vers un blanc (GV2-27). */
const RECALAGE_DEMANDE_SEC = 0.4;

/**
 * GV2-27 : une coupe demandée en secondes libres peut tomber au milieu d'un mot. Chaque borne est déplacée vers le MILIEU
 * du blanc le plus proche entre deux mots (à 0,4 s au plus) ; sans blanc assez près, elle est laissée. Une coupe qui
 * deviendrait vide est laissée telle quelle. Fonction pure, qui ne modifie pas ses entrées.
 */
export function recalerCoupesDemandees<T extends { debutSec: number; finSec: number; exacte?: boolean }>(coupes: T[], motsPrise: MotHorodate[]): T[] {
  const mots = [...motsPrise].sort((a, b) => a.debutSec - b.debutSec);
  const milieux: number[] = [];
  for (let i = 0; i + 1 < mots.length; i++) {
    if (mots[i + 1].debutSec > mots[i].finSec) milieux.push((mots[i].finSec + mots[i + 1].debutSec) / 2);
  }
  const recaler = (t: number) => {
    let meilleur = t;
    let ecart = RECALAGE_DEMANDE_SEC + 1e-9;
    for (const m of milieux) {
      const d = Math.abs(m - t);
      if (d < ecart) {
        ecart = d;
        meilleur = m;
      }
    }
    return arrondi(meilleur);
  };
  return coupes.map((c) => {
    // B-11b : des bornes choisies à la main (`exacte`) sortent telles quelles.
    if (c.exacte) return c;
    const debutSec = recaler(c.debutSec);
    const finSec = recaler(c.finSec);
    return finSec > debutSec ? { ...c, debutSec, finSec } : c;
  });
}

const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60) === 60 ? 59 : Math.round(s % 60)).padStart(2, "0")}`;

/** « 3 passages retirés, 2:11 devient 1:34 » (blancs et hésitations comptés à part, ils ne sont pas des « passages »). */
export function resumeCoupes(plan: Pick<PlanCoupes, "coupes" | "dureeSourceSec">, retablies: string[] = []): string {
  const appliquees = coupesAppliquees(plan.coupes, retablies);
  const passages = appliquees.filter((c) => c.type !== "silence" && c.type !== "hesitation").length;
  const sortie = complement(appliquees, plan.dureeSourceSec).reduce((s, g) => s + g.finSec - g.debutSec, 0);
  const nom = passages > 1 ? "passages retirés" : "passage retiré";
  return `${passages} ${nom}, ${minutes(plan.dureeSourceSec)} devient ${minutes(sortie)}`;
}

export interface ControleCoupes {
  /** Phrases du texte absentes du montage (mode texte). */
  phrasesManquantes: number[];
  /** (10/10) Phrases du texte dites autrement, entendues dans le montage : ni manquantes, ni alerte. */
  phrasesDitesAutrement: number[];
  /** Consignes encore audibles (une consigne rétablie, par exemple). */
  consignesAudibles: ConsigneReperee[];
  /** Coupes tombant dans un mot gardé (ne doit jamais arriver). */
  coupesDansUnMot: string[];
  /**
   * V6 : suites de mots entendues deux fois dans le montage (la première fois, son instant dans la prise). Une redite
   * rétablie par Will y apparaît aussi : c'est une alerte bloquante.
   */
  phrasesEnDouble: { texte: string; debutSec: number }[];
  /**
   * GV2-27 : mots dits juste hors du montage, aux deux bords : dont le début est à moins de 0,4 s après la fin gardée
   * (le mot dépasse la fin gardée, même coupé en deux), ou dont la fin est à moins de 0,4 s avant le début gardé. Sans effet
   * sur les coupes : « la voix allait continuer ». Les hésitations et les consignes ne comptent pas.
   */
  motsApresLaFin: number;
}

/** Les mots de la prise avec les recalages d'un plan (reprise absorbée) ; les autres mots sont rendus tels quels. */
export function appliquerRecalages(mots: MotHorodate[], recalages: RecalageMot[] | undefined): MotHorodate[] {
  if (!recalages?.length) return mots;
  const restants = [...recalages];
  return mots.map((m) => {
    const k = restants.findIndex((r) => r.mot === m.mot && Math.abs(r.avantSec - m.debutSec) < 1e-3);
    if (k < 0) return m;
    const [r] = restants.splice(k, 1);
    return { ...m, debutSec: r.debutSec, finSec: r.finSec };
  });
}

/** Le texte validé du plan (mode texte), pour reconnaître une répétition voulue. */
const texteDuPlan = (plan: PlanCoupes) => (plan.mode === "texte" ? plan.phrases.map((p) => p.texte).join(" ") : undefined);

/**
 * Une phrase du texte est présente quand la plupart de ses mots sont entendus dans le montage. (Avant le 10/10, seul
 * le MILIEU de la phrase était regardé : il tombait parfois dans un blanc raccourci, et la phrase, pourtant gardée,
 * était dite « absente du montage ».)
 */
export function controlerCoupes(plan: PlanCoupes, motsPrise: MotHorodate[], retablies: string[] = []): ControleCoupes {
  const mots = appliquerRecalages(motsPrise, plan.recalages);
  const gardes = gardesApres(plan, retablies);
  const dedans = (t: number) => gardes.some((g) => t >= g.debutSec - 1e-6 && t <= g.finSec + 1e-6);
  const recouvre = (i: Intervalle) => gardes.some((g) => i.finSec > g.debutSec + 0.02 && i.debutSec < g.finSec - 0.02);
  const appliquees = coupesAppliquees(plan.coupes, retablies);
  const motsGardes = mots.filter((m) => dedans((m.debutSec + m.finSec) / 2));
  const phraseEntendue = (debut: number, fin: number) => {
    const siens = mots.filter((m) => m.debutSec >= debut - 1e-3 && m.finSec <= fin + 1e-3);
    if (!siens.length) return dedans((debut + fin) / 2);
    return siens.filter((m) => dedans((m.debutSec + m.finSec) / 2)).length / siens.length >= 0.5;
  };
  const diteEntendue = (p: PhraseRetrouvee) => !!p.diteAutrement && phraseEntendue(p.diteAutrement.debutSec, p.diteAutrement.finSec);
  const texte = plan.mode === "texte" ? plan.phrases : [];
  // GV2-14 : une phrase non retrouvée (au moins la moitié de ses mots absents) dont la plage, entre ses voisines
  // retrouvées, contient des mots gardés dits (suite de phrases dites autrement) n'est pas perdue : ses mots sont sous-titrés.
  const plageDite = (p: PhraseRetrouvee) => {
    if (p.debutSec !== undefined || p.diteAutrement) return false;
    const avant = texte.filter((x) => x.index < p.index && x.debutSec !== undefined).pop();
    const apres = texte.find((x) => x.index > p.index && x.debutSec !== undefined);
    const debut = avant?.finSec ?? 0;
    const fin = apres?.debutSec ?? plan.dureeSourceSec;
    const attendus = tokens(p.texte);
    const dans = motsGardes.filter((m) => !estHesitation(m.mot) && tokens(m.mot).length && m.debutSec >= debut - 1e-3 && m.finSec <= fin + 1e-3);
    if (!dans.length) return false;
    const dits = dans.flatMap((m) => tokens(m.mot));
    return communs(attendus, dits) / Math.max(1, attendus.length) < 0.5;
  };
  const premiereGarde = gardes[0];
  const derniereGarde = gardes[gardes.length - 1];
  const milieuDe = (m: MotHorodate) => (m.debutSec + m.finSec) / 2;
  const motsApresLaFin = !premiereGarde ? 0 : mots.filter((m) => {
    if (estHesitation(m.mot) || !tokens(m.mot).length || plan.consignes.some((c) => milieuDe(m) >= c.debutSec - 1e-3 && milieuDe(m) <= c.finSec + 1e-3)) return false;
    return (m.finSec > derniereGarde.finSec + 1e-3 && m.debutSec < derniereGarde.finSec + 0.4) || (m.debutSec < premiereGarde.debutSec - 1e-3 && m.finSec > premiereGarde.debutSec - 0.4);
  }).length;
  const ditAutrement = (p: PhraseRetrouvee) => p.debutSec === undefined && (diteEntendue(p) || plageDite(p));
  return {
    phrasesManquantes: texte.filter((p) => (p.debutSec === undefined ? !ditAutrement(p) : !phraseEntendue(p.debutSec, p.finSec!))).map((p) => p.index),
    phrasesDitesAutrement: texte.filter((p) => ditAutrement(p)).map((p) => p.index),
    consignesAudibles: plan.consignes.filter(recouvre),
    phrasesEnDouble: doublesDansLesGardes(mots, gardes, texteDuPlan(plan)).map((d) => ({ texte: d.texte, debutSec: mots[d.premier[0]].debutSec })),
    motsApresLaFin,
    coupesDansUnMot: appliquees.filter((c) => motsGardes.some((m) => (c.debutSec > m.debutSec + 0.01 && c.debutSec < m.finSec - 0.01) || (c.finSec > m.debutSec + 0.01 && c.finSec < m.finSec - 0.01))).map((c) => c.id),
  };
}
