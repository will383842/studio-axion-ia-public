/**
 * FICHE 28 du plan des effets V4 — permissions `effet.*` dans les 8 profils.
 *
 * ÉTAT : PARTIEL, ET C'EST VOLONTAIRE. La source de vérité que la fiche désigne
 * (`src/briques/rythme-video/effets/par-generateur.ts`, la matrice « quel générateur ouvre quel effet ») N'EXISTE PAS
 * dans ce dépôt : `src/briques/rythme-video/` ne contient que `constantes.ts`, `index.ts` et `planifier.ts`, et aucune
 * arborescence `effets/` n'existe sous `src/`. La famille `effet` n'est pas une `FamilleCapacite` (`types.ts:9-11`),
 * aucun identifiant `effet.*` n'est inscrit dans `noms.ts`, et aucun n'est au catalogue (`CATALOGUE_CAPACITES`).
 * Inventer ces identifiants ferait échouer `profils.test.ts` (« chaque identifiant inscrit existe au catalogue ») et
 * `tsc` (`IdCapacite` est un gabarit sur les 14 familles existantes) : ce serait un mensonge, pas un livrable.
 *
 * Ce fichier tient donc la seule moitié vérifiable de la fiche, celle des deux garde-fous :
 *   1. aucune capacité `effet.*` n'est permise dans un profil ;
 *   2. toute capacité `effet.*` qui apparaîtrait un jour est ÉTEINTE (`permis: false`) et porte la décision
 *      « Allumage Williams (PLAN-EFFETS-V4) ».
 * Le point 2 est vide aujourd'hui (aucune capacité `effet.*` n'existe) : il est un garde-fou d'avenir, pas une preuve
 * de couverture. La seconde moitié de la fiche — « chaque profil liste exactement les capacités de la matrice » — reste
 * à écrire quand `par-generateur.ts` existera. Détail et marche à suivre : RESTE.md, à la racine.
 */
import { describe, expect, it } from "vitest";
import { PROFILS_DU_CODE, profilNeutre } from "@/briques/bibliotheque-video/profils";
import type { ProfilVideo } from "@/briques/bibliotheque-video/types";

/** Les 8 profils visés par la fiche, nommés par le format (identifiants de `PROFILS_DU_CODE`). */
const FORMATS_FICHE = [
  "facecam", "facecam-animee", "demo-facecam", "avocat",
  "cas-concret", "tableau-anime", "image-video", "tutoriel-outil",
] as const;

/** La décision exigée par la fiche, recopiée telle quelle : un seul mot change et le test doit le dire. */
const DECISION_EFFETS_V4 = "Allumage Williams (PLAN-EFFETS-V4)";

/** Règle lue, sans aucune assertion de type : vide tant que la famille `effet` n'existe pas. */
interface RegleEffet { id: string; permis: boolean; decision?: string }

/** Les règles du profil dont l'identifiant appartient à la famille `effet`. */
function capacitesEffet(p: ProfilVideo): RegleEffet[] {
  const lues: RegleEffet[] = [];
  for (const [id, r] of Object.entries(p.capacites)) {
    if (r && id.startsWith("effet.")) lues.push({ id, permis: r.permis, decision: r.decision });
  }
  return lues;
}

describe("fiche 28 — permissions effet.* (plan des effets V4)", () => {
  it("les 8 profils de la fiche existent, et eux seuls : le périmètre ne bouge pas en silence", () => {
    expect(Object.keys(PROFILS_DU_CODE).sort()).toEqual([...FORMATS_FICHE].sort());
  });

  it("aucune capacité effet.* n'est permise, dans aucun profil", () => {
    const tous: ProfilVideo[] = [...Object.values(PROFILS_DU_CODE), profilNeutre("podcast")];
    for (const p of tous) {
      for (const r of capacitesEffet(p)) expect(r.permis, `${p.id} ${r.id}`).toBe(false);
    }
  });

  it("toute capacité effet.* inscrite est éteinte et décidée « Allumage Williams (PLAN-EFFETS-V4) »", () => {
    for (const p of Object.values(PROFILS_DU_CODE)) {
      for (const r of capacitesEffet(p)) {
        expect(r.permis, `${p.id} ${r.id}`).toBe(false);
        expect(r.decision, `${p.id} ${r.id}`).toBe(DECISION_EFFETS_V4);
      }
    }
  });
});
