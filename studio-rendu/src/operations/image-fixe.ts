/**
 * Opération `image-fixe` (file courte) : une image Remotion `still` (captures des styles de sous-titres au lot M2,
 * couverture, essai). Paramètres : `composition` (défaut « Essai »), `image` (numéro, défaut 0), `proprietes`.
 * Lot B1 : `references: true` → les chaînes `entree:<nom>` des propriétés sont remplacées par l'adresse de l'entrée
 * (vignette d'un décor SUR le double, `CompositionImage` de la brique commune). Sans lui : comportement d'avant
 * (entrées ajoutées à plat aux propriétés).
 * Sortie : PNG déposé à `sortie.urlDepot` ; avec `format: "jpeg"` (fiche G3 : Instagram exige du JPEG) : JPEG, qualité 90.
 */
import { join } from "node:path";
import { remplacerReferences } from "../composition/entrees.js";
import type { Operation } from "../contrat.js";
import { deposer, erreurSelectionComposition } from "../outils.js";
import { paquetCompositions, REGLAGES_RENDU } from "../remotion.js";

export const imageFixe: Operation = async (demande, contexte) => {
  const id = typeof demande.parametres.composition === "string" ? demande.parametres.composition : "Essai";
  const brutes = (demande.parametres.proprietes ?? {}) as Record<string, unknown>;
  const proprietes = demande.parametres.references === true ? remplacerReferences(brutes, demande.entrees) : { ...brutes, ...demande.entrees };
  const { renderStill, selectComposition } = await import("@remotion/renderer");
  const serveUrl = await paquetCompositions();
  contexte.progression(20);
  const composition = await selectComposition({ serveUrl, id, inputProps: proprietes }).catch((e: Error) => {
    throw erreurSelectionComposition(id, e);
  });
  const jpeg = demande.parametres.format === "jpeg";
  const sortie = join(contexte.dossier, jpeg ? "image.jpg" : "image.png");
  await renderStill({ ...REGLAGES_RENDU, composition, serveUrl, output: sortie, frame: Number(demande.parametres.image ?? 0), inputProps: proprietes, ...(jpeg ? { imageFormat: "jpeg" as const, jpegQuality: 90 } : {}) });
  contexte.progression(80);
  await deposer(demande.sortie.urlDepot, sortie, jpeg ? "image/jpeg" : "image/png", contexte.signal);
  return { mesures: { largeur: composition.width, hauteur: composition.height } };
};
