/**
 * RECALCUL DES COUPES D'UNE VIDÉO DÉJÀ MONTÉE (A-11c) — règles et accroche. PUR, hors les dépendances injectées.
 * Une retouche qui change le rythme garde les anciennes coupes jusqu'au résultat (repli gratuit), puis rejoue les choix
 * déjà faits sur les coupes neuves : passages rétablis (jamais par identifiant, qui contient le début de la coupe) ; les
 * passages coupés à la demande sont en secondes de la prise, la chaîne les rejoue déjà. Réglage `facecam.recalculCoupes`,
 * ÉTEINT par défaut.
 */
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { lireEntreesFacecam, type CoupeFacecam, type EntreesFacecam } from "@/domaine/facecam";
import type { MotHorodate } from "@/domaine/types";
import type { Accroche } from "./accroches";
import type { EtatChaine, SuiviTravail } from "./chaine";
import { lireReglagesMonteur, recalerPassages, type PassageMonteur } from "./monteur/appliquer";
import { cartesDesPassages } from "./raccords";
import { effetsDesEntrees, signatureMontage, type SignatureMontage } from "./retouche";

export const RECOUVREMENT_MIN = 0.5;
/** Tours d'attente (au plus) quand les mots ne se lisent pas, avant d'abandonner (même idée que la piste du visage). */
const ATTENTE_MOTS_TOURS = 6;
/** En dessous, deux coupes se frôlent seulement. */
const CONTACT_MIN_SEC = 0.01;

export interface Recalcul {
  statut: "a-faire" | "pret" | "fait" | "abandonne";
  /** Empreinte des coupes de la version d'avant : reposée si le recalcul n'aboutit pas. */
  empreinteAvant?: string;
  /** La mise en texte a été relancée une fois ; `transcrireAvant` = l'ancien travail, repris en cas de panne. */
  relance?: true;
  transcrireAvant?: SuiviTravail;
  attentes?: number;
}

type Bornes = { debutSec: number; finSec: number };
const commun = (a: Bornes, b: Bornes) => Math.max(0, Math.min(a.finSec, b.finSec) - Math.max(a.debutSec, b.debutSec));
const longueur = (a: Bornes) => a.finSec - a.debutSec;

/**
 * Passages rétablis rejoués sur les coupes neuves : une coupe neuve du même type qui recouvre au moins la moitié de la
 * plus courte des deux, et plus de passage rétabli que de passage non rétabli, est rétablie. `nonRepris` : anciens
 * passages rétablis qu'une coupe neuve recoupe sans répondre à la règle.
 */
export function rejouerChoix(anciennes: CoupeFacecam[], retablies: string[], nouvelles: CoupeFacecam[]): { retablies: string[]; nonRepris: CoupeFacecam[] } {
  const choix = new Set(retablies);
  const gardees = anciennes.filter((c) => choix.has(c.id));
  const retirees = anciennes.filter((c) => !choix.has(c.id));
  const total = (n: CoupeFacecam, liste: CoupeFacecam[]) => liste.reduce((t, a) => t + commun(n, a), 0);
  const reprises = nouvelles.filter(
    (n) => gardees.some((a) => a.type === n.type && commun(n, a) >= RECOUVREMENT_MIN * Math.min(longueur(n), longueur(a)) - 1e-6) && total(n, gardees) > total(n, retirees),
  );
  const ids = new Set(reprises.map((c) => c.id));
  return { retablies: [...ids], nonRepris: gardees.filter((a) => nouvelles.some((n) => !ids.has(n.id) && commun(n, a) > CONTACT_MIN_SEC)) };
}

/**
 * `facecam` (ENTIER : les entrées effectives fusionnent au premier niveau) et `facecamMonteur` avec les coupes neuves,
 * les passages rétablis rejoués et les passages recalés : leurs temps montés changent avec les coupes.
 */
export function entreesRejouees(entrees: Record<string, unknown>, nouvelles: CoupeFacecam[], retablies: string[]): Record<string, unknown> {
  const lues = lireEntreesFacecam(entrees);
  // X-33b : la phrase passée au début reste ; `ouvertureGardee` dit si elle existe encore.
  const coupes = { auto: nouvelles, retablies, ...(lues.coupes.ouverture ? { ouverture: lues.coupes.ouverture } : {}) };
  const recales = recalerPassages({ facecam: { ...lues, coupes }, reglages: lireReglagesMonteur(entrees) });
  const brut = (entrees.facecam ?? {}) as Record<string, unknown>;
  return {
    facecam: { ...brut, coupes, ...(Array.isArray(brut.passages) ? { passages: recales.facecam.passages } : {}) },
    ...(entrees.facecamMonteur ? { facecamMonteur: entrees.facecamMonteur } : {}),
  };
}

export const OUVERTURE_PARTIE = { brique: "Votre début", message: "La phrase choisie pour commencer a été coupée : la vidéo reprend l'ordre de votre prise." };

/**
 * X-33b : la phrase passée au début, si les coupes lui laissent quelque chose ; sinon elle part, et le compte rendu le
 * dit (une seule fois).
 */
