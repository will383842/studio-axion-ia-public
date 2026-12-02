/**
 * Une carte du calendrier suit son créneau jusque chez Zernio.
 *
 * Une épingle ou un carrousel programmé paraît au calendrier comme une Publication : la ligne « manuel » `pub_<clé>` née de
 * `programmerVisuel`, puis la Publication « zernio » créée par le tour d'envoi. Le déplacement et le retrait chez le diffuseur
 * (CAL-22, CAL-23) travaillent sur le CRÉNEAU. Ce module :
 *  1. relie une carte « publication » à son créneau (même visuel, même réseau, heure du réseau égale à la date de la carte) ;
 *  2. enveloppe le déplacement et le retrait du créneau pour que les cartes suivent, sans carte fantôme :
 *     - déplacement réussi : la ligne « manuel » prend la nouvelle heure du réseau ; la Publication « zernio » libérée par le
 *       retrait (état d'envoi « absent ») reçoit `retireeLe` et sort du calendrier (le tour d'envoi la recrée au nouveau jour) ;
 *     - retrait réussi : les lignes « manuel » du créneau sont rangées (`retireeLe`, jamais effacées : le retrait reste annulable) ; la Publication « zernio »
 *       retirée chez le diffuseur passe « absent » avec `retireeLe` (gardée, jamais effacée).
 * Aucun appel réseau ici : le retrait chez Zernio reste celui des services existants, passés en paramètre.
 */
import { occupeBuffer } from "@/domaine/buffer";
import type { Depot, LotEcritures } from "@/domaine/depots";
import { estLigneDeProgrammation } from "@/domaine/doublon-envoi";
import type { EnvoiPlanifie } from "@/domaine/envoi-planifie";
import type { Publication } from "@/domaine/types";
import type { CreneauPlan } from "@/services/plan-editorial";
import type { DemandeDeplacement, ResultatDeplacement } from "@/services/deplacer-programmation";
import type { ResultatAnnulation, ResultatRetrait } from "@/services/retirer-programmation";

/** Avertissement affichable : le diffuseur a bien répondu, mais la remise en ordre des cartes du calendrier a échoué. */
export type AvecAvertissement<T> = T & { avertissement?: string };

/** La phrase montrée à l'écran : le message du service, suivi de l'avertissement éventuel (visible, non bloquant). */
export const messageAvecAvertissement = (r: { message: string; avertissement?: string }): string => (r.avertissement ? `${r.message} ${r.avertissement}` : r.message);
const AVERTISSEMENT_RANGEMENT = "Fait chez le diffuseur, mais le calendrier n'a pas pu être remis en ordre : actualisez la page ou vérifiez la carte.";

export interface DepsCarteCreneau {
  publications: Pick<Depot<Publication>, "obtenir" | "lister">;
  creneau(id: string): Promise<CreneauPlan | null>;
  creneaux(filtre: (c: CreneauPlan) => boolean): Promise<CreneauPlan[]>;
  envois(creneauId: string): Promise<EnvoiPlanifie[]>;
  appliquer(lot: LotEcritures): Promise<void>;
  maintenant(): string;
}

const heureDu = (c: CreneauPlan, reseau: string): string | undefined => (c.heuresParReseau as Record<string, string | undefined>)[reseau];

/**
 * Le créneau d'une carte « publication » : visuel unique (jamais une vidéo), programmée, ni publiée ni reprise du diffuseur.
 * Créneau candidat : même visuel, « programme » ou « valide », non retiré, avec une heure pour ce réseau. On préfère celui dont
 * l'heure est la date de la carte ; sinon le seul candidat. Plusieurs candidats sans date commune : null (rien n'est deviné).
 */
export async function creneauDeLaCarte(d: Pick<DepsCarteCreneau, "publications" | "creneaux">, publicationId: string, reseau: string): Promise<string | null> {
  if (typeof publicationId !== "string" || !publicationId) return null;
  const p = await d.publications.obtenir(publicationId);
  if (!p || p.reseau !== reseau || !p.visuelId || p.videoId || p.rapatrieeLe || p.retireeLe || p.statut !== "programmee") return null;
  const candidats = await d.creneaux((c) => c.visuelId === p.visuelId && !c.videoId && (c.statut === "programme" || c.statut === "valide") && !c.retireLe && Boolean(heureDu(c, reseau)));
  const memeDate = candidats.filter((c) => heureDu(c, reseau) === p.date);
  if (memeDate.length === 1) return memeDate[0].id;
  if (memeDate.length === 0 && candidats.length === 1) return candidats[0].id;
  return null;
}

