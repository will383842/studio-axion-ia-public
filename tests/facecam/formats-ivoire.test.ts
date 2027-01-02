/** CODE-172 · un format ajouté après coup garde les cartes ivoire de la vidéo. Tout est simulé, textes inventés. */
import { describe, expect, it } from "vitest";
import type { Travail } from "@/domaine/types";
import { avancerReexportFacecam, completerAvecDeclinaisons, etatRepriseFormats } from "@/moteurs/montage-facecam/declinaisons";
import { avancerChaine, etatChaineInitial, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { commandeEssai, scenarioComplet, TOURS_MAX } from "./aide-chaine";

async function formatAjoute(entrees: Record<string, unknown>): Promise<string[]> {
  const m = scenarioComplet();
  m.commande = commandeEssai(entrees);
  let etat = etatChaineInitial();
  for (let i = 0; i < TOURS_MAX && !etat.fini && !etat.echec; i++) etat = await avancerChaine(etat, m.commande, m.ctx, m.deps);
  const fabrication = completerAvecDeclinaisons(resultatChaine(m.commande, etat, false), etat);
  const chaine = etatRepriseFormats(JSON.parse(JSON.stringify(fabrication.projetMontage)), ["1:1"])!;
  let travail = { id: "t-2", type: "reexport", etapes: [], creeLe: new Date(0).toISOString(), parametres: { chaine } } as unknown as Travail;
  for (let i = 0; i < TOURS_MAX; i++) {
    const r = await avancerReexportFacecam(travail, m.commande, m.deps, i * 5_000);
    travail = r.travail;
    if (!r.resultat) continue;
    const d = (travail.parametres!.chaine as EtatChaine).declinaisons!;
    return d.habillages!["1:1"]!.cartes.map((cle) => JSON.stringify(d.cartes![cle].demande.parametres));
  }
  throw new Error("format ajouté jamais fini");
}

describe("format ajouté après coup", () => {
  it("vidéo faite en ivoire : ses cartes restent ivoire", async () => {
    const cartes = await formatAjoute({ facecamCartesIvoire: 1 });
    expect(cartes.length).toBeGreaterThan(0);
    for (const c of cartes) expect(c).toContain('"palette":"claire"');
  });

  it("réglage éteint : aucune clé de palette", async () => {
    const cartes = await formatAjoute({});
    expect(cartes.length).toBeGreaterThan(0);
    for (const c of cartes) expect(c).not.toContain("palette");
  });
});
