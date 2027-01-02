/**
 * D-24b : COUPES ET PLANS DITS AU CHAT. PUR : aucun appel, aucun dépôt. Les coupes passent par B-11b
 * (`choix-passages.ts`), les plans par C-12 (`plans-imposes.ts`) et le visage par C-11 (`serrePossible`).
 * Aucun appelant tant que la chaîne et le chat ne sont pas branchés.
 */
import type { PlanCamera } from "@/briques/realisation";
import { serrePossible } from "@/briques/realisation/choix-taille";
import { echantillonsEntre, type PisteVisage } from "@/briques/realisation/piste";
import { imposerPlan, rejouerChoixPlans, retirerChangement, type ChoixPlan } from "@/briques/realisation/plans-imposes";
import type { MotHorodate } from "@/domaine/types";
import type { EtatMonteur } from "./appliquer";
import { choisirPrise, decalerCoupe as decalerLaCoupe, remettreRespiration, type ResultatChoix } from "./choix-passages";
import type { OperationMontage } from "./operations";
import { coupesActives, priseVersMontee, type CoupeDemandee, type MotMonteur } from "./temps";

type Demande = CoupeDemandee & { coupeId?: string; exacte?: true };

const PROCHE_SEC = 2;
export const PLANS_INCONNUS = "Je ne connais pas les plans de cette version.";
export const VISAGE_COUPE = "Le visage serait coupé : je garde le plan large.";

const plansChoisis = (etat: EtatMonteur): ChoixPlan[] => etat.reglages.plansChoisis ?? [];
const coupesDuStudio = (etat: EtatMonteur) => [...etat.facecam.coupes.auto, ...(etat.facecam.coupes.doutes ?? [])];
const demandeDe = (etat: EtatMonteur, id: string) => (etat.reglages.coupesDemandees as Demande[]).find((d) => d.coupeId === id);

/** Les bornes réellement retirées pour ce passage ; `undefined` : il n'est pas coupé. */
function retrait(etat: EtatMonteur, id: string): { debutSec: number; finSec: number } | undefined {
  const demande = demandeDe(etat, id);
  if (demande) return demande;
  if (etat.facecam.coupes.retablies.includes(id)) return undefined;
  return etat.facecam.coupes.auto.find((c) => c.id === id);
}

/** La coupe la plus proche de l'instant (temps de la vidéo montée), à 2 s près. */
export function coupeDuMoment(etat: EtatMonteur, x: { instantSec?: number; mots: readonly MotMonteur[] }): string | null {
  const t = x.instantSec;
  if (t === undefined) return null;
  const actives = coupesActives(etat.facecam, etat.reglages.coupesDemandees);
  let meilleur: string | null = null;
  let ecart = PROCHE_SEC;
  for (const { id } of coupesDuStudio(etat)) {
    const c = retrait(etat, id);
    if (!c) continue;
    const d = Math.max(0, priseVersMontee(c.debutSec, actives) - t, t - priseVersMontee(c.finSec, actives));
    if (d <= ecart) [meilleur, ecart] = [id, d];
  }
  return meilleur;
}

const seconde = (s: number) => `${String(Math.abs(s)).replace(".", ",")} s`;

