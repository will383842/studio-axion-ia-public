/**
 * LE CONTRAT « ANIMATION » (fiche A-07) : une animation est accrochée à un MOT dit, pas à une seconde. Quand une coupe est
 * remise ou retirée, elle suit son mot ; si son mot n'existe plus, elle est retirée et on le dit. PUR : aucun réseau, aucune
 * date, aucun hasard. Personne ne l'appelle encore.
 *
 * Les mots sont ceux de la vidéo MONTÉE. `retirees` ne porte jamais de texte dit.
 */
import { z } from "zod";
import { DOSAGES, type DosageMotion } from "@/briques/dosage-motion/types";
import { normaliser } from "@/briques/coupes/texte";
import { schemaElementV4, type ElementV4Plan } from "./facecam-animee/plan";
import { schemaAccordScene, schemaScene, type AccordScene, type SceneInventee } from "./scene-inventee";
import type { MotHorodate } from "./types";

/** `priseSec` : début du même mot dans la PRISE ; l'appelant le donne quand il le connaît. */
export type MotMonte = MotHorodate & { priseSec?: number };
/** « Quel moteur a servi ». */
export type MoteurAnimation = "aucun" | "cartes" | "plaquettes-v4";
/** Indice dans les mots montés ; instant = début du mot + décalage. */
export interface Ancre {
  mot: number;
  decalageSec: number;
}
export interface PlaquetteAncree {
  /** Unique dans le bloc : « p1 », « p2 »… ; ne change jamais ensuite. */
  id: string;
  /** `ElementV4Plan.id` (le nom du modèle). */
  modele: string;
  /** Mots couverts, bornes comprises. */
  motDebut: number;
  motFin: number;
  /** Début de la plaquette − début de `motDebut`. */
  decalageDebutSec: number;
  /** Retard ajouté pour ne pas chevaucher la précédente ; recalculé à chaque `recaler`. */
  reportDebutSec?: number;
  /** Fin de la plaquette − fin de `motFin`. */
  decalageFinSec: number;
  ancres: { champ: "lignes" | "instants" | "verdict"; rang: number; ancre: Ancre }[];
  /** Les instants internes y sont ceux d'origine, remplacés par `versTemps`. */
  /** `scene` et `accord` (D-16) : la scène inventée et le « oui » donné pour elle. */
  contenu: Omit<ElementV4Plan, "id" | "debut" | "fin" | "motIndex"> & { scene?: SceneInventee; accord?: AccordScene };
  /** Pourquoi cette animation, en français simple (D-06) ; absente des blocs d'avant. */
  raison?: string;
}
export interface BlocAnimation {
  version: 1;
  moteur: MoteurAnimation;
  niveau: DosageMotion;
  numeroStyle: number;
  plaquettes: PlaquetteAncree[];
}
export interface PlaquetteRetiree {
  id: string;
  modele: string;
  raison: "mot-supprime";
}

/** Écart admis entre un instant interne et le début de son mot. */
const TOLERANCE_MOT_SEC = 0.2;
/** Écart admis entre les instants de prise d'un même mot. */
const TOLERANCE_PRISE_SEC = 0.12;
/** Au-delà, la suite commune coûterait trop au serveur : `priseSec` est exigé. */
const MOTS_MAX_SUITE = 4000;
/** Durée en dessous de laquelle une plaquette repoussée est retirée. */
const DUREE_MIN_PLAQUETTE_SEC = 0.8;

const arrondi = (x: number) => Math.round(x * 1000) / 1000;
const instant = (x: number) => Math.max(0, arrondi(x));

/** Le mot le plus proche de `t`. */
function motLePlusProche(mots: readonly MotMonte[], t: number): number {
  let meilleur = 0;
  for (let i = 1; i < mots.length; i++) if (Math.abs(mots[i].debutSec - t) < Math.abs(mots[meilleur].debutSec - t)) meilleur = i;
  return meilleur;
}

/** Le dernier mot qui commence avant `t` (strictement) ; 0 s'il n'y en a pas. */
function dernierMotAvant(mots: readonly MotMonte[], t: number): number {
  let i = 0;
  for (let k = 0; k < mots.length; k++) if (mots[k].debutSec < t) i = k;
  return i;
}

/**
 * Le mot d'un instant interne : celui dont le début est le plus proche à 0,2 s près (des mots très courts se suivent à moins
 * de 0,2 s), sinon le dernier commencé.
 */
function motDeLInstant(mots: readonly MotMonte[], t: number): number {
  const proche = motLePlusProche(mots, t);
  return Math.abs(mots[proche].debutSec - t) <= TOLERANCE_MOT_SEC ? proche : dernierMotAvant(mots, t);
}

