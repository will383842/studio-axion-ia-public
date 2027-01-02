/**
 * MATÉRIEL DE TOURNAGE DÉCLARÉ (D-18, réglage `facecam.monMateriel`, liste vide par défaut). La donnée vit en base,
 * jamais dans le code ; elle est lue côté serveur, sur une page à session, et n'est écrite dans aucun journal.
 */
import "server-only";
import { lireParametre } from "./_commun";

export type GroupeMateriel = "indispensable" | "conseille" | "plus-tard";
export interface MaterielPrive {
  nom: string;
  groupe: GroupeMateriel;
  reglages: string[];
}

const GROUPES: readonly string[] = ["indispensable", "conseille", "plus-tard"];
const OBJETS_MAX = 12;
const REGLAGES_MAX = 8;
const TEXTE_MAX = 200;

const texte = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= TEXTE_MAX;

/** Ce qui est illisible ou trop long est écarté ; ne lève jamais. */
export function lireMateriel(brut: unknown): MaterielPrive[] {
  if (!Array.isArray(brut)) return [];
  return brut
    .flatMap((x: unknown): MaterielPrive[] => {
      const o = (x ?? {}) as Partial<Record<keyof MaterielPrive, unknown>>;
      if (!texte(o.nom) || typeof o.groupe !== "string" || !GROUPES.includes(o.groupe)) return [];
      const reglages = Array.isArray(o.reglages) ? o.reglages.filter(texte).slice(0, REGLAGES_MAX) : [];
      return [{ nom: o.nom, groupe: o.groupe as GroupeMateriel, reglages }];
    })
    .slice(0, OBJETS_MAX);
}

export async function monMateriel(): Promise<MaterielPrive[]> {
  try {
    return lireMateriel(await lireParametre<unknown>("facecam.monMateriel", []));
  } catch {
    // Les conseils s'affichent sans le matériel déclaré.
    return [];
  }
}