/** Les Publications « zernio » encore vivantes du créneau : par clé envoyée au diffuseur, ou même visuel, même réseau, même heure. */
async function zernioVivantes(d: DepsCarteCreneau, c: CreneauPlan): Promise<Publication[]> {
  const cles = new Set((await d.envois(c.id)).map((e) => e.cleDiffuseur).filter((k): k is string => typeof k === "string"));
  // Recherche de secours (même visuel, même heure) seulement si ce créneau est le SEUL à porter ce visuel à cette heure.
  const homonymes = c.visuelId ? await d.creneaux((o) => o.id !== c.id && o.visuelId === c.visuelId && !o.retireLe && o.statut !== "archive") : [];
  const secoursPermis = (p: Publication): boolean => !!c.visuelId && p.visuelId === c.visuelId && p.date === heureDu(c, p.reseau)
    && !homonymes.some((o) => heureDu(o, p.reseau) === p.date);
  return d.publications.lister((p) =>
    p.via === "zernio" && p.statut !== "publiee" && !p.retireeLe && !p.rapatrieeLe && occupeBuffer(p)
    && ((typeof p.cleEnvoi === "string" && cles.has(p.cleEnvoi)) || secoursPermis(p)));
}

/** Les lignes « manuel » du créneau : même visuel ET id finissant par `:<idCréneau>` (un même visuel dans deux créneaux reste séparé). */
async function lignesManuelles(d: DepsCarteCreneau, c: CreneauPlan, retireesLe?: string): Promise<Publication[]> {
  if (!c.visuelId || c.videoId) return [];
  return d.publications.lister((p) => p.visuelId === c.visuelId && (retireesLe ? p.retireeLe === retireesLe : !p.retireeLe)
    && estLigneDeProgrammation(p) && p.id.endsWith(`:${c.id}`) && Boolean(heureDu(c, p.reseau)));
}

/**
 * Les lignes « manuel » à l'ANCIEN format EXACT `pub_envoi:<visuel>:<réseau>:v<n>` (sans l'id du créneau, encore « programmee » et non rangées) :
 * `lignesManuelles` ne les voit jamais, donc elles gardaient l'ancienne date après un déplacement du créneau. Une ligne est rattachée si sa
 * date est l'heure d'AVANT du créneau pour ce réseau (même règle que `creneauDeLaCarte`) et qu'aucun autre créneau vivant n'a cette heure :
 * rien n'est deviné. Une ligne publiée, rangée, ou suffixée d'un autre créneau (`…:v0:cre_X`) ne bouge jamais.
 */
async function lignesManuellesAnciennes(d: DepsCarteCreneau, avant: CreneauPlan): Promise<Publication[]> {
  if (!avant.visuelId || avant.videoId) return [];
  const autres = await d.creneaux((o) => o.id !== avant.id && o.visuelId === avant.visuelId && !o.videoId && (o.statut === "programme" || o.statut === "valide") && !o.retireLe);
  const prefixe = `pub_envoi:${avant.visuelId}:`;
  const exact = (p: Publication): boolean => p.id.startsWith(prefixe) && new RegExp(`^${p.reseau}:v\\d+$`).test(p.id.slice(prefixe.length));
  return d.publications.lister((p) => p.visuelId === avant.visuelId && p.statut === "programmee" && !p.retireeLe && estLigneDeProgrammation(p) && exact(p)
    && Boolean(heureDu(avant, p.reseau)) && p.date === heureDu(avant, p.reseau) && !autres.some((o) => heureDu(o, p.reseau) === p.date));
}

/** Remise en ordre après coup : une erreur ici ne défait pas ce qui a réussi chez le diffuseur (trace seulement). */
async function rangerSansEchouer(travail: () => Promise<void>): Promise<string | undefined> {
  try {
    await travail();
    return undefined;
  } catch (e) {
    console.error("[carte-calendrier-creneau] remise en ordre des cartes impossible :", e);
    return AVERTISSEMENT_RANGEMENT;
  }
}

