/**
 * Synchro Zernio → Studio : la date de Zernio s'applique (ADR-0017, D3, amende L0-11).
 *
 * `changementDateDepuisDiffuseur` décide (pur) : suivre la date de Zernio, la signaler (comportement L0-11 : date du Studio gardée,
 * écart rangé dans `dateExterne`, cloche) ou ne rien faire. `appliquerDateDiffuseur` écrit la date de Zernio, en UN lot :
 * publication, envoi planifié et créneau du seul réseau concerné.
 * Jamais pendant une replanification en cours du Studio (marque « en vol » du service `replanifierPublication`).
 * Réglage `zernio.date_suit_diffuseur` (défaut vrai) : faux = comportement L0-11 inchangé.
 * Aucun appel réseau ici : le post a déjà été lu par la synchro.
 */
import type { Publication } from "@/domaine/types";
import { cleJour, heure as heureDeParis } from "@/lib/dates";
import type { PostZernio } from "@/fournisseurs/publication/zernio-client";
import { cleMarqueEnVol, construireLot, DELAI_EN_VOL_MS, PREFIXE_MARQUES_REPLANIFICATION, type DepsReplanification } from "@/services/replanifier-publication";

/** Nom du réglage (booléen, défaut vrai) : la date de Zernio s'applique au calendrier. */
export const PARAM_DATE_SUIT_DIFFUSEUR = "zernio.date_suit_diffuseur";
/** Même tolérance que la synchro (`ECART_DATE_TOLERE_MS`) : recopiée ici, la synchro importe ce module. */
export const ECART_DATE_ALIGNEMENT_MS = 60_000;

export type ChangementDateDiffuseur =
  | { genre: "aucun" }
  /** Le calendrier prend la date de Zernio. */
  | { genre: "suivre"; date: string }
  /** Comportement L0-11 : la date du Studio reste, celle de Zernio est rangée dans `dateExterne`. */
  | { genre: "signaler"; dateExterne: string };

export function changementDateDepuisDiffuseur(p: Publication, post: PostZernio, o: { suitDiffuseur: boolean; replanificationEnVol: boolean }): ChangementDateDiffuseur {
  if (o.replanificationEnVol) return { genre: "aucun" };
  // Une rapatriée suit déjà Zernio (RAP-2) ; une publication retirée, publiée ou en échec ne bouge pas.
  if (p.rapatrieeLe || p.retireeLe) return { genre: "aucun" };
  if (p.statut !== "programmee" && p.statut !== "brouillon") return { genre: "aucun" };
  if (post.status !== "scheduled" && post.status !== "draft") return { genre: "aucun" };
  if (typeof post.scheduledFor !== "string") return { genre: "aucun" };
  const diffuseur = Date.parse(post.scheduledFor);
  const studio = Date.parse(p.date);
  if (!Number.isFinite(diffuseur) || !Number.isFinite(studio)) return { genre: "aucun" };
  if (Math.abs(diffuseur - studio) <= ECART_DATE_ALIGNEMENT_MS) return { genre: "aucun" };
  if (o.suitDiffuseur) return { genre: "suivre", date: new Date(diffuseur).toISOString() };
  return p.dateExterne === post.scheduledFor ? { genre: "aucun" } : { genre: "signaler", dateExterne: post.scheduledFor };
}

export type DepsAlignement = Pick<DepsReplanification, "publication" | "envoiDeLaPublication" | "creneau" | "appliquer" | "maintenant">;

/**
 * Écrit la date de Zernio en un seul lot. Conditionnel : si la publication a changé depuis la lecture de la synchro, rien n'est écrit
 * (faux rendu, la synchro reprendra au prochain passage). `dateExterne` est retiré : il n'y a plus d'écart.
 */
export async function appliquerDateDiffuseur(d: DepsAlignement, p: Publication, date: string): Promise<boolean> {
  if (!Number.isFinite(Date.parse(date))) return false;
  const iso = new Date(date).toISOString().replace(/\.000Z$/, "Z");
  try {
    const fraiche = await d.publication(p.id);
    if (!fraiche || fraiche.modifieLe !== p.modifieLe || fraiche.date !== p.date) return false;
    await d.appliquer(await construireLot(d, p, "zernio-programme", iso, cleJour(iso), heureDeParis(iso)));
    return true;
  } catch {
    return false;
  }
}

/** Une replanification du Studio est-elle en vol pour cette publication ? (marque récente et non vide) */
export async function replanificationEnVol(lire: (cle: string) => Promise<string | undefined>, publicationId: string, instantMs: number): Promise<boolean> {
  let v: string | undefined;
  try {
    v = await lire(PREFIXE_MARQUES_REPLANIFICATION + cleMarqueEnVol(publicationId));
  } catch {
    return false;
  }
  if (!v) return false;
  const t = Date.parse(v);
  return Number.isFinite(t) && instantMs - t < DELAI_EN_VOL_MS;
}
