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
 *     - retrait réussi : les lignes « manuel » jamais envoyées sont effacées (comme `retirerVisuel`) ; la Publication « zernio »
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
import type { ResultatRetrait } from "@/services/retirer-programmation";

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
  return d.publications.lister((p) =>
    p.via === "zernio" && p.statut !== "publiee" && !p.retireeLe && !p.rapatrieeLe && occupeBuffer(p)
    && ((typeof p.cleEnvoi === "string" && cles.has(p.cleEnvoi)) || (!!c.visuelId && p.visuelId === c.visuelId && p.date === heureDu(c, p.reseau))));
}

/** Les lignes « manuel » du visuel du créneau (jamais confiées à un outil). */
async function lignesManuelles(d: DepsCarteCreneau, c: CreneauPlan): Promise<Publication[]> {
  if (!c.visuelId || c.videoId) return [];
  return d.publications.lister((p) => p.visuelId === c.visuelId && !p.retireeLe && estLigneDeProgrammation(p) && Boolean(heureDu(c, p.reseau)));
}

/** Remise en ordre après coup : une erreur ici ne défait pas ce qui a réussi chez le diffuseur (trace seulement). */
async function rangerSansEchouer(travail: () => Promise<void>): Promise<void> {
  try {
    await travail();
  } catch (e) {
    console.error("[carte-calendrier-creneau] remise en ordre des cartes impossible :", e);
  }
}

/** Déplace le créneau (retrait chez Zernio puis recréation par le tour d'envoi) et fait suivre ses cartes. */
export async function deplacerCarte(
  d: DepsCarteCreneau,
  demande: DemandeDeplacement,
  deplacer: (demande: DemandeDeplacement) => Promise<ResultatDeplacement>,
): Promise<ResultatDeplacement> {
  const avant = await d.creneau(demande.creneauId);
  const vivantes = avant ? await zernioVivantes(d, avant) : [];
  const r = await deplacer(demande);
  if (!r.ok || !avant) return r;
  await rangerSansEchouer(async () => {
    const apres = await d.creneau(avant.id);
    if (!apres) return;
    const le = d.maintenant();
    const enregistrer: LotEcritures["enregistrer"] = [];
    for (const p of await lignesManuelles(d, apres)) {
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
  return r;
}

/** Retire le créneau chez Zernio puis du calendrier, et fait disparaître ses cartes (aucune carte fantôme). */
export async function retirerCarte(
  d: DepsCarteCreneau,
  creneauId: string,
  retirer: (creneauId: string) => Promise<ResultatRetrait>,
): Promise<ResultatRetrait> {
  const avant = await d.creneau(creneauId);
  const vivantes = avant ? await zernioVivantes(d, avant) : [];
  const manuelles = avant ? await lignesManuelles(d, avant) : [];
  const r = await retirer(creneauId);
  if (!r.ok || !avant) return r;
  await rangerSansEchouer(async () => {
    const le = d.maintenant();
    const enregistrer: LotEcritures["enregistrer"] = [];
    for (const v of vivantes) {
      const maintenantLa = await d.publications.obtenir(v.id);
      if (maintenantLa && !maintenantLa.retireeLe && maintenantLa.statut !== "publiee") {
        const entite: Publication = { ...maintenantLa, etatEnvoi: "absent", retireeLe: le, modifieLe: le };
        enregistrer.push({ collection: "publications", entite });
      }
    }
    const supprimer = manuelles.map((p) => ({ collection: "publications" as const, id: p.id }));
    if (enregistrer.length > 0 || supprimer.length > 0) await d.appliquer({ supprimer, enregistrer });
  });
  return r;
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

export const deplacerCarteServeur = async (demande: DemandeDeplacement): Promise<ResultatDeplacement> => {
  const { deplacerProgrammationServeur } = await import("@/services/deplacer-programmation");
  return deplacerCarte(await depsCarteCreneauServeur(), demande, deplacerProgrammationServeur);
};

export const retirerCarteServeur = async (creneauId: string): Promise<ResultatRetrait> => {
  const { retirerProgrammationServeur } = await import("@/services/retirer-programmation");
  return retirerCarte(await depsCarteCreneauServeur(), creneauId, retirerProgrammationServeur);
};
