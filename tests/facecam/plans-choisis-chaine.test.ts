/** D-24b : les plans demandés à la main sont rejoués par la chaîne ; sans choix, rien ne change. Tout simulé. */
import { describe, expect, it } from "vitest";
import { partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { commandeEssai, passerCommande, scenarioNu, type Scenario } from "./aide-chaine";

const avec = (plansChoisis: unknown[]): Scenario => () => ({ ...scenarioNu(), commande: commandeEssai({ facecamMonteur: { plansChoisis } }) });

describe("D-24b · la chaîne lit les plans choisis", () => {
  it("un plan demandé est appliqué ; aucun choix : les plans d'avant", async () => {
    const { etat: nu } = await passerCommande(scenarioNu);
    const i = nu.plans!.findIndex((p) => p.priseFinSec - p.priseDebutSec > 0.5);
    const vise = nu.plans![i]!;
    const plan = vise.taille === 100 ? "serre" : "large";
    const { etat } = await passerCommande(avec([{ priseDebutSec: vise.priseDebutSec, priseFinSec: vise.priseFinSec, plan }]));
    expect(etat.plans![i]!.taille).toBe(plan === "serre" ? 115 : 100);
    expect((await passerCommande(avec([]))).etat.plans).toEqual(nu.plans);
  });

  it("signature : un choix refait les plans ; sans choix, signature identique", () => {
    const nu = signatureMontage({});
    expect(signatureMontage({ facecamMonteur: { plansChoisis: [] } })).toEqual(nu);
    const choisi = signatureMontage({ facecamMonteur: { plansChoisis: [{ priseDebutSec: 1, priseFinSec: 3, plan: "large" }] } });
    expect(partiesARefaire(nu, choisi).has("plans")).toBe(true);
    expect(partiesARefaire(nu, choisi).has("son")).toBe(false);
  });
});
