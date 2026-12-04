/**
 * Guides actifs du catalogue du site : lecture (pour la liste du formulaire d'ajout) et contrôle d'un guide choisi.
 * Même règle que l'enregistrement du mot sur une publication (`enregistrer-mot.ts`) : le guide doit exister ET être actif ;
 * catalogue illisible = refus clair. Lecture seule : aucune écriture, aucun interrupteur.
 */
import "server-only";
import type { ElementCatalogue } from "@/domaine/guide-reseau/cibles-contrat";
import { lireCiblesSite } from "./cibles-site";
import { ErreurStudio } from "./_commun";

async function catalogueOuNull(): Promise<readonly ElementCatalogue[] | null> {
  try {
    return (await lireCiblesSite())?.catalogue ?? null;
  } catch {
    return null;
  }
}

/** Catalogue pour la liste du formulaire ; liste vide si le site ne répond pas (la liste dit alors qu'il n'y a rien à choisir). */
export async function catalogueDesGuides(): Promise<ElementCatalogue[]> {
  return [...((await catalogueOuNull()) ?? [])];
}

/** Refuse (ErreurStudio « MOT_REFUSE ») un guide inconnu, inactif ou un catalogue indisponible. Appel réseau possible : jamais sous verrou. */
export async function exigerGuideDuCatalogue(guide: string): Promise<void> {
  const catalogue = await catalogueOuNull();
  if (!catalogue) throw new ErreurStudio("MOT_REFUSE", "Le catalogue des guides du site est indisponible : impossible de vérifier le guide. Réessayez dans un instant. Rien n'a été changé.");
  if (!catalogue.some((e) => e.code === guide && e.type === "guide" && e.actif)) throw new ErreurStudio("MOT_REFUSE", "Ce guide est introuvable ou inactif dans le catalogue du site. Rien n'a été changé.");
}
