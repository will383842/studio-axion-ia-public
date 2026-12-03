/**
 * St-3 · BRANCHEMENTS DES ÉPINGLES SUR LE SITE : validation, corbeille, changement de lien ou d'image (plan § 2.6).
 * ÉTEINT PAR DÉFAUT : tant que le réglage `epingles.surSite` n'est pas à `true`, rien n'est lu ni écrit (`saute: "eteint"`).
 * Ces fonctions ne font AUCUN appel réseau : elles ne font que remplir la file `envoisEpinglesSite` (St-2), que le tour envoie.
 * Elles ne lèvent jamais : une validation ou une mise à la corbeille ne dépend pas du site.
 *
 * - `declarerPourLeSite` : garde la déclaration du lot (surSite, sourceImage, personne) dans les paramètres (aucune migration) ;
 * - `brancherValidation` / `brancherChangement` : évalue l'éligibilité ; éligible → `publier` en file (lien = celui de la publication du
 *   Studio s'il existe, sinon celui de la fiche) ; devenue inéligible alors qu'une image est déjà en file ou envoyée → `retirer` ;
 * - `brancherRetrait` : corbeille ou échec d'envoi définitif → `retirer` si une ligne existe (jamais envoyée : rien à retirer).
 * L'échec d'envoi définitif d'un visuel est rattrapé par la comparaison quotidienne (`ecart-site.ts`) : `zernio.ts` n'est pas touché.
 */
import "server-only";
import { cheminDeLEnvoi, choisirLienZernio, type OrigineLien } from "@/domaine/epingles/lien-zernio";
import { eligibleSurSite, type DeclarationSite, type VisuelPourSite } from "@/domaine/epingles/eligible-site";
import { entreeEnvoiDepuisVisuel, personneDeLaDeclaration } from "@/domaine/epingles/entree-site";
import { BASE_PUBLIQUE } from "@/domaine/site-videos/contrat";
import type { Visuel } from "@/domaine/visuels/visuel";
import { depots, ecrireParametre, lireParametre } from "../_commun";
import { mettreEnFileEpingle, mettreRetraitEnFile, lireEnvoiEpingle, PARAM_EPINGLES_SUR_SITE, type OptionsTourEpingles } from "../envois-epingles-site";

export const PREFIXE_DECLARATION_SITE = "declaration-epingle-site:";

export type IssueBranchement =
  | { action: "mis-en-file"; visuelId: string; chemin: string; origine: OrigineLien }
  | { action: "retrait-mis-en-file"; visuelId: string }
  | { action: "refuse"; visuelId: string; motifs: string[] }
  | { action: "saute"; raison: "eteint" | "non-eligible" | "rien-a-retirer" | "introuvable" | "erreur"; motifs?: string[] };

export interface OptionsBranchement extends Pick<OptionsTourEpingles, "notifier"> {
  maintenantMs?: number;
  /** « Tout renvoyer » : remet en file même une image déjà envoyée telle quelle (le site répond `deja-recu`). */
  forcer?: boolean;
}

export async function declarerPourLeSite(visuelId: string, declaration: DeclarationSite): Promise<void> {
  await ecrireParametre(`${PREFIXE_DECLARATION_SITE}${visuelId}`, declaration);
}
export async function declarationDuSite(visuelId: string): Promise<DeclarationSite | undefined> {
  // Une erreur de lecture remonte : la confondre avec « non déclarée » rendrait toutes les épingles inéligibles (retrait massif).
  const v = await lireParametre<DeclarationSite | null>(`${PREFIXE_DECLARATION_SITE}${visuelId}`, null);
  return v ?? undefined;
}

export async function interrupteurAllume(): Promise<boolean> {
  try {
    return (await lireParametre<unknown>(PARAM_EPINGLES_SUR_SITE, false)) === true;
  } catch {
    return false;
  }
}

async function domaineSite(): Promise<string> {
  // Une erreur de lecture remonte (voir `declarationDuSite`).
  const v = await lireParametre<unknown>("site.domaine", new URL(BASE_PUBLIQUE).host);
  return typeof v === "string" ? v : "";
}

/** Lien envoyé à Zernio pour ce visuel : celui de la publication du Studio la plus récente (c'est lui qui est chez Zernio), sinon `undefined`. */
async function lienDeLaPublication(visuelId: string): Promise<string | undefined> {
  const pubs = await depots().publications.lister((p) => p.visuelId === visuelId && p.reseau === "pinterest");
  const avecLien = pubs
    .map((p) => ({ lien: (p as { epingle?: { lien?: string } }).epingle?.lien, le: (p as { modifieLe?: string }).modifieLe ?? "" }))
    .filter((x): x is { lien: string; le: string } => typeof x.lien === "string" && x.lien.trim() !== "")
    .sort((a, b) => b.le.localeCompare(a.le));
  return avecLien[0]?.lien;
}