export function depuisElements(elements: readonly ElementV4Plan[], mots: readonly MotMonte[], x: { moteur: MoteurAnimation; niveau: DosageMotion; numeroStyle: number }): BlocAnimation {
  const bloc: BlocAnimation = { version: 1, moteur: x.moteur, niveau: x.niveau, numeroStyle: x.numeroStyle, plaquettes: [] };
  if (!mots.length) return bloc;
  bloc.plaquettes = elements.map((element, k) => {
    const { id: modele, debut, fin, motIndex, ...contenu } = structuredClone(element);
    const motDebut = motIndex !== undefined && mots[motIndex] ? motIndex : motLePlusProche(mots, debut);
    const motFin = Math.max(motDebut, dernierMotAvant(mots, fin));
    const ancre = (t: number): Ancre => {
      const mot = motDeLInstant(mots, t);
      return { mot, decalageSec: t - mots[mot].debutSec };
    };
    const ancres: PlaquetteAncree["ancres"] = [
      ...(contenu.lignes ?? []).map((l, rang) => ({ champ: "lignes" as const, rang, ancre: ancre(l.a) })),
      ...(contenu.instants ?? []).map((t, rang) => ({ champ: "instants" as const, rang, ancre: ancre(t) })),
      ...(contenu.verdict ? [{ champ: "verdict" as const, rang: 0, ancre: ancre(contenu.verdict.a) }] : []),
    ];
    return { id: `p${k + 1}`, modele, motDebut, motFin, decalageDebutSec: debut - mots[motDebut].debutSec, decalageFinSec: fin - mots[motFin].finSec, ancres, contenu };
  });
  return bloc;
}

/** Une plaquette dont un mot sort de la liste n'est pas rendue. */
function elementDe(p: PlaquetteAncree, mots: readonly MotMonte[]): ElementV4Plan | null {
  if (!mots[p.motDebut] || !mots[p.motFin] || p.ancres.some((a) => !mots[a.ancre.mot])) return null;
  const contenu = structuredClone(p.contenu);
  for (const { champ, rang, ancre } of p.ancres) {
    const t = instant(mots[ancre.mot].debutSec + ancre.decalageSec);
    if (champ === "lignes" && contenu.lignes?.[rang]) contenu.lignes[rang].a = t;
    else if (champ === "instants" && contenu.instants?.[rang] !== undefined) contenu.instants[rang] = t;
    else if (champ === "verdict" && contenu.verdict) contenu.verdict.a = t;
  }
  const debut = instant(mots[p.motDebut].debutSec + p.decalageDebutSec + (p.reportDebutSec ?? 0));
  const fin = Math.max(debut, instant(mots[p.motFin].finSec + p.decalageFinSec));
  return { ...contenu, id: p.modele, debut, fin, motIndex: p.motDebut };
}

export function versTemps(bloc: BlocAnimation, mots: readonly MotMonte[]): ElementV4Plan[] {
  return bloc.plaquettes.flatMap((p) => elementDe(p, mots) ?? []);
}

/** Nouvel indice de chaque ancien mot (absent : le mot n'est plus là), par l'instant de prise. */
function parPrise(anciens: readonly MotMonte[], nouveaux: readonly MotMonte[]): (number | undefined)[] {
  const formes = nouveaux.map((m) => normaliser(m.mot));
  const pris = new Set<number>();
  return anciens.map((ancien) => {
    const forme = normaliser(ancien.mot);
    let meilleur: number | undefined;
    let ecart = TOLERANCE_PRISE_SEC + 1e-9;
    for (let j = 0; j < nouveaux.length; j++) {
      const d = Math.abs(nouveaux[j].priseSec! - ancien.priseSec!);
      if (d <= ecart && formes[j] === forme && !pris.has(j)) [meilleur, ecart] = [j, d];
    }
    if (meilleur !== undefined) pris.add(meilleur);
    return meilleur;
  });
}

/**
 * Nouvel indice de chaque ancien mot, par la plus longue suite commune des formes, comptée depuis la FIN : quand un groupe
 * répété est coupé, c'est la dernière redite qui reste (les coupes gardent la dernière prise d'une phrase).
 */
function parSuite(anciens: readonly MotMonte[], nouveaux: readonly MotMonte[]): (number | undefined)[] {
  const a = anciens.map((m) => normaliser(m.mot)).reverse();
  const b = nouveaux.map((m) => normaliser(m.mot)).reverse();
  const large = b.length + 1;
  const t = new Uint16Array((a.length + 1) * large);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) t[i * large + j] = a[i] === b[j] ? t[(i + 1) * large + j + 1] + 1 : Math.max(t[(i + 1) * large + j], t[i * large + j + 1]);
  const sortie: (number | undefined)[] = a.map(() => undefined);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) sortie[a.length - 1 - i++] = b.length - 1 - j++;
    else if (t[(i + 1) * large + j] >= t[i * large + j + 1]) i++;
    else j++;
  }
  return sortie;
}

