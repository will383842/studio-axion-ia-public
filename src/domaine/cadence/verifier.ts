/**
 * NOYAU DE VÉRIFICATION D'ESPACEMENT (PUR : aucune écriture, aucun réseau, aucune horloge système).
 * Trois règles sur des posts planifiés :
 *  - écart minimal en heures entre deux posts d'un même compte : VIOLATION ;
 *  - même pilier + même cible : VIOLATION tant que l'écart en jours est inférieur à `repetitionJours` (J+4 accepté) ;
 *  - quota de posts par jour et par compte, ou jour sans publication (week-end) : AVERTISSEMENT.
 * Les heures sont des heures de Paris, converties par l'horloge sûre (changement d'heure compris).
 *
 * Les valeurs ne sont plus écrites en dur ici : `reglesEspacementCompte` les lit dans le registre de cadence
 * (`src/domaine/cadence/reglages.ts`), qui porte un objectif par COMPTE (`objectifsSemaine`). `REGLES_PAR_DEFAUT`
 * n'est plus que le repli, avec les valeurs d'avant, quand le registre ne connaît pas le compte.
 */
import { ajouterJoursParis, instantParis } from "@/lib/horloge-paris";
import type { IdReseau } from "@/domaine/types";
import { reglesCadence } from "./regles";
import { cleCadence, type EntreeCadence } from "./empreinte";
import { REGLAGES_CADENCE_DEFAUT, RESEAUX_CADENCE, objectifSemainePour, type ObjectifSemaine, type ReglagesCadence } from "./reglages";

export interface PostPlanifie extends EntreeCadence {
  id: string;
  reseau: string;
  /** AAAA-MM-JJ (Paris). */
  jour: string;
  /** HH:MM (Paris). */
  heure: string;
}

export interface ReglesEspacement {
  ecartMinH: number;
  quotaParJour: number;
  repetitionJours: number;
  /** Réseaux sans publication le samedi et le dimanche. */
  reseauxSansWeekend: string[];
}

/** Repli quand le registre de cadence ne dit rien d'un compte : les valeurs d'avant, inchangées. */
export const REGLES_PAR_DEFAUT: ReglesEspacement = {
  ecartMinH: 3,
  quotaParJour: 1,
  repetitionJours: 4,
  reseauxSansWeekend: ["linkedin"],
};

/** Ce que le noyau lit du registre de cadence : les objectifs par compte et les cadences par réseau. */
export type RegistreCadence = Pick<ReglagesCadence, "objectifsSemaine" | "reseaux">;

const WEEKEND = [0, 6];
const idReseau = (reseau: string): IdReseau | undefined => ((RESEAUX_CADENCE as readonly string[]).includes(reseau) ? (reseau as IdReseau) : undefined);
/** Objectif neutre : le registre ne connaît pas ce compte (aucun jour, aucun post). */
const objectifNeutre = (o: ObjectifSemaine): boolean =>
  o.joursAutorises.length === 0 && o.minParSemaine === 0 && o.maxParSemaine === 0 && o.ecartMinHeures === 0 && o.storiesParJour === 0;
/** Quota d'un jour déduit de l'objectif hebdomadaire : le maximum de la semaine réparti sur les jours autorisés. */
const quotaParJourDe = (o: ObjectifSemaine): number =>
  o.joursAutorises.length === 0 ? REGLES_PAR_DEFAUT.quotaParJour : Math.max(1, Math.ceil(o.maxParSemaine / o.joursAutorises.length));

/**
 * Règles d'espacement d'un COMPTE, lues dans le registre de cadence :
 *  - écart minimal ← `ecartMinHeures` de l'objectif du compte (le 3 h d'avant n'est plus qu'un repli) ;
 *  - quota du jour ← `maxParSemaine` réparti sur `joursAutorises` (le 1 post par jour n'est plus qu'un repli) ;
 *  - week-end ← un réseau n'est « sans week-end » que si l'objectif du compte n'autorise ni samedi ni dimanche. Les
 *    valeurs de départ de LinkedIn autorisent les 7 jours, dimanche compris : LinkedIn n'est donc plus exclu du
 *    week-end en dur, c'est le registre qui décide ;
 *  - répétition pilier+cible ← `base` : le registre n'a pas d'équivalent, c'est une règle du noyau.
 * Un compte absent du registre (objectif neutre) garde `base` tel quel, donc les valeurs d'avant.
 */
export function reglesEspacementCompte(
  reglages: RegistreCadence,
  cible: string,
  reseau: string,
  base: ReglesEspacement = REGLES_PAR_DEFAUT,
): ReglesEspacement {
  const o = objectifSemainePour(reglages, cible, idReseau(reseau));
  if (objectifNeutre(o)) return { ...base, reseauxSansWeekend: [...base.reseauxSansWeekend] };
  return {
    ecartMinH: o.ecartMinHeures,
    quotaParJour: quotaParJourDe(o),
    repetitionJours: base.repetitionJours,
    reseauxSansWeekend: o.joursAutorises.length > 0 && !WEEKEND.some((j) => o.joursAutorises.includes(j)) ? [reseau] : [],
  };
}

export interface Constat {
  code: "ecart" | "repetition" | "quota" | "weekend";
  niveau: "violation" | "avertissement";
  posts: string[];
  message: string;
}