/** Déplace le créneau (retrait chez Zernio puis recréation par le tour d'envoi) et fait suivre ses cartes. */
export async function deplacerCarte(
  d: DepsCarteCreneau,
  demande: DemandeDeplacement,
  deplacer: (demande: DemandeDeplacement) => Promise<ResultatDeplacement>,
): Promise<AvecAvertissement<ResultatDeplacement>> {
  const avant = await d.creneau(demande.creneauId);
  const vivantes = avant ? await zernioVivantes(d, avant) : [];
  const r = await deplacer(demande);
  if (!r.ok || !avant) return r;
  const avertissement = await rangerSansEchouer(async () => {
    const apres = await d.creneau(avant.id);
    if (!apres) return;
    const le = d.maintenant();
    const enregistrer: LotEcritures["enregistrer"] = [];
    const manuelles = new Map<string, Publication>();
    for (const p of [...(await lignesManuelles(d, apres)), ...(await lignesManuellesAnciennes(d, avant))]) manuelles.set(p.id, p);
    for (const p of manuelles.values()) {
      const h = heureDu(apres, p.reseau);
      if (h && h !== p.date) { const entite: Publication = { ...p, date: h, modifieLe: le }; enregistrer.push({ collection: "publications", entite }); }
    }
    for (const v of vivantes) {
      const maintenantLa = await d.publications.obtenir(v.id);
      if (maintenantLa && !maintenantLa.retireeLe && maintenantLa.statut !== "publiee" && !occupeBuffer(maintenantLa)) {
        const entite: Publication = { ...maintenantLa, retireeLe: le, modifieLe: le };
        enregistrer.push({ collection: "publications", entite });
      }
    }
    if (enregistrer.length > 0) await d.appliquer({ supprimer: [], enregistrer });
  });
  return avertissement ? { ...r, avertissement } : r;
}

/**
 * Retire le créneau chez Zernio puis du calendrier, et fait disparaître ses cartes (aucune carte fantôme).
 * Cohérence avec « rien n'est supprimé / annulable » : les lignes « manuel » sont RANGÉES (`retireeLe`), jamais effacées ;
 * `annulerCarte` leur rend la vie si le retrait est annulé. Retrait partiel (`!ok` avec `ecritures`) : on range seulement les
 * Publications Zernio dont l'envoi est déjà « annule » (retrait confirmé chez le diffuseur) ; les lignes « manuel » restent.
 */
export async function retirerCarte(
  d: DepsCarteCreneau,
  creneauId: string,
  retirer: (creneauId: string) => Promise<ResultatRetrait>,
): Promise<AvecAvertissement<ResultatRetrait>> {
  const avant = await d.creneau(creneauId);
  const vivantes = avant ? await zernioVivantes(d, avant) : [];
  const manuelles = avant ? await lignesManuelles(d, avant) : [];
  const r = await retirer(creneauId);
  const partiel = !r.ok && r.ecritures === true;
  if ((!r.ok && !partiel) || !avant) return r;
  const avertissement = await rangerSansEchouer(async () => {
    const le = d.maintenant();
    const enregistrer: LotEcritures["enregistrer"] = [];
    const annulees = partiel
      ? new Set((await d.envois(avant.id)).filter((e) => e.statut === "annule").map((e) => e.cleDiffuseur).filter((k): k is string => typeof k === "string"))
      : null;
    for (const v of vivantes) {
      if (annulees && !(typeof v.cleEnvoi === "string" && annulees.has(v.cleEnvoi))) continue;
      const maintenantLa = await d.publications.obtenir(v.id);
      if (maintenantLa && !maintenantLa.retireeLe && maintenantLa.statut !== "publiee") {
        const entite: Publication = { ...maintenantLa, etatEnvoi: "absent", retireeLe: le, modifieLe: le };
        enregistrer.push({ collection: "publications", entite });
      }
    }
    // Les lignes rangées portent le `retireLe` DU CRÉNEAU (relu après le retrait : retirerProgrammation a sa propre horloge), pour que
    // `annulerCarte` les retrouve par égalité.
    const marque = (await d.creneau(avant.id))?.retireLe ?? le;
    if (!partiel) for (const p of manuelles) { const entite: Publication = { ...p, retireeLe: marque, modifieLe: le }; enregistrer.push({ collection: "publications", entite }); }
    if (enregistrer.length > 0) await d.appliquer({ supprimer: [], enregistrer });
  });
  return avertissement ? { ...r, avertissement } : r;
}