function correspondance(anciens: readonly MotMonte[], nouveaux: readonly MotMonte[]): (number | undefined)[] {
  const dates = (mots: readonly MotMonte[]) => mots.every((m) => m.priseSec !== undefined);
  if (dates(anciens) && dates(nouveaux)) return parPrise(anciens, nouveaux);
  if (anciens.length > MOTS_MAX_SUITE || nouveaux.length > MOTS_MAX_SUITE) return [];
  return parSuite(anciens, nouveaux);
}

/** La plaquette portée sur les nouveaux mots, ou `null` si son début ou un instant interne n'est plus dit. */
function porter(p: PlaquetteAncree, vers: readonly (number | undefined)[], anciens: readonly MotMonte[]): PlaquetteAncree | null {
  const motDebut = vers[p.motDebut];
  if (motDebut === undefined) return null;
  // D-16 : une scène écrit des mots qui ne portent pas tous un moment ; l'un d'eux coupé, elle ne se montre plus.
  const montres = new Set((p.contenu.scene?.pieces ?? []).flatMap((q) => (q.sorte === "icone" ? [] : q.texte.split(/\s+/).map(normaliser))));
  for (let i = p.motDebut; montres.size && i <= p.motFin; i++) if (vers[i] === undefined && anciens[i] && montres.has(normaliser(anciens[i].mot))) return null;
  let motFin = motDebut;
  for (let i = p.motFin; i > p.motDebut; i--) {
    const j = vers[i];
    if (j !== undefined) {
      motFin = Math.max(motDebut, j);
      break;
    }
  }
  const ancres: PlaquetteAncree["ancres"] = [];
  for (const a of p.ancres) {
    const mot = vers[a.ancre.mot];
    if (mot === undefined) return null;
    ancres.push({ ...a, ancre: { mot, decalageSec: a.ancre.decalageSec } });
  }
  const portee = { ...p, motDebut, motFin, ancres };
  delete portee.reportDebutSec;
  return portee;
}

export function recaler(bloc: BlocAnimation, anciens: readonly MotMonte[], nouveaux: readonly MotMonte[]): { bloc: BlocAnimation; retirees: PlaquetteRetiree[] } {
  const vers = correspondance(anciens, nouveaux);
  const portees = bloc.plaquettes.map((p) => porter(p, vers, anciens));
  // Jamais de chevauchement : dans l'ordre du temps, la suivante commence à la fin de la précédente, ou disparaît.
  const ordre = portees
    .flatMap((p, k) => {
      const e = p && elementDe(p, nouveaux);
      return p && e ? [{ k, p, e }] : [];
    })
    .sort((x, y) => x.e.debut - y.e.debut || x.e.fin - y.e.fin);
  const gardees = new Map<number, PlaquetteAncree>();
  let finPrecedente = 0;
  for (const { k, p, e } of ordre) {
    if (e.debut >= finPrecedente - 0.001) gardees.set(k, p);
    else if (e.fin - finPrecedente >= DUREE_MIN_PLAQUETTE_SEC - 1e-9) gardees.set(k, { ...p, reportDebutSec: arrondi(finPrecedente - nouveaux[p.motDebut].debutSec - p.decalageDebutSec) });
    else continue;
    finPrecedente = e.fin;
  }
  const retirees = bloc.plaquettes.flatMap((p, k) => (gardees.has(k) ? [] : [{ id: p.id, modele: p.modele, raison: "mot-supprime" as const }]));
  return { bloc: { ...bloc, plaquettes: bloc.plaquettes.flatMap((_p, k) => gardees.get(k) ?? []) }, retirees };
}

const indice = z.number().int().min(0);
const schemaPlaquette = z
  .object({
    id: z.string().min(1),
    modele: z.string().min(1).max(40),
    motDebut: indice,
    motFin: indice,
    decalageDebutSec: z.number(),
    reportDebutSec: z.number().min(0).optional(),
    decalageFinSec: z.number(),
    ancres: z.array(z.object({ champ: z.enum(["lignes", "instants", "verdict"]), rang: indice, ancre: z.object({ mot: indice, decalageSec: z.number() }) })),
    // Une scène ou un accord illisible s'oublie seul : les autres animations du bloc restent.
    contenu: schemaElementV4.omit({ id: true, debut: true, fin: true, motIndex: true }).extend({ scene: schemaScene.optional().catch(undefined), accord: schemaAccordScene.optional().catch(undefined) }),
    raison: z.string().max(120).optional(),
  })
  .refine((p) => p.motFin >= p.motDebut);

const schemaBloc = z.object({
  version: z.literal(1),
  moteur: z.enum(["aucun", "cartes", "plaquettes-v4"]),
  niveau: z.enum(DOSAGES),
  numeroStyle: indice,
  plaquettes: z.array(schemaPlaquette).refine((l) => new Set(l.map((p) => p.id)).size === l.length),
});

/** Forme inconnue ou autre version : `null`. Ne lève jamais. */
export function lireBlocAnimation(brut: unknown): BlocAnimation | null {
  const lu = schemaBloc.safeParse(brut);
  return lu.success ? lu.data : null;
}
