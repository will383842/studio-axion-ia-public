/**
 * RETRAIT À LA FIN DU CONTRAT, OU AU RETRAIT DE LA PAGE (fiche G5). Une page connue du Studio mais absente de la liste du site
 * est « retirée » : ses créneaux `collab-<cle>-*` pas encore partis sont archivés (annuler = archiver, rien n'est supprimé) ;
 * ceux déjà programmés chez le diffuseur sont retirés par `supprimerEntree` (service existant : il refuse un post déjà visible
 * ou à moins de 30 min, et le créneau reste alors programmé, repris au tour suivant) ; ceux déjà publiés ne bougent pas (Zernio
 * ne sait pas retirer : le site les liste, état « publie ») ; la photo est effacée du stockage. Jamais en masse par l'écran.
 * GARDE : liste du site VIDE alors que le Studio connaît au moins une page ⇒ aucun retrait, journal « liste vide suspecte »
 * (la dernière page retirée se traite à la main dans le calendrier). PLAFOND : plus de `MAX_RETRAITS_PAR_TOUR` pages à retirer d'un
 * coup ⇒ aucun retrait, journal « retraits en masse suspects » (liste du site tronquée). LIMITE CONNUE : une page retirée puis
 * revenue en ligne reste dans `PARAM_RETIREES` ; ses créneaux archivés restent « retire_studio » (reprise à la main). Aucune donnée de personne n'est journalisée. Ne lève jamais.
 */
import "server-only";
import type { DepotsPlan } from "../plan-editorial";
import { changerStatut, identifiantsProgrammation, type CreneauPlan } from "../plan-editorial";
import { depots, ecrireParametre, lireParametre } from "../_commun";
import { PREFIXE_CRENEAU_COLLAB } from "@/domaine/cadence/place-collaborateur";
import { RESEAUX_VISUEL_CLASSIQUES } from "@/domaine/reseaux-visuel-envoi";
import type { CollaborateurDuSite } from "./collaborateurs-du-site";

/** Clés des pages dont le retrait est terminé (lues pour dire « retire_studio » au site et ne pas recommencer). */
export const PARAM_RETIREES = "collaborateurs.postsAuto.retirees";
/** Au-delà, la liste du site est jugée tronquée : aucun retrait ce tour-ci. */
export const MAX_RETRAITS_PAR_TOUR = 5;
const RESEAUX = RESEAUX_VISUEL_CLASSIQUES;

export interface DepsRetrait {
  /** Les publications (Studio → diffuseur) d'un créneau programmé. */
  publicationsDuCreneau(c: CreneauPlan): Promise<{ id: string; statut: string }[]>;
  /** Retire UNE publication chez le diffuseur puis au calendrier (`supprimerEntree`). */
  supprimer(publicationId: string): Promise<{ ok: boolean }>;
  /** Efface les fichiers de la page dans le stockage : toujours la photo ; les portraits seulement si `portraits`. */
  effacerFichiers(cle: string, portraits: boolean): Promise<void>;
  journaliser(message: string): Promise<void>;
  maintenant(): string;
}

/** Les clés de pages que le Studio connaît : la liste « faits » et les créneaux `collab-*` existants. */
export function clesConnues(faits: readonly string[], creneaux: readonly { id: string }[]): string[] {
  const dedans = creneaux.flatMap((c) => (c.id.startsWith(PREFIXE_CRENEAU_COLLAB) ? [/^collab-([0-9a-f]{16})-/.exec(c.id)?.[1] ?? ""] : [])).filter(Boolean);
  return [...new Set([...faits, ...dedans])];
}

