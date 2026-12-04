/**
 * C6-H9 — les 3 LUT Axion SUPPLÉMENTAIRES validées sur planche (décision Williams Q12, planche H8) entrent dans la
 * Bibliothèque par un bouton, visible seulement si `habillage.lutsSupplementaires` est vrai.
 * CORRIGÉ par PLAN-FINAL § 5.6 : un service et un bouton, **pas d'étape de migration**. Tout est éteint par défaut :
 * seul `true` allume. Jamais le défaut d'un format, jamais la v4. AJOUT PUR : `LUTS_AXION` et la migration ne bougent pas.
 */
import "server-only";
import type { DefinitionLutAxion } from "@/donnees/luts-axion";
import { idFichierLut } from "@/donnees/luts-axion";
import { LUTS_AXION_SUPPLEMENTAIRES } from "@/donnees/luts-axion-supplementaires";
import type { ElementBibliotheque, Fichier, Licence } from "@/domaine/types";
import { depots, lireParametre } from "./_commun";

/** Réglage du bouton : absent, `false`, `"true"`, `1` ou lecture en échec = éteint. */
export const REGLAGE_LUTS_SUPPLEMENTAIRES = "habillage.lutsSupplementaires";

/** Licence des LUT Axion, copiée de `luts-axion.ts` le 29/11/2026 (propriété Axion, usage commercial). */
const PROPRIETE: Licence = { type: "propriete", usageCommercial: true, reseaux: [] };

/** Même règle que `idImage` de `luts-axion.ts` (non exportée) : identifiant stable des images d'aperçu. */
function idImage(cle: string): string {
  return "f-" + cle.replace(/^\/demo\//, "").replace(/[^a-z0-9]+/gi, "-").replace(/-+$/, "");
}

/** Fichier `.cube` d'une LUT supplémentaire (même forme que `fichiersLutsAxion`). */
function fichierLutSupplementaire(def: DefinitionLutAxion, maintenant: string): Fichier {
  return {
    id: idFichierLut(def),
    cleStockage: `/luts/${def.fichier}`,
    nom: def.fichier,
    mime: "application/octet-stream",
    taille: 7_414_981,
    origine: "demo",
    statut: "pret",
    creeLe: maintenant,
    modifieLe: maintenant,
  };
}

/** Élément `lut` d'une LUT supplémentaire (même forme que `elementsLutsAxion`), jamais le défaut d'un format. */
function elementLutSupplementaire(def: DefinitionLutAxion, maintenant: string): ElementBibliotheque {
  const avant = idImage("/demo/lut/avant.jpg");
  const apres = idImage(def.apresDemo);
  return {
    id: def.id,
    type: "lut",
    nom: def.nom,
    motsCles: def.motsCles,
    version: 1,
    valeur: { type: "lut", formatFichier: "cube", tailleCube: def.taille, intensiteParDefaut: def.intensiteParDefaut, avantFichierId: avant, apresFichierId: apres },
    fichierId: idFichierLut(def),
    vignetteFichierId: apres,
    licence: PROPRIETE,
    formatsParDefaut: [],
    marqueId: "marque-axion",
    creeLe: maintenant,
    modifieLe: maintenant,
  };
}

/** Les LUT supplémentaires sont-elles allumées ? Toute erreur de lecture vaut « éteint ». */
export async function lutsSupplementairesActives(): Promise<boolean> {
  try {
    return (await lireParametre<unknown>(REGLAGE_LUTS_SUPPLEMENTAIRES, true)) !== false;
  } catch {
    return false;
  }
}

/**
 * Inscrit les LUT retenues par Williams (les trois de la planche H8) dans la Bibliothèque, SEULEMENT si le réglage est
 * vrai. N'écrase jamais un fichier ni un élément existant (motif de l'étape 10) : rejouable sans effet.
 * `encre-froid-neutre` est sa recommandation, pas un défaut de format : aucune LUT n'est posée par défaut.
 */
export async function inscrireLutsSupplementaires(maintenant = new Date().toISOString()): Promise<{ inscrites: string[] }> {
  const inscrites: string[] = [];
  if (!(await lutsSupplementairesActives())) return { inscrites };
  const d = depots();
  for (const def of LUTS_AXION_SUPPLEMENTAIRES) {
    const fichier = fichierLutSupplementaire(def, maintenant);
    if (!(await d.fichiers.obtenir(fichier.id))) await d.fichiers.enregistrer(fichier);
    const element = elementLutSupplementaire(def, maintenant);
    if (await d.elements.obtenir(element.id)) continue;
    await d.elements.enregistrer(element);
    inscrites.push(element.id);
  }
  return { inscrites };
}