export function ouvertureGardee(etat: EtatChaine, entrees: EntreesFacecam, auto: CoupeFacecam[], retablies: Set<string>, demandees: readonly Bornes[]): Bornes | undefined {
  const o = entrees.coupes.ouverture;
  if (!o) return undefined;
  const coupees = [...auto.filter((c) => !retablies.has(c.id)), ...demandees].sort((a, b) => a.debutSec - b.debutSec);
  let t = o.debutSec;
  for (const c of coupees) if (c.debutSec <= t + CONTACT_MIN_SEC) t = Math.max(t, c.finSec);
  if (t < o.finSec - CONTACT_MIN_SEC) return o;
  if (!etat.sauts.some((s) => s.brique === OUVERTURE_PARTIE.brique)) etat.sauts.push({ ...OUVERTURE_PARTIE });
  return undefined;
}

/**
 * Les coupes neuves viennent d'être calculées : choix rejoués, entrées, cartes et effets refaits, recalcul fait. À
 * appeler par la chaîne (statut `pret`) avant de calculer les passages gardés ; `etat.coupes` est encore l'ancien.
 */
export function appliquerRecalcul(etat: EtatChaine, entrees: Record<string, unknown>, nouvelles: CoupeFacecam[]): void {
  const { retablies, nonRepris } = rejouerChoix(etat.coupes?.liste ?? [], lireEntreesFacecam(entrees).coupes.retablies, nouvelles);
  const rejouees = entreesRejouees(entrees, nouvelles, retablies);
  etat.monteur = { statut: "fait", cartes: cartesDesPassages(lireEntreesFacecam(rejouees).passages as PassageMonteur[]), entrees: { ...etat.monteur?.entrees, ...rejouees }, ...effetsDesEntrees(rejouees) };
  const n = nonRepris.length;
  if (n) etat.sauts.push({ brique: "Vos choix de coupes", message: `${n} ${n > 1 ? "passages que vous aviez remis n'ont pas pu être retrouvés" : "passage que vous aviez remis n'a pas pu être retrouvé"} : vérifiez la vidéo.` });
  etat.recalcul = { ...etat.recalcul, statut: "fait" };
}

/**
 * La signature d'une version faite avant le style verrouillé est complétée par celle du style neutre (le comportement
 * d'aujourd'hui) : sans cela, « partie absente = changée » referait aussi son image et son son.
 */
export function signatureComparable(avant: SignatureMontage, apres: SignatureMontage): SignatureMontage {
  return avant.style || !apres.style ? avant : { ...avant, style: signatureMontage(undefined, STYLE_NEUTRE).style };
}

/** Avant les coupes : les mots doivent être lisibles ; avec la coupe au creux, la mesure du son aussi. */
export const preparerRecalcul: Accroche = async ({ etat, commande, deps }) => {
  const recalcul = etat.recalcul;
  if (recalcul?.statut !== "a-faire") return "continuer";
  const abandonner = (): "continuer" => {
    if (recalcul.transcrireAvant) etat.travaux.transcrire = recalcul.transcrireAvant;
    etat.recalcul = { statut: "abandonne", ...(recalcul.empreinteAvant ? { empreinteAvant: recalcul.empreinteAvant } : {}) };
    etat.sauts.push({ brique: "Les coupes", message: "Vos coupes n'ont pas pu être recalculées : elles sont restées comme avant." });
    return "continuer";
  };

  const travail = etat.travaux.transcrire;
  if (travail?.statut !== "termine") return abandonner();
  const resultat = (travail.resultat ?? {}) as { mots?: MotHorodate[]; transcriptionCle?: string };
  const fichier = resultat.transcriptionCle && deps.lireJsonGz ? ((await deps.lireJsonGz(resultat.transcriptionCle).catch(() => null)) as { mots?: MotHorodate[]; mesureSon?: unknown } | null) : null;
  const mots = Array.isArray(resultat.mots) ? resultat.mots : fichier?.mots;
  // Une liste vide ne va JAMAIS aux coupes : la vidéo sortirait sans aucune coupe.
  if (!Array.isArray(mots) || !mots.length) {
    const attentes = (recalcul.attentes ?? 0) + 1;
    if (attentes > ATTENTE_MOTS_TOURS) return abandonner();
    etat.recalcul = { ...recalcul, attentes };
    return "attendre";
  }
  if (commande.styles?.styleVerrouille?.coupes.coupeAuCreux && !fichier?.mesureSon && !recalcul.relance) {
    etat.recalcul = { ...recalcul, relance: true, transcrireAvant: travail };
    delete etat.travaux.transcrire;
    return "attendre";
  }
  // Les mots lus ici suivent la chaîne : une seconde lecture en panne ne peut plus lui donner une liste vide.
  travail.resultat = { ...resultat, mots };
  etat.recalcul = { statut: "pret", ...(recalcul.empreinteAvant ? { empreinteAvant: recalcul.empreinteAvant } : {}) };
  return "continuer";
};
