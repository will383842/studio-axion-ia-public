/**
 * PLUSIEURS CHOIX DE COUPES, UN SEUL MONTAGE (B-11b). PUR. Appelé par `trierPassages` (service).
 *
 * Une coupe décalée = la coupe du studio rétablie + une coupe demandée à d'autres bornes (`exacte` : jamais recalées).
 * `coupeId` lie la demande au passage qu'elle remplace : tout nouveau choix sur ce passage la retire d'abord.
 */
import { ajusterCoupe, DUREE_COUPE_MIN_SEC } from "@/briques/coupes/ajuster";
import { memeMot, tokens } from "@/briques/coupes/texte";
import type { CoupeFacecam } from "@/domaine/facecam";
import type { MotHorodate } from "@/domaine/types";
import { EPS } from "@/lib/tolerance";
import { recalerPassages, type EtatMonteur, mettreDeCote, oublierDeCote } from "./appliquer";
import { coupesActives, type CoupeDemandee } from "./temps";

export type ChoixPassage = { id: string; choix: "couper" } | { id: string; choix: "garder" } | { id: string; choix: "decaler"; debutSec: number; finSec: number };
export type EtatPassage = "a-verifier" | "coupe" | "garde" | "decale";

export interface PassageAVerifier {
  id: string;
  type: CoupeFacecam["type"];
  niveau: "doute" | "probable" | "sur";
  raisons: string[];
  libelle?: string;
  debutSec: number;
  finSec: number;
  etat: EtatPassage;
}

export interface RefusPassage {
  id: string;
  message: string;
}

export interface ResultatChoix {
  etat: EtatMonteur;
  refus: RefusPassage[];
  /** Le MONTAGE change (un doute gardé ne le change pas). */
  change: boolean;
}

export const CHOIX_MAX = 60;

const DANS_UN_MOT_SEC = 0.02;
const AJOUT_RESPIRATION_SEC = 0.2;
const MOTS_REDITS_MIN = 3;
const PART_REDITE_MIN = 0.6;
const LONGUEUR_MAX = 4 / 3;
const BLANC_DE_PHRASE_SEC = 0.7;
const RANG = { doute: 0, probable: 1, sur: 2 } as const;

const INCONNU = "Ce passage n'existe plus.";
const HORS_PRISE = "Ce moment n'existe pas dans la prise.";

type Demande = CoupeDemandee;

const arrondi = (x: number) => +x.toFixed(3);
const demandesDe = (etat: EtatMonteur): Demande[] => etat.reglages.coupesDemandees;

interface Passage {
  coupe: CoupeFacecam;
  doute: boolean;
}

function trouver(etat: EtatMonteur, id: string): Passage | undefined {
  const auto = etat.facecam.coupes.auto.find((c) => c.id === id);
  if (auto) return { coupe: auto, doute: false };
  const doute = etat.facecam.coupes.doutes?.find((c) => c.id === id);
  return doute && { coupe: doute, doute: true };
}

/** La demande qui tient aujourd'hui lieu de ce passage (coupé ou décalé à la main). */
const exacteDe = (etat: EtatMonteur, id: string) => demandesDe(etat).find((d) => d.coupeId === id && d.exacte);

const deCoteDe = (etat: EtatMonteur, id: string): Demande[] => (etat.reglages.demandesMisesDeCote ?? []).filter((d) => d.coupeId === id);

/** Nouvel état : la demande liée s'en va, le passage est rétabli ou non, et `demande` prend sa place. */
function remplacer(etat: EtatMonteur, id: string, retabli: boolean, demande?: Demande): EtatMonteur {
  const retablies = etat.facecam.coupes.retablies.filter((x) => x !== id);
  if (retabli) retablies.push(id);
  const liees = demandesDe(etat).filter((d) => d.coupeId === id);
  // B-11b : rétablir range la demande à la main ; recouper sans nouvelles bornes la reprend.
  const rendues = !retabli && !demande && !liees.length ? deCoteDe(etat, id) : [];
  // Des bornes à la main remplacent celles du studio : le passage automatique reste « rétabli » sous elles.
  if (rendues.some((d) => d.exacte) && etat.facecam.coupes.auto.some((c) => c.id === id)) retablies.push(id);
  const coupesDemandees = [...demandesDe(etat).filter((d) => d.coupeId !== id), ...(demande ? [demande] : rendues)];
  const reglages = retabli && !demande ? mettreDeCote(etat.reglages, id, liees) : demande || rendues.length ? oublierDeCote(etat.reglages, id) : etat.reglages;
  return { facecam: { ...etat.facecam, coupes: { ...etat.facecam.coupes, retablies } }, reglages: { ...reglages, coupesDemandees } };
}

const exacte = (id: string, debutSec: number, finSec: number): Demande => ({ id: `choix-${id}`, coupeId: id, debutSec, finSec, exacte: true });

function finir(depart: EtatMonteur, suivant: EtatMonteur, refus: RefusPassage[]): ResultatChoix {
  if (suivant === depart) return { etat: depart, refus, change: false };
  const montage = (e: EtatMonteur) => JSON.stringify(coupesActives(e.facecam, demandesDe(e)));
  return { etat: recalerPassages(suivant), refus, change: montage(depart) !== montage(suivant) };
}