/** Annulation du retrait : les lignes « manuel » rangées au retrait (même `retireeLe` que le créneau) reviennent au calendrier. */
export async function annulerCarte(
  d: DepsCarteCreneau,
  creneauId: string,
  annuler: (creneauId: string) => Promise<ResultatAnnulation>,
): Promise<AvecAvertissement<ResultatAnnulation>> {
  const avant = await d.creneau(creneauId);
  const r = await annuler(creneauId);
  if (!r.ok || !avant?.retireLe) return r;
  const avertissement = await rangerSansEchouer(async () => {
    const le = d.maintenant();
    const enregistrer: LotEcritures["enregistrer"] = [];
    // La reprise a un NOUVEL id (`<id>-reprise`) : la ligne restaurée prend le suffixe du nouvel id pour suivre son créneau
    // (l'ancienne ligne, rangée, est effacée). Une ligne déjà née pour la reprise n'est pas doublonnée.
    const nouvelId = r.creneauId;
    const supprimer: LotEcritures["supprimer"] = [];
    for (const p of await lignesManuelles(d, avant, avant.retireLe)) {
      if (nouvelId === avant.id) {
        const { retireeLe: _r, ...reste } = p;
        enregistrer.push({ collection: "publications", entite: { ...reste, modifieLe: le } as Publication });
        continue;
      }
      const idReprise = p.id.slice(0, p.id.length - avant.id.length) + nouvelId;
      supprimer.push({ collection: "publications", id: p.id });
      if (!(await d.publications.obtenir(idReprise))) {
        const { retireeLe: _r, ...reste } = p;
        enregistrer.push({ collection: "publications", entite: { ...reste, id: idReprise, modifieLe: le } as Publication });
      }
    }
    if (enregistrer.length > 0 || supprimer.length > 0) await d.appliquer({ supprimer, enregistrer });
  });
  return avertissement ? { ...r, avertissement } : r;
}

/* --- Câblage serveur ------------------------------------------------------------------------------------------------------------------ */

export async function depsCarteCreneauServeur(): Promise<DepsCarteCreneau> {
  const { depots, maintenant } = await import("@/services/_commun");
  const { appliquerLot } = await import("@/donnees/memoire");
  const d = depots();
  return {
    publications: d.publications,
    creneau: async (id) => ((await d.creneauxEditoriaux.obtenir(id)) as CreneauPlan | null) ?? null,
    creneaux: async (filtre) => (await d.creneauxEditoriaux.lister((c) => filtre(c as CreneauPlan))) as CreneauPlan[],
    envois: (creneauId) => d.envoisPlanifies.lister((e) => e.creneauId === creneauId),
    appliquer: appliquerLot,
    maintenant: () => maintenant(),
  };
}

export const creneauDeLaCarteServeur = async (publicationId: string, reseau: string): Promise<string | null> =>
  creneauDeLaCarte(await depsCarteCreneauServeur(), publicationId, reseau);

export const deplacerCarteServeur = async (demande: DemandeDeplacement): Promise<AvecAvertissement<ResultatDeplacement>> => {
  const { deplacerProgrammationServeur } = await import("@/services/deplacer-programmation");
  return deplacerCarte(await depsCarteCreneauServeur(), demande, deplacerProgrammationServeur);
};

export const annulerCarteServeur = async (creneauId: string): Promise<AvecAvertissement<ResultatAnnulation>> => {
  const { annulerRetraitServeur } = await import("@/services/retirer-programmation");
  return annulerCarte(await depsCarteCreneauServeur(), creneauId, annulerRetraitServeur);
};

export const retirerCarteServeur = async (creneauId: string): Promise<AvecAvertissement<ResultatRetrait>> => {
  const { retirerProgrammationServeur } = await import("@/services/retirer-programmation");
  return retirerCarte(await depsCarteCreneauServeur(), creneauId, retirerProgrammationServeur);
};
