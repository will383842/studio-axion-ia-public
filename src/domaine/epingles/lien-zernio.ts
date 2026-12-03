/**
 * St-3 · LIEN ENVOYÉ À ZERNIO ET CHEMIN OÙ L'IMAGE S'AFFICHE (module PUR : aucun réseau, aucune écriture). Plan § 2.6.
 *
 * Une épingle déjà programmée ou publiée chez Zernio garde l'ANCIEN lien même si le Studio le corrige ensuite : l'image va donc sur la
 * page où l'internaute arrive vraiment. Ordre : le lien lu chez Zernio, puis celui de la publication du Studio (c'est celui qui a été
 * envoyé), puis le lien de la fiche (épingle pas encore envoyée). Le chemin est celui de ce lien, ou la cible de la 301 si la page est redirigée.
 */
import { cheminSiteDuLien } from "./corps-site";

export interface SourcesLien {
  /** Lien relu chez Zernio (`GET /v1/posts/{id}`), quand on l'a. */
  lienChezZernio?: string | null;
  /** Lien de la publication du Studio envoyée à Zernio. */
  lienPublication?: string | null;
  /** Lien de la fiche de l'épingle (repli : pas encore envoyée). */
  lienEpingle: string;
}
export type OrigineLien = "zernio" | "publication" | "epingle";

const plein = (v: string | null | undefined): v is string => typeof v === "string" && v.trim().length > 0;

export function choisirLienZernio(s: SourcesLien): { lien: string; origine: OrigineLien } {
  if (plein(s.lienChezZernio)) return { lien: s.lienChezZernio.trim(), origine: "zernio" };
  if (plein(s.lienPublication)) return { lien: s.lienPublication.trim(), origine: "publication" };
  return { lien: s.lienEpingle.trim(), origine: "epingle" };
}

/** Chemin d'affichage d'un lien (cible de la 301 comprise), ou `null` si le lien n'est pas une page du site. */
export function cheminDeLEnvoi(lien: string): string | null {
  return cheminSiteDuLien(lien)?.chemin ?? null;
}
