/**
 * UNE seule définition de « publication comptée » pour tout le calendrier (module PUR, sans React).
 * En-tête de réseau, ligne de période, bandeau Aujourd'hui, vue Mois et bilan passent tous par ici : une publication venue
 * du diffuseur (Zernio) compte exactement comme une publication du Studio, dès que son état affiché fait d'elle une publication
 * (voir `compte` : ni idée, ni essai, ni carte « manquée », ni refusée).
 */
import type { IdReseau } from "@/domaine/types";
import type { EntreeCarte } from "./CarteEntreeCalendrier";
import { compte } from "./rangees-calendrier";

type Comptable = Pick<EntreeCarte, "etat">;

/** Critères de recherche : un jour, un mois, un réseau, ou une liste de jours (une semaine). Sans critère : tout. */
export interface PerimetreCompte {
  jour?: string;
  /** « AAAA-MM » */
  mois?: string;
  jours?: readonly string[];
  reseau?: IdReseau | string;
  /** Réseaux allumés (la vue Mois) : une publication d'un autre réseau n'est pas comptée. */
  reseaux?: readonly string[];
}

/** Les publications qui comptent, dans le périmètre donné. */
export function publicationsComptees<T extends Comptable & Partial<Pick<EntreeCarte, "jour" | "reseau">>>(entrees: readonly T[], p: PerimetreCompte = {}): T[] {
  return entrees.filter(
    (e) =>
      compte(e) &&
      (p.jour === undefined || e.jour === p.jour) &&
      (p.mois === undefined || (e.jour ?? "").startsWith(p.mois)) &&
      (p.jours === undefined || (e.jour !== undefined && p.jours.includes(e.jour))) &&
      (p.reseau === undefined || e.reseau === p.reseau) &&
      (p.reseaux === undefined || (e.reseau !== undefined && p.reseaux.includes(e.reseau))),
  );
}

/** Nombre de publications qui comptent : la fonction que tous les compteurs visibles appellent. */
export const nombreDePublications = <T extends Comptable & Partial<Pick<EntreeCarte, "jour" | "reseau">>>(entrees: readonly T[], p: PerimetreCompte = {}): number => publicationsComptees(entrees, p).length;

/** « 1 publication », « 3 publications ». */
export const phrasePublications = (n: number): string => `${n} publication${n > 1 ? "s" : ""}`;