function appliquerCoupe(
  etat: EtatMonteur,
  op: Extract<OperationMontage, { coupeId: string }>,
  x: { motsPrise: readonly MotHorodate[]; dureePriseSec: number },
): { etat: EtatMonteur; fait?: string; refus?: string } {
  const rendre = (r: ResultatChoix, fait: string, sinon: string) =>
    r.refus.length ? { etat, refus: r.refus[0].message } : r.change ? { etat: r.etat, fait } : { etat, refus: sinon };
  if (op.type === "autrePrise") return rendre(choisirPrise(etat, op.coupeId, x.motsPrise), "Je prends l'autre prise.", "Cette prise est déjà choisie.");
  if (op.type === "laisserRespirer") return rendre(remettreRespiration(etat, op.coupeId), "J'ai remis une respiration.", "Cette coupe ne bouge pas.");

  const connue = coupesDuStudio(etat).some((c) => c.id === op.coupeId);
  const actuelles = retrait(etat, op.coupeId);
  if (connue && !actuelles) return { etat, refus: "Ce passage n'est pas coupé." };
  const demande = demandeDe(etat, op.coupeId);
  // Une autre prise choisie : la décaler repartirait de la coupe d'origine et déferait ce choix.
  if (demande && !demande.exacte) return { etat, refus: "Vous avez pris l'autre prise ici : je ne décale pas cette coupe." };
  const borne = op.bord === "debut" ? "debutSec" : "finSec";
  const bornes = actuelles ? { [borne]: actuelles[borne] + op.secondes } : {};
  const fait = `Coupe décalée de ${seconde(op.secondes)} plus ${op.secondes > 0 ? "tard" : "tôt"}.`;
  return rendre(decalerLaCoupe(etat, op.coupeId, bornes, x.motsPrise, x.dureePriseSec), fait, "Cette coupe ne bouge pas.");
}

const commun = (a: ChoixPlan, b: ChoixPlan) => Math.min(a.priseFinSec, b.priseFinSec) - Math.max(a.priseDebutSec, b.priseDebutSec);
const memePassage = (a: ChoixPlan, b: ChoixPlan) => commun(a, b) >= Math.min(a.priseFinSec - a.priseDebutSec, b.priseFinSec - b.priseDebutSec) / 2;

const memeImage = (a: PlanCamera, b: PlanCamera) =>
  a.taille === b.taille && (["x", "y", "largeur", "hauteur"] as const).every((k) => a.cadre[k] === b.cadre[k]);

/** Le plan que `rejouerChoixPlans` donne à ce choix : au moins la moitié du passage, le plus grand recouvrement. */
function planVise(plans: readonly PlanCamera[], c: ChoixPlan): number {
  let meilleur = -1;
  let part = (c.priseFinSec - c.priseDebutSec) / 2 - 1e-6;
  plans.forEach((p, i) => {
    const partage = commun(c, { ...p, plan: c.plan });
    if (partage > 0 && partage >= part) [meilleur, part] = [i, partage];
  });
  return meilleur;
}

function appliquerPlan(
  etat: EtatMonteur,
  op: Extract<OperationMontage, { debutMot: number }>,
  x: { motsPrise: readonly MotHorodate[]; plans: readonly PlanCamera[] | null; visage?: OptionsPlans },
): { etat: EtatMonteur; fait?: string; refus?: string } {
  if (!x.plans) return { etat, refus: PLANS_INCONNUS };
  const mot = x.motsPrise[op.debutMot];
  const milieu = mot ? (mot.debutSec + mot.finSec) / 2 : -1;
  const index = x.plans.findIndex((p) => milieu >= p.priseDebutSec && milieu < p.priseFinSec);
  if (index < 0) return { etat, refus: "Ce moment n'est plus dans la vidéo." };

  let choix: ChoixPlan | null;
  let fait: string;
  if (op.type === "imposerPlan") {
    choix = imposerPlan(x.plans, index, op.plan);
    fait = op.plan === "large" ? "Plan large à cet endroit." : "Plan serré à cet endroit.";
  } else {
    choix = retirerChangement(x.plans, index);
    // Même taille et même cadre que le plan d'avant, sans choix en cours sur l'un des deux : rien ne bougerait.
    if (choix && memeImage(x.plans[index - 1], x.plans[index]) && !plansChoisis(etat).some((c) => [index - 1, index].includes(planVise(x.plans!, c)))) choix = null;
    fait = "J'ai retiré ce changement de plan.";
    if (!choix) return { etat, refus: x.plans[index].ouverture === "coupe" && index > 0 ? "Ce changement de plan cache une coupe : je le garde." : "Il n'y a pas de changement de plan à cet endroit." };
  }
  const garde = choix!;
  const liste = [...plansChoisis(etat).filter((c) => !memePassage(c, garde)), garde];
  const suivant = { ...etat, reglages: { ...etat.reglages, plansChoisis: liste } };
  // Le visage est vérifié AVANT de dire « fait » : un choix refusé n'est pas rangé.
  if (x.visage && choixSerreRefuses(x.plans, suivant, x.visage).some((c) => memePassage(c, garde))) return { etat, refus: VISAGE_COUPE };
  return { etat: suivant, fait };
}

