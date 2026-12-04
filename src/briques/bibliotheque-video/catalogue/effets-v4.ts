/**
 * FICHE 24 DU PLAN DES EFFETS V4 : capacités du catalogue de la bibliothèque pour les effets du rythme.
 *
 * Une ligne par effet du catalogue du rythme (`briques/rythme-video/effets/catalogue.ts`), SAUF `coupe-franche` et
 * `etape-fond-flou` : ces deux-là sont déjà `pret`, ils ne sont pas des capacités à allumer (aucune ligne ici).
 * Les 21 autres sont toutes `prevu`, chantier « EFFETS-V4 », décision « Allumage Williams » : inscrites au catalogue,
 * jamais permises, aucun profil ne les connaît (aucun profil n'est modifié par cette fiche).
 *
 * FORME DE L'IDENTIFIANT : la fiche écrit « effet.<id> » ; `effet` n'est pas une des 14 familles de capacités
 * (`FAMILLES_CAPACITE`, § 3.3 / AM-12), et `LigneCatalogue.id` est un `IdCapacite`, donc `famille.<suffixe>` avec
 * `famille` prise dans ces 14. La famille retenue est `rythme` (celle du catalogue dont ces effets viennent) et le
 * suffixe est l'id de l'effet, recopié tel quel : `rythme.pastille-montante`, `rythme.telephone-3d`…
 *
 * Les identifiants vivent dans `../noms.ts` (`ID`), comme tous les autres : ici on ne fait que les habiller en lignes
 * de catalogue. PUR : aucune horloge, aucun réseau, aucun hasard, aucun import de service ; tout est gelé.
 */
import { ID } from "../noms";
import type { LigneCatalogue } from "./types";

/** Les 21 capacités, dans l'ordre du catalogue du rythme (les deux effets `pret` sont absents). */
const ids = [
  ID.rythmePastilleMontante, ID.rythmePilePastilles, ID.rythmeMotEmphase, ID.rythmeSurlignageGroupe,
  ID.rythmePleinEcranIcone, ID.rythmeZoomImpact, ID.rythmeMouvementContinu, ID.rythmeEventailCartes,
  ID.rythmeTelephone3d, ID.rythmeCadreVertical, ID.rythmeRevelationLogo, ID.rythmeCarteLogoTournante,
  ID.rythmeCarrouselLogos, ID.rythmeRangeeLogos, ID.rythmeCaptureFondFlou, ID.rythmeNuagePapiers,
  ID.rythmeListeConstruite, ID.rythmeListeCascade, ID.rythmeNoirBlancTampon, ID.rythmeDefileEtiquettes,
  ID.rythmeFinLogoNoir,
] as const;

export const LIGNES_EFFETS_V4: readonly LigneCatalogue[] = Object.freeze(
  ids.map((id): LigneCatalogue => ({ id, etat: "prevu", chantier: "EFFETS-V4", decision: "Allumage Williams" })),
);
