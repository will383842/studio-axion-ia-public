/**
 * D15 · quelles familles de compte (marque / personne) portent les publications de chaque vidéo : pour le filtre « Compte » de « Mes vidéos ».
 * LECTURE SEULE : une lecture des publications et une lecture des comptes enregistrés (jamais Zernio), par page. Aucune écriture.
 * Seuls LinkedIn et Facebook ont un repère de compte (même règle que le calendrier) ; un envoi en échec ne compte pas.
 */
import type { FamilleCompte } from "@/domaine/plan-editorial/types";
import { familleDe } from "@/components/calendrier/comptes-calendrier";
import type { IdReseau } from "@/domaine/types";
import { depots } from "./_commun";
import { canauxZernioEnregistres } from "./comptes-envoi-zernio";

export type FamilleFiltrable = Exclude<FamilleCompte, "a-choisir">;

export interface ComptesDesVideos {
  /** Vidéo → familles de ses publications (sans doublon). Une vidéo sans publication sur un compte connu est absente. */
  parVideo: Map<string, FamilleFiltrable[]>;
  /** Nom d'un compte de chaque famille, lu dans les comptes enregistrés (pour les puces). */
  noms: Partial<Record<FamilleFiltrable, string>>;
}

export async function lireComptesDesVideos(): Promise<ComptesDesVideos> {
  const vide: ComptesDesVideos = { parVideo: new Map(), noms: {} };
  const canaux = (await canauxZernioEnregistres().catch(() => null))?.canaux;
  if (!canaux?.length) return vide;
  const publications = await depots().publications.lister((p) => !!p.videoId && !!p.canalId && p.statut !== "echec");
  for (const p of publications) {
    const famille = familleDe(p.canalId, p.reseau as IdReseau, canaux);
    if (!p.videoId || (famille !== "marque" && famille !== "personne")) continue;
    const liste = vide.parVideo.get(p.videoId) ?? [];
    if (!liste.includes(famille)) liste.push(famille);
    vide.parVideo.set(p.videoId, liste);
  }
  for (const c of canaux) {
    if (c.deconnecte) continue;
    const famille = familleDe(c.id, c.service as IdReseau, canaux);
    if ((famille === "marque" || famille === "personne") && !vide.noms[famille]) vide.noms[famille] = c.nom;
  }
  return vide;
}