/** Dans l'ordre dit ; un refus n'arrête pas les suivantes. Rien de fait : l'état rendu est celui reçu. */
export function appliquerMontage(
  etat: EtatMonteur,
  ops: readonly OperationMontage[],
  /** `visage` : sans lui, l'appelant doit lire `choixSerreRefuses` avant de dire « fait ». */
  x: { motsPrise: readonly MotHorodate[]; dureePriseSec: number; plans: readonly PlanCamera[] | null; visage?: OptionsPlans },
): { etat: EtatMonteur; faits: string[]; refus: string[] } {
  const faits: string[] = [];
  const refus: string[] = [];
  let suivant = etat;
  for (const op of ops) {
    const r = "coupeId" in op ? appliquerCoupe(suivant, op, x) : appliquerPlan(suivant, op, x);
    suivant = r.etat;
    if (r.fait) faits.push(r.fait);
    if (r.refus) refus.push(r.refus);
  }
  return { etat: suivant, faits, refus };
}

type OptionsPlans = { source: { largeur: number; hauteur: number }; piste?: PisteVisage | null; tailleMaxPct: 100 | 115 | 130 };

/** Rejoue les choix ; un cadre serré, demandé ou repris du plan d'avant, doit garder le visage (et la main levée). */
function resoudreChoix(plans: readonly PlanCamera[], choix: readonly ChoixPlan[], x: OptionsPlans): { plans: PlanCamera[]; refuses: ChoixPlan[] } {
  const voulus = [...choix];
  const refuses: ChoixPlan[] = [];
  for (;;) {
    const sortie = rejouerChoixPlans(plans, voulus, { source: x.source, tailleSerree: x.tailleMaxPct });
    const i = sortie.findIndex((p, k) => {
      if (p.taille === 100 || memeImage(p, plans[k])) return false;
      const visage = x.piste ? echantillonsEntre(x.piste, p.priseDebutSec, p.priseFinSec) : [];
      const mains = x.piste?.mains?.filter((m) => m.t >= p.priseDebutSec && m.t <= p.priseFinSec);
      return !serrePossible({ cadre: p.cadre, source: x.source, visage, mains });
    });
    // Le dernier choix posé sur ce plan est celui qui s'applique.
    const j = i < 0 ? -1 : voulus.map((c) => (c.plan === "large" ? -1 : planVise(plans, c))).lastIndexOf(i);
    if (j < 0) return { plans: sortie, refuses };
    const c = voulus[j];
    refuses.push(choix.find((o) => memePassage(o, c)) ?? c);
    // Plan serré refusé : large. Cadre repris refusé : le plan reste comme il est.
    if (c.plan === "serre") voulus[j] = { ...c, plan: "large" };
    else voulus.splice(j, 1);
  }
}

/** Les choix refusés (ils couperaient le visage ou la main levée) : à dire avec `VISAGE_COUPE`. */
export function choixSerreRefuses(plans: readonly PlanCamera[], etat: EtatMonteur, x: OptionsPlans): ChoixPlan[] {
  return resoudreChoix(plans, plansChoisis(etat), x).refuses;
}

/** Les plans de la version, choix rejoués. Aucun choix : le MÊME tableau. Un passage disparu est ignoré, et gardé. */
export function plansAvecChoix(plans: readonly PlanCamera[], etat: EtatMonteur, x: OptionsPlans): PlanCamera[] {
  const choix = plansChoisis(etat);
  if (!choix.length) return plans as PlanCamera[];
  return resoudreChoix(plans, choix, x).plans;
}