const refuser = (etat: EtatMonteur, id: string, message: string): ResultatChoix => ({ etat, refus: [{ id, message }], change: false });

export function passagesAVerifier(etat: EtatMonteur): PassageAVerifier[] {
  const { auto, retablies, doutes } = etat.facecam.coupes;
  if (!doutes?.length) return [];
  const gardes = new Set(retablies);
  const passage = (c: CoupeFacecam, doute: boolean): PassageAVerifier => {
    const d = exacteDe(etat, c.id);
    const bornes = d ?? c;
    const deplace = !!d && (d.debutSec !== c.debutSec || d.finSec !== c.finSec);
    return {
      id: c.id,
      type: c.type,
      niveau: c.niveau ?? (doute ? "doute" : "sur"),
      raisons: c.raisons ?? [],
      ...(c.libelle ? { libelle: c.libelle } : {}),
      debutSec: bornes.debutSec,
      finSec: bornes.finSec,
      etat: d ? (deplace ? "decale" : "coupe") : gardes.has(c.id) ? "garde" : doute ? "a-verifier" : "coupe",
    };
  };
  return [...auto.map((c) => passage(c, false)), ...doutes.map((c) => passage(c, true))].sort((a, b) => RANG[a.niveau] - RANG[b.niveau] || a.debutSec - b.debutSec);
}

/** Les bornes tiennent entre les coupes voisines : `ajusterCoupe` les rend telles quelles. */
function tientEntreVoisines(etat: EtatMonteur, coupe: CoupeFacecam, debutSec: number, finSec: number, dureeSec: number): boolean {
  const autres = coupesActives(
    { coupes: { ...etat.facecam.coupes, auto: etat.facecam.coupes.auto.filter((c) => c.id !== coupe.id) } },
    demandesDe(etat).filter((d) => d.coupeId !== coupe.id),
  );
  const milieu = (c: { debutSec: number; finSec: number }) => (c.debutSec + c.finSec) / 2;
  const avant = autres.filter((c) => milieu(c) < milieu(coupe)).at(-1);
  const apres = autres.find((c) => milieu(c) >= milieu(coupe));
  const voisine = (c: { debutSec: number; finSec: number }, id: string): CoupeFacecam => ({ id, type: "silence", debutSec: c.debutSec, finSec: c.finSec });
  const liste = [...(avant ? [voisine(avant, "avant:")] : []), coupe, ...(apres ? [voisine(apres, "apres:")] : [])];
  const rendue = ajusterCoupe(liste, coupe.id, { debutSec, finSec }, dureeSec).find((c) => c.id === coupe.id)!;
  return Math.abs(rendue.debutSec - debutSec) < EPS && Math.abs(rendue.finSec - finSec) < EPS;
}

function refusDecalage(etat: EtatMonteur, coupe: CoupeFacecam, debutSec: number, finSec: number, mots: readonly MotHorodate[], dureeSec: number): string | undefined {
  if (!Number.isFinite(debutSec) || !Number.isFinite(finSec) || debutSec < 0 || finSec > dureeSec + EPS || finSec - debutSec < DUREE_COUPE_MIN_SEC - EPS) return HORS_PRISE;
  if (!mots.length) return "Je ne peux pas vérifier ce décalage pour le moment.";
  const dansUnMot = (t: number) => mots.some((m) => t > m.debutSec + DANS_UN_MOT_SEC + EPS && t < m.finSec - DANS_UN_MOT_SEC - EPS);
  if (dansUnMot(debutSec) || dansUnMot(finSec)) return "Ce décalage couperait un mot.";
  if (!tientEntreVoisines(etat, coupe, debutSec, finSec, dureeSec)) return "Ce passage touche la coupe d'à côté.";
  return undefined;
}

export function appliquerChoix(etat: EtatMonteur, choix: readonly ChoixPassage[], mots: readonly MotHorodate[], dureePriseSec: number): ResultatChoix {
  const derniers = new Map(choix.map((c) => [c.id, c]));
  const refus: RefusPassage[] = [];
  let suivant = etat;
  for (const c of derniers.values()) {
    const p = trouver(suivant, c.id);
    if (!p) {
      refus.push({ id: c.id, message: INCONNU });
    } else if (c.choix === "garder") {
      suivant = remplacer(suivant, c.id, true);
    } else if (c.choix === "couper") {
      suivant = remplacer(suivant, c.id, false, p.doute && !deCoteDe(suivant, c.id).length ? exacte(c.id, p.coupe.debutSec, p.coupe.finSec) : undefined);
    } else {
      const [debutSec, finSec] = [arrondi(c.debutSec), arrondi(c.finSec)];
      const message = refusDecalage(suivant, p.coupe, debutSec, finSec, mots, dureePriseSec);
      if (message) refus.push({ id: c.id, message });
      else suivant = remplacer(suivant, c.id, !p.doute, exacte(c.id, debutSec, finSec));
    }
  }
  return finir(etat, suivant, refus);
}