/** Règles par défaut dont l'écart minimal vient des bases (règle de cadence du réseau) quand il est connu. */
export function reglesDuReseau(reseau: string, base: ReglesEspacement = REGLES_PAR_DEFAUT): ReglesEspacement {
  const ecart = reglesCadence(reseau)[0]?.ecartMinH;
  return { ...base, ecartMinH: ecart ?? base.ecartMinH };
}

const MS_JOUR = 86_400_000;

function jourSemaine(jour: string): number {
  return new Date(`${jour}T00:00:00Z`).getUTCDay();
}
const estWeekend = (jour: string) => [0, 6].includes(jourSemaine(jour));
const ecartJours = (a: string, b: string) => Math.round(Math.abs(Date.parse(b) - Date.parse(a)) / MS_JOUR);
const instantMs = (p: PostPlanifie) => Date.parse(instantParis(p.jour, p.heure));

export function verifierEspacement(posts: readonly PostPlanifie[], regles: ReglesEspacement = REGLES_PAR_DEFAUT): Constat[] {
  return verifierAvec(posts, () => regles, (p) => p.reseau);
}

/**
 * Mêmes constats que `verifierEspacement`, mais les règles de chaque post viennent du registre de cadence de son
 * COMPTE (`cible`), et l'espacement se compare entre posts d'un même compte. `base` sert de repli pour les comptes
 * que le registre ne connaît pas.
 */
export function verifierEspacementParCompte(
  posts: readonly PostPlanifie[],
  reglages: RegistreCadence = REGLAGES_CADENCE_DEFAUT,
  base: ReglesEspacement = REGLES_PAR_DEFAUT,
): Constat[] {
  return verifierAvec(posts, (p) => reglesEspacementCompte(reglages, p.cible, p.reseau, base), (p) => `${p.reseau}|${p.cible}`);
}

/** Le corps commun : les règles d'un post et la clé de regroupement (réseau, ou compte) viennent de l'appelant. */
function verifierAvec(posts: readonly PostPlanifie[], reglesDe: (p: PostPlanifie) => ReglesEspacement, groupe: (p: PostPlanifie) => string): Constat[] {
  const constats: Constat[] = [];
  const tries = [...posts].sort((a, b) => instantMs(a) - instantMs(b) || a.id.localeCompare(b.id));

  for (const [i, a] of tries.entries()) {
    const ra = reglesDe(a);
    if (ra.reseauxSansWeekend.includes(a.reseau) && estWeekend(a.jour)) {
      constats.push({ code: "weekend", niveau: "avertissement", posts: [a.id], message: `${a.reseau} : pas de publication le week-end (${a.jour}).` });
    }
    for (const b of tries.slice(i + 1)) {
      if (groupe(a) === groupe(b)) {
        const h = (instantMs(b) - instantMs(a)) / 3_600_000;
        if (h < ra.ecartMinH) {
          constats.push({ code: "ecart", niveau: "violation", posts: [a.id, b.id], message: `${a.reseau} : ${Math.round(h * 10) / 10} h d'écart, minimum ${ra.ecartMinH} h.` });
        }
      }
      if (cleCadence(a) === cleCadence(b) && ecartJours(a.jour, b.jour) < ra.repetitionJours) {
        constats.push({ code: "repetition", niveau: "violation", posts: [a.id, b.id], message: `Même pilier et même cible à moins de ${ra.repetitionJours} jours d'écart.` });
      }
    }
  }

  const parJour = new Map<string, PostPlanifie[]>();
  for (const p of tries) parJour.set(`${groupe(p)}|${p.jour}`, [...(parJour.get(`${groupe(p)}|${p.jour}`) ?? []), p]);
  for (const [cle, liste] of parJour) {
    const quota = reglesDe(liste[0]).quotaParJour;
    if (liste.length > quota) {
      constats.push({ code: "quota", niveau: "avertissement", posts: liste.map((p) => p.id), message: `${cle.replace("|", " le ")} : ${liste.length} posts, quota ${quota} par jour.` });
    }
  }
  return constats;
}

/** Premier jour, à partir de `depuis`, sans week-end interdit et sous le quota du réseau. */
export function prochainJourLibre(reseau: string, depuis: string, posts: readonly PostPlanifie[], regles: ReglesEspacement = REGLES_PAR_DEFAUT): string {
  return prochainJourLibreAvec(reseau, depuis, posts, regles, (p) => p.reseau === reseau);
}

/** Premier jour libre d'un COMPTE : week-end et quota lus dans le registre de cadence (voir `reglesEspacementCompte`). */
export function prochainJourLibreParCompte(
  reseau: string,
  cible: string,
  depuis: string,
  posts: readonly PostPlanifie[],
  reglages: RegistreCadence = REGLAGES_CADENCE_DEFAUT,
  base: ReglesEspacement = REGLES_PAR_DEFAUT,
): string {
  return prochainJourLibreAvec(reseau, depuis, posts, reglesEspacementCompte(reglages, cible, reseau, base), (p) => p.reseau === reseau && p.cible === cible);
}

function prochainJourLibreAvec(reseau: string, depuis: string, posts: readonly PostPlanifie[], regles: ReglesEspacement, duCompte: (p: PostPlanifie) => boolean): string {
  let jour = depuis;
  for (let i = 0; i < 366; i++, jour = ajouterJoursParis(jour, 1)) {
    if (regles.reseauxSansWeekend.includes(reseau) && estWeekend(jour)) continue;
    if (posts.filter((p) => duCompte(p) && p.jour === jour).length >= regles.quotaParJour) continue;
    return jour;
  }
  return jour;
}
