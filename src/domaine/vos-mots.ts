/**
 * Fiche X-36 : vos mots à vous (noms d'outils, de marques, sigles) pour la transcription face caméra. Fonctions PURES.
 * Un mot douteux est signalé, jamais remplacé : la correction reste un geste de la personne filmée.
 */
export const MOTS_MAX = 100;
export const MOT_LONGUEUR_MAX = 40;
const MOT_LONGUEUR_MIN = 2;
const MOTS_A_LA_SUITE_MAX = 4;
/** Caractères sur les 200 que l'outil de transcription garde : le reste revient au début de la liste maison. */
export const PART_PERSONNELLE = 140;

const PROBA_SURE = 0.6;
const LETTRES_MIN = 4;
const LETTRES_ECART_MAX = 2;
const PASSAGE_MAX = 3;
const A_VERIFIER_MAX = 5;

export interface MotPersonnel {
  mot: string;
  ajouteLe: string;
}

export function nettoyerMot(mot: string): string {
  return mot.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Casse et accents ignorés. */
export function cleDuMot(mot: string): string {
  return nettoyerMot(mot).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function formeRefusee(mot: string): string | null {
  if (!mot) return "Écrivez le mot à ajouter.";
  if (mot.length > MOT_LONGUEUR_MAX) return `Ce mot est trop long : ${MOT_LONGUEUR_MAX} signes au plus.`;
  if (mot.length < MOT_LONGUEUR_MIN) return `Ce mot est trop court : ${MOT_LONGUEUR_MIN} signes au moins.`;
  if (mot.split(" ").length > MOTS_A_LA_SUITE_MAX) return `${MOTS_A_LA_SUITE_MAX} mots à la suite au plus.`;
  if (!/^[\p{L}\p{M}\p{N} .'’&-]+$/u.test(mot) || !/[\p{L}\p{N}]/u.test(mot)) return "Lettres, chiffres, espaces, tirets, points, apostrophes et « & » seulement.";
  return null;
}

/** La phrase du refus, ou `null` si le mot peut entrer dans la liste. */
export function refusDuMot(mot: string, liste: readonly MotPersonnel[]): string | null {
  const net = nettoyerMot(mot);
  const forme = formeRefusee(net);
  if (forme) return forme;
  if (liste.some((x) => cleDuMot(x.mot) === cleDuMot(net))) return "Ce mot est déjà dans votre liste.";
  if (liste.length >= MOTS_MAX) return `${MOTS_MAX} mots au plus : retirez-en un.`;
  return null;
}

/** Liste enregistrée : l'illisible est écarté, le plus récent d'abord, sans doublon. */
export function lireVosMots(brut: unknown): MotPersonnel[] {
  if (!Array.isArray(brut)) return [];
  const lus = (brut as Partial<Record<keyof MotPersonnel, unknown>>[]).flatMap((x) => {
    if (typeof x?.mot !== "string" || typeof x.ajouteLe !== "string") return [];
    const mot = nettoyerMot(x.mot);
    return formeRefusee(mot) ? [] : [{ mot, ajouteLe: x.ajouteLe }];
  });
  const vus = new Set<string>();
  return lus
    .sort((a, b) => b.ajouteLe.localeCompare(a.ajouteLe))
    .filter((x) => (vus.has(cleDuMot(x.mot)) ? false : (vus.add(cleDuMot(x.mot)), true)))
    .slice(0, MOTS_MAX);
}

/**
 * Glossaire donné à l'outil, qui prend les termes dans l'ordre : vos mots d'abord (dans l'ordre reçu, `PART_PERSONNELLE`
 * caractères au plus, aucun coupé), puis la liste maison.
 */
export function glossaireAvecVosMots(maison: readonly string[], vos: readonly MotPersonnel[]): string[] {
  const tete: string[] = [];
  const pris = new Set<string>();
  let occupe = 0; // même compte que l'outil : deux signes de séparation par terme déjà pris
  for (const { mot } of vos) {
    if (pris.has(cleDuMot(mot)) || occupe + mot.length > PART_PERSONNELLE) continue;
    tete.push(mot);
    pris.add(cleDuMot(mot));
    occupe += mot.length + 2;
  }
  return [...tete, ...maison.filter((t) => !pris.has(cleDuMot(t)))];
}

/** Forme collée : sans accent, casse, espace ni ponctuation. */
const collee = (texte: string) => cleDuMot(texte).replace(/[^\p{L}\p{N}&]/gu, "");
const ELISION = /^[«"(]*(?:qu|[ldjcnsmt])['’]/iu;
const BORDS = /^[\s.,;:!?…«»"()]+|[\s.,;:!?…«»"()]+$/g;

function distance(a: string, b: string): number {
  let avant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const ligne = [i];
    for (let j = 1; j <= b.length; j++) ligne[j] = Math.min(avant[j] + 1, ligne[j - 1] + 1, avant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    avant = ligne;
  }
  return avant[b.length];
}

/**
 * Passages peu sûrs (un mot au moins sous 0,6) et proches d'un mot de votre liste : cinq au plus, dans l'ordre dit. Un
 * passage déjà bien écrit ne rend rien, ni lui ni ses voisins.
 */
export function motsAVerifier(
  mots: readonly { mot: string; debutSec: number; finSec: number; proba?: number }[],
  vos: readonly MotPersonnel[],
): { lu: string; propose: string; debutSec: number }[] {
  const liste = vos.map((v) => ({ mot: v.mot, forme: collee(v.mot) })).filter((v) => v.forme.length >= LETTRES_MIN);
  if (!liste.length) return [];
  const passages = mots.flatMap((_, debut) =>
    Array.from({ length: Math.min(PASSAGE_MAX, mots.length - debut) }, (_, k) => {
      const dits = mots.slice(debut, debut + k + 1);
      const texte = dits.map((m) => m.mot.trim()).join(" ");
      // « l'audit » est « audit » bien écrit : les deux lectures sont essayées.
      const lectures = [texte, texte.replace(ELISION, "")].map((t) => ({ lu: t.replace(BORDS, ""), forme: collee(t) }));
      return { debut, fin: debut + k + 1, dits, lectures };
    }),
  );
  const prisIndex = new Set<number>();
  const libre = (p: { debut: number; fin: number }) => Array.from({ length: p.fin - p.debut }, (_, i) => p.debut + i).every((i) => !prisIndex.has(i));
  const prendre = (p: { debut: number; fin: number }) => {
    for (let i = p.debut; i < p.fin; i++) prisIndex.add(i);
  };
  for (const p of passages) if (libre(p) && p.lectures.some((l) => liste.some((v) => v.forme === l.forme))) prendre(p);

  const proches = passages
    .filter((p) => p.dits.some((m) => typeof m.proba === "number" && m.proba < PROBA_SURE))
    .flatMap((p) =>
      p.lectures.flatMap((l) =>
        liste.flatMap((v) => {
          const d = distance(l.forme, v.forme);
          return d > 0 && d <= LETTRES_ECART_MAX && d * 3 < v.forme.length ? [{ ...p, d, lu: l.lu, propose: v.mot }] : [];
        }),
      ),
    )
    .sort((a, b) => a.d - b.d || a.fin - a.debut - (b.fin - b.debut) || a.debut - b.debut);
  const retenus: typeof proches = [];
  for (const p of proches) {
    if (!libre(p)) continue;
    prendre(p);
    retenus.push(p);
  }
  return retenus
    .sort((a, b) => a.debut - b.debut)
    .slice(0, A_VERIFIER_MAX)
    .map((p) => ({ lu: p.lu, propose: p.propose, debutSec: p.dits[0].debutSec }));
}