/** Évalue une épingle pour le site. `entree` seulement si elle est éligible. */
export async function evaluerEpingleSite(visuelId: string) {
  const d = depots();
  const visuel: Visuel | null = await d.visuels.obtenir(visuelId);
  if (!visuel || visuel.famille !== "epingle" || !visuel.epingle) return { vu: false as const };
  const declaration = await declarationDuSite(visuelId);
  const lienPublication = await lienDeLaPublication(visuelId);
  const { lien, origine } = choisirLienZernio({ lienPublication, lienEpingle: visuel.epingle.lien });
  // L'éligibilité lit le lien tel qu'il est chez Zernio, pas celui de la fiche corrigée ensuite.
  const pourSite: VisuelPourSite = { ...visuel, epingle: { ...visuel.epingle, lien } };
  const verdict = eligibleSurSite(pourSite, declaration, await domaineSite());
  if (!verdict.eligible || !declaration) return { vu: true as const, eligible: false as const, motifs: verdict.motifs, origine };
  const [fichier] = (await d.fichiers.lister((f) => f.cleStockage === visuel.epingle!.image.cle && f.statut === "pret")).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
  if (!fichier) return { vu: true as const, eligible: false as const, motifs: ["image introuvable dans le stockage du Studio"], origine };
  const personne = personneDeLaDeclaration(declaration) ?? "aucune";
  const entree = entreeEnvoiDepuisVisuel(visuel as never, { fichierId: fichier.id, lienZernio: lien, source: declaration.sourceImage ?? "maison", personne });
  return { vu: true as const, eligible: true as const, entree, chemin: cheminDeLEnvoi(lien) ?? verdict.chemin ?? "", origine };
}

async function retirerSiPresent(visuelId: string, o: OptionsBranchement): Promise<IssueBranchement> {
  const existante = await lireEnvoiEpingle(visuelId, 0);
  if (!existante || (existante.action === "retirer" && existante.etat === "envoye")) return { action: "saute", raison: "rien-a-retirer" };
  // Une ligne « refuse » n'a jamais atteint le site : rien à retirer non plus.
  if (existante.action === "publier" && existante.etat === "refuse") return { action: "saute", raison: "rien-a-retirer" };
  await mettreRetraitEnFile(visuelId, 0, o.maintenantMs);
  return { action: "retrait-mis-en-file", visuelId };
}

/** Validation, ou changement du lien ou de l'image : l'image est (re)mise en file si l'épingle est éligible, retirée sinon. */
export async function brancherChangement(visuelId: string, o: OptionsBranchement = {}): Promise<IssueBranchement> {
  try {
    if (!(await interrupteurAllume())) return { action: "saute", raison: "eteint" };
    const r = await evaluerEpingleSite(visuelId);
    if (!r.vu) return { action: "saute", raison: "introuvable" };
    if (!r.eligible) {
      const retrait = await retirerSiPresent(visuelId, o);
      return retrait.action === "retrait-mis-en-file" ? retrait : { action: "saute", raison: "non-eligible", motifs: r.motifs };
    }
    const m = await mettreEnFileEpingle(r.entree, o.maintenantMs, { ...(o.notifier ? { notifier: o.notifier } : {}), ...(o.forcer ? { forcer: true } : {}) });
    return m.ok ? { action: "mis-en-file", visuelId, chemin: r.chemin, origine: r.origine } : { action: "refuse", visuelId, motifs: m.motifs };
  } catch (e) {
    console.error("[epingles-site] branchement non fait", e instanceof Error ? e.message : "erreur");
    return { action: "saute", raison: "erreur" };
  }
}

export const brancherValidation = brancherChangement;

/** Corbeille, échec d'envoi définitif : l'image est retirée du site si elle y est (ou en file). */
export async function brancherRetrait(visuelId: string, o: OptionsBranchement = {}): Promise<IssueBranchement> {
  try {
    if (!(await interrupteurAllume())) return { action: "saute", raison: "eteint" };
    return await retirerSiPresent(visuelId, o);
  } catch (e) {
    console.error("[epingles-site] retrait non fait", e instanceof Error ? e.message : "erreur");
    return { action: "saute", raison: "erreur" };
  }
}

/** Crochets prêts à brancher sur `DepsLot` (import et validation d'un lot). */
export const crochetsDuLot = {
  declarerSite: (visuelId: string, d: unknown) => declarerPourLeSite(visuelId, d as DeclarationSite),
  apresValidation: async (visuelId: string) => void (await brancherValidation(visuelId)),
};
