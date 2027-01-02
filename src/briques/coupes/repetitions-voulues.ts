/**
 * BRIQUE COUPES — répétitions ratées ou voulues (B-09a). PUR, sans importer `index.ts`.
 *
 * Trois jugements, à n'appliquer que lorsque la règle `fauxPositifs` est allumée : un mot (ou une paire) dit deux fois,
 * « ben » / « bah » / « hum » / « bon », et un marqueur de reprise isolé. Dans le doute, le passage reste dans la vidéo.
 *
 * `texteValide` n'est à passer que si le texte a été retrouvé (`mode === "texte"`).
 */
import type { MotHorodate } from "@/domaine/types";
import { finitPhrase, memeMot, normaliser, tokens } from "./texte";

export type Verdict = "voulue" | "ratee" | "doute";

/** Blanc qui sépare deux phrases dites (seuil de `phrasesDites`). */
const BLANC_PHRASE_SEC = 0.7;

const FORTS = /\b(je recommence|je reprends|on recommence|on reprend|je refais)\b/;

const formes = (mots: MotHorodate[], idx: number[]) => idx.flatMap((i) => tokens(mots[i].mot));

/** Silence avant le mot `i` (le début de la prise compte comme un silence). */
const silenceAvant = (mots: MotHorodate[], i: number, silenceSec: number) => i <= 0 || mots[i].debutSec - mots[i - 1].finSec > silenceSec;
/** Silence après le mot `i` (la fin de la prise compte comme un silence). */
const silenceApres = (mots: MotHorodate[], i: number, silenceSec: number) => i >= mots.length - 1 || mots[i + 1].debutSec - mots[i].finSec > silenceSec;

/** « vous vous demandez », « nous nous voyons » : un verbe probable suit (après un « en » ou un « y » éventuel). */
function verbeProbable(mots: MotHorodate[], i: number): boolean {
  const pronom = normaliser(mots[i].mot);
  if ((pronom !== "vous" && pronom !== "nous") || normaliser(mots[i + 1]?.mot ?? "") !== pronom) return false;
  let k = i + 2;
  if (["en", "y"].includes(normaliser(mots[k]?.mot ?? ""))) k++;
  const verbe = normaliser(mots[k]?.mot ?? "");
  if (pronom === "nous") return verbe.endsWith("ons") || verbe === "sommes";
  return (verbe.endsWith("ez") && !["chez", "assez", "nez"].includes(verbe)) || ["etes", "faites", "dites"].includes(verbe);
}

/**
 * `mots` : les mots encore gardés, dans l'ordre ; `i` : premier mot de la première fois ; `taille` : nombre de mots
 * répétés. L'appelant a déjà constaté la répétition.
 */
export function estRepetitionVoulue(mots: MotHorodate[], i: number, texteValide?: string, taille: 1 | 2 = 1): Verdict {
  if (texteValide?.trim()) {
    const dites = mots.slice(i, i + 2 * taille).flatMap((m) => tokens(m.mot));
    const texte = tokens(texteValide);
    const egales = (attendues: string[], debut: number) => debut + attendues.length <= texte.length && attendues.every((f, k) => memeMot(f, texte[debut + k]));
    const places = texte.map((_, p) => p).filter((p) => dites.length > 0 && egales(dites, p));
    if (!places.length) return "ratee";
    const apres = mots[i + 2 * taille];
    const suivant = apres ? tokens(apres.mot) : [];
    const memeSuite = places.some((p) => (suivant.length ? egales(suivant, p + dites.length) : p + dites.length === texte.length));
    return memeSuite ? "voulue" : "doute";
  }
  const pronom = normaliser(mots[i].mot);
  if (taille !== 1 || (pronom !== "vous" && pronom !== "nous") || normaliser(mots[i + 1]?.mot ?? "") !== pronom) return "ratee";
  return verbeProbable(mots, i) ? "voulue" : "doute";
}

/**
 * « ben », « bah », « hum » et « bon ». `null` : la règle d'aujourd'hui s'applique. Un de ces mots écrit dans le texte
 * est gardé ; sans texte, il n'est coupé qu'entre deux silences.
 */
export function jugerMotDHesitation(mots: MotHorodate[], i: number, o: { texteValide?: string; silenceSec: number }): "garde" | "coupe" | null {
  const mot = normaliser(mots[i].mot);
  if (!["ben", "bah", "hum", "bon"].includes(mot)) return null;
  const texte = o.texteValide?.trim() ? tokens(o.texteValide) : null;
  if (texte?.includes(mot)) return "garde";
  // Absent du texte : « ben », « bah » et « hum » sont coupés comme aujourd'hui ; « bon » demande deux silences.
  if (texte && mot !== "bon") return null;
  return silenceAvant(mots, i, o.silenceSec) && silenceApres(mots, i, o.silenceSec) ? "coupe" : "garde";
}

/** La phrase dite autour du marqueur : jusqu'à la ponctuation finale ou un blanc, des deux côtés. */
function phraseDuMarqueur(mots: MotHorodate[], passage: number[], marqueur: number[], suite: number[]): number[] {
  const tous = [...new Set([...passage, ...marqueur, ...suite])].sort((a, b) => a - b);
  const coupure = (a: number, b: number) => finitPhrase(mots[a].mot) || mots[b].debutSec - mots[a].finSec >= BLANC_PHRASE_SEC;
  let debut = tous.indexOf(marqueur[0]);
  let fin = tous.indexOf(marqueur[marqueur.length - 1]);
  while (debut > 0 && !coupure(tous[debut - 1], tous[debut])) debut--;
  while (fin + 1 < tous.length && !coupure(tous[fin], tous[fin + 1])) fin++;
  return tous.slice(debut, fin + 1);
}

/** Au moins 2 des 3 premiers mots du passage reviennent, dans l'ordre (un passage d'un seul mot : ce mot). */
function redits(debut: string[], suite: string[]): boolean {
  const requis = Math.min(2, debut.length);
  const suivre = (d: number, s: number, n: number): boolean => {
    if (n >= requis) return true;
    for (let i = d; i < debut.length; i++) {
      for (let j = s; j < suite.length; j++) {
        if (memeMot(debut[i], suite[j]) && suivre(i + 1, j + 1, n + 1)) return true;
      }
    }
    return false;
  };
  return suivre(0, 0, 0);
}

/**
 * Index dans `mots`. `passage` : tout ce qui serait retiré aujourd'hui (phrase d'avant et marqueur compris) ;
 * `marqueur` : ses mots ; `suite` : les 12 mots suivants au plus, hors consignes. `ratee` : coupe d'aujourd'hui ;
 * `doute` : rien n'est coupé.
 */
export function jugerMarqueur(mots: MotHorodate[], passage: number[], marqueur: number[], suite: number[], o: { silenceSec: number }): Verdict {
  if (FORTS.test(formes(mots, phraseDuMarqueur(mots, passage, marqueur, suite)).join(" "))) return "ratee";
  const dansMarqueur = new Set(marqueur);
  const debut = passage.filter((i) => !dansMarqueur.has(i) && tokens(mots[i].mot).length).slice(0, 3);
  const silence = silenceAvant(mots, marqueur[0], o.silenceSec) || silenceApres(mots, marqueur[marqueur.length - 1], o.silenceSec);
  if (!debut.length || !silence) return "doute";
  const forme = (i: number) => tokens(mots[i].mot).join(" ");
  return redits(debut.map(forme), suite.map(forme).filter(Boolean)) ? "ratee" : "doute";
}
