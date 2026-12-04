/**
 * Bilan de la semaine regroupé par réseau puis par format (module PUR, sans React). Consomme le résultat de `bilanSemaine` ;
 * ne recalcule rien : mêmes chiffres que le tableau et le bilan compact.
 */
import type { BilanSemaine, LigneBilanFormat } from "@/domaine/calendrier/format-editorial";
import { formatAfficheDepuisEditorial, type FormatAffiche } from "./formats-visuels";

export interface GroupeBilan {
  reseau: string;
  /** Somme des cibles des formats permis du réseau. */
  cible: number;
  /** Somme, format par format, de ce qui est programmé dans la limite de la cible (le surplus reste lisible sur la ligne du format). */
  programme: number;
  manque: number;
  lignes: LigneBilanFormat[];
}

/** Ordre des réseaux du calendrier (même liste que `ORDRE_RESEAUX` ; recopiée ici pour que ce module reste sans dépendance de composant). */
const ORDRE: readonly string[] = ["linkedin", "instagram", "facebook", "tiktok", "youtube", "youtube-shorts", "pinterest"];
const rang = (r: string): number => {
  const i = ORDRE.indexOf(r);
  return i < 0 ? ORDRE.length : i;
};

/** Regroupe les lignes du bilan par réseau (ordre du calendrier, puis ordre d'origine). Un réseau sans ligne n'a pas de groupe. */
export function regrouperBilan(bilan: BilanSemaine): GroupeBilan[] {
  const parReseau = new Map<string, LigneBilanFormat[]>();
  for (const l of bilan.lignes) parReseau.set(l.reseau, [...(parReseau.get(l.reseau) ?? []), l]);
  return [...parReseau.entries()]
    .map(([reseau, lignes]) => {
      const comptees = lignes.filter((l) => l.autorise);
      return {
        reseau,
        cible: comptees.reduce((n, l) => n + l.cible, 0),
        // Un format en trop ne comble pas un autre format : 31 épingles pour 28 et 0 infographie pour 1 font 28 sur 29, jamais « 31/29 ».
        programme: comptees.reduce((n, l) => n + Math.min(l.programme, l.cible), 0),
        manque: comptees.reduce((n, l) => n + l.manque, 0),
        lignes,
      };
    })
    .sort((a, b) => rang(a.reseau) - rang(b.reseau));
}

/** Avancement en pourcentage, de 0 à 100 ; sans cible : 0. */
export function pourcentage(programme: number, cible: number): number {
  return cible > 0 ? Math.min(100, Math.round((programme * 100) / cible)) : 0;
}

/** Format affiché d'une ligne du bilan (le réseau précise « Short », « Vidéo longue »). */
export function formatDeLigne(l: Pick<LigneBilanFormat, "format" | "reseau">): FormatAffiche {
  return formatAfficheDepuisEditorial(l.format, l.reseau) ?? "image";
}