export function decalerCoupe(etat: EtatMonteur, id: string, bornes: { debutSec?: number; finSec?: number }, mots: readonly MotHorodate[], dureePriseSec: number): ResultatChoix {
  const p = trouver(etat, id);
  if (!p) return refuser(etat, id, INCONNU);
  const actuelles = exacteDe(etat, id) ?? p.coupe;
  return appliquerChoix(etat, [{ id, choix: "decaler", debutSec: bornes.debutSec ?? actuelles.debutSec, finSec: bornes.finSec ?? actuelles.finSec }], mots, dureePriseSec);
}

export function remettreRespiration(etat: EtatMonteur, id: string, ajoutSec = AJOUT_RESPIRATION_SEC): ResultatChoix {
  const p = trouver(etat, id);
  if (!p) return refuser(etat, id, INCONNU);
  if (p.coupe.type !== "silence" && p.coupe.type !== "hesitation") return refuser(etat, id, "Une respiration se remet seulement dans un blanc ou une hésitation.");
  const demande = exacteDe(etat, id);
  if (!demande && (p.doute || etat.facecam.coupes.retablies.includes(id))) return refuser(etat, id, "Ce passage n'est pas coupé.");
  if (!Number.isFinite(ajoutSec) || ajoutSec <= 0) return refuser(etat, id, HORS_PRISE);
  const actuelles = demande ?? p.coupe;
  const [debutSec, finSec] = [arrondi(actuelles.debutSec + ajoutSec / 2), arrondi(actuelles.finSec - ajoutSec / 2)];
  const reste = finSec - debutSec >= DUREE_COUPE_MIN_SEC - EPS;
  return finir(etat, remplacer(etat, id, !reste || !p.doute, reste ? exacte(id, debutSec, finSec) : undefined), []);
}

/** Nombre de formes de `a` retrouvées dans `b`, dans l'ordre (plus longue suite commune). */
function redites(a: string[], b: string[]): number {
  let ligne = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const suivante = [0];
    for (let j = 1; j <= b.length; j++) suivante[j] = memeMot(x, b[j - 1]) ? ligne[j - 1] + 1 : Math.max(ligne[j], suivante[j - 1]);
    ligne = suivante;
  }
  return ligne[b.length];
}

export function choisirPrise(etat: EtatMonteur, id: string, mots: readonly MotHorodate[]): ResultatChoix {
  const p = trouver(etat, id);
  if (!p) return refuser(etat, id, INCONNU);
  if (p.coupe.type !== "reprise") return refuser(etat, id, "Seule une phrase reprise a une autre prise.");
  const milieu = (m: MotHorodate) => (m.debutSec + m.finSec) / 2;
  const coupes = mots.filter((m) => milieu(m) >= p.coupe.debutSec && milieu(m) <= p.coupe.finSec);
  const autres = coupesActives(
    { coupes: { ...etat.facecam.coupes, auto: etat.facecam.coupes.auto.filter((c) => c.id !== id) } },
    demandesDe(etat).filter((d) => d.coupeId !== id),
  );
  // L'autre prise : la phrase gardée juste après la coupe, jusqu'à sa ponctuation, un long blanc ou la coupe suivante.
  const phrase: MotHorodate[] = [];
  for (const m of mots.filter((x) => milieu(x) > p.coupe.finSec)) {
    const retire = autres.some((c) => milieu(m) >= c.debutSec && milieu(m) < c.finSec);
    const precedent = phrase.at(-1);
    if (retire) {
      if (precedent) break;
      continue;
    }
    if (precedent && m.debutSec - precedent.finSec >= BLANC_DE_PHRASE_SEC) break;
    phrase.push(m);
    if (/[.!?…]["»)]?$/.test(m.mot)) break;
  }
  const dits = coupes.flatMap((m) => tokens(m.mot));
  const repris = redites(dits, phrase.flatMap((m) => tokens(m.mot)));
  if (repris < MOTS_REDITS_MIN || repris < PART_REDITE_MIN * dits.length) return refuser(etat, id, "Je n'ai pas trouvé l'autre prise de cette phrase.");
  if (phrase.length > coupes.length * LONGUEUR_MAX + EPS) return refuser(etat, id, "L'autre prise s'arrête au milieu : je garde celle-ci.");
  // Bornes au milieu des blancs AUTOUR de la phrase : le recalage d'une demande les laisse là, sans rogner un mot.
  const [premier, dernier] = [phrase[0], phrase.at(-1)!];
  const precedent = mots[mots.indexOf(premier) - 1];
  const prochain = mots[mots.indexOf(dernier) + 1];
  const entre = (x: number, y: number) => arrondi(y > x ? (x + y) / 2 : x);
  const demande: Demande = { id: `prise-${id}`, coupeId: id, debutSec: precedent ? entre(precedent.finSec, premier.debutSec) : premier.debutSec, finSec: prochain ? entre(dernier.finSec, prochain.debutSec) : dernier.finSec };
  return finir(etat, remplacer(etat, id, true, demande), []);
}