export async function retirerPagesRetirees(a: { connues: readonly string[]; enLigne: readonly CollaborateurDuSite[]; deps: DepsRetrait }): Promise<{ retirees: string[] }> {
  const { deps } = a;
  const note = (m: string) => deps.journaliser(`[studio] retrait des pages de collaborateurs : ${m}`).catch(() => undefined);
  const retirees: string[] = [];
  try {
    if (a.connues.length > 0 && a.enLigne.length === 0) {
      await note("liste vide suspecte, aucun retrait");
      return { retirees };
    }
    const enLigne = new Set(a.enLigne.map((c) => c.cle));
    const dejaRetirees = new Set(await lireParametre<string[]>(PARAM_RETIREES, []));
    const depot = depots().creneauxEditoriaux as unknown as DepotsPlan["creneaux"] & { obtenir: (id: string) => Promise<CreneauPlan | undefined | null> };
    const plan: DepotsPlan = { creneaux: depot, journal: depots().journalDecalages as never };
    const aRetirer = a.connues.filter((k) => !enLigne.has(k) && !dejaRetirees.has(k));
    if (aRetirer.length > MAX_RETRAITS_PAR_TOUR) {
      await note("retraits en masse suspects, aucun retrait");
      return { retirees };
    }
    for (const cle of a.connues) {
      if (enLigne.has(cle) || dejaRetirees.has(cle)) continue;
      let fini = true;
      let parti = false;
      for (const reseau of RESEAUX) {
        const c = await depot.obtenir(`${PREFIXE_CRENEAU_COLLAB}${cle}-${reseau}`);
        if (!c || c.statut === "archive") continue;
        if (c.statut === "publie") {
          parti = true;
          continue;
        }
        if (c.statut === "programme") {
          const pubs = await deps.publicationsDuCreneau(c);
          if (pubs.length === 0) {
            fini = false; // rien d'identifiable chez le diffuseur : on ne décide pas
            continue;
          }
          if (pubs.some((p) => p.statut === "publiee")) {
            parti = true;
            continue;
          }
          let ok = true;
          for (const p of pubs) if (!(await deps.supprimer(p.id)).ok) ok = false;
          if (!ok) {
            fini = false;
            continue;
          }
          await changerStatut(plan, c.id, "valide", "studio", deps.maintenant());
        }
        await changerStatut(plan, c.id, "archive", "studio", deps.maintenant());
      }
      if (!fini) {
        await note("un post programmé n'a pas pu être retiré, reprise au prochain passage");
        continue;
      }
      try {
        await deps.effacerFichiers(cle, !parti);
      } catch {
        await note("fichiers non effacés, page non marquée retirée, reprise au prochain passage");
        continue;
      }
      retirees.push(cle);
    }
    if (retirees.length) await ecrireParametre(PARAM_RETIREES, [...new Set([...dejaRetirees, ...retirees])]);
  } catch {
    await note("échec");
  }
  return { retirees };
}

/** Dépendances de l'environnement réel : `supprimerEntree` (service existant) et le stockage du Studio. */
export async function depsRetraitReelles(): Promise<DepsRetrait> {
  const { journaliser, maintenant, sousVerrou, fournisseur } = await import("../_commun");
  const { supprimerEntree } = await import("../supprimer-entree");
  const { clientZernio } = await import("../zernio");
  const { segmentStockage } = await import("@/fournisseurs/rendu/commun");
  return {
    publicationsDuCreneau: async (c) => {
      const cles = new Set(identifiantsProgrammation(c).map((i) => i.cle));
      return (await depots().publications.lister((p) => !!p.cleEnvoi && cles.has(p.cleEnvoi))).map((p) => ({ id: p.id, statut: p.statut }));
    },
    supprimer: async (id) => {
      const d = depots();
      const r = await sousVerrou(() =>
        supprimerEntree(
          { publication: (i) => d.publications.obtenir(i), ecrire: async (i, modif) => void (await d.publications.modifier(i, modif)), client: clientZernio(), maintenant,
            autresLignesDuPost: (p) => d.publications.lister((o) => o.id !== p.id && !!o.rapatrieeLe && o.idExterne === p.idExterne && o.reseau === p.reseau && (o.canalId ?? "") === (p.canalId ?? "")) },
          id,
        ),
      );
      return { ok: r.ok };
    },
    effacerFichiers: async (cle, portraits) => {
      const stockage = await fournisseur("stockage");
      if (!stockage.listerPrefixe || !stockage.supprimer) throw new Error("stockage sans effacement");
      const prefixe = `studio/${segmentStockage()}/collaborateurs/${cle}/`;
      for (const k of await stockage.listerPrefixe(prefixe)) {
        const nom = k.slice(prefixe.length);
        if (k.startsWith(prefixe) && (nom.startsWith("photo-") || (portraits && nom.startsWith("portrait-")))) await stockage.supprimer(k);
      }
    },
    journaliser: (m) => journaliser("collaborateurs-posts", m),
    maintenant,
  };
}
