/** T11 PR3 : pastille « Guide prêt / À revoir / En préparation » (domaine). */
import { describe, expect, it } from "vitest";
import { calculerPastille, lienPdf, raisonLisible } from "@/domaine/guides-pdf/pastille-guide";

const alerte = { version: 2, empreinte: "e", etat: "alerte" as const, raisons: ["[relecture-ia] Ton trop familier.", "[prix] Un montant est cité."], relueLe: "t" };

describe("pastille du guide", () => {
  it("vert : « Guide prêt » avec lien vers le PDF", () => {
    const p = calculerPastille({ derniere: { version: 1, statut: "Validé" }, fabrique: { version: 1, cheminPdf: "guides-reseau/gde-abc/v1.pdf" }, relecture: null }, "https://exemple.test/pdf/");
    expect(p).toEqual({ etat: "pret", libelle: "Guide prêt", lien: "https://exemple.test/pdf/guides-reseau/gde-abc/v1.pdf" });
  });
  it("vert sans base publique : pas de lien inventé", () => {
    const p = calculerPastille({ derniere: { version: 1, statut: "Validé" }, fabrique: { version: 1, cheminPdf: "guides-reseau/gde-abc/v1.pdf" }, relecture: null });
    expect(p).toEqual({ etat: "pret", libelle: "Guide prêt", lien: null });
    expect(lienPdf("http://pas-https.test", "a.pdf")).toBeNull();
  });
  it("orange : « À revoir » avec les raisons en français simple", () => {
    const p = calculerPastille({ derniere: { version: 2, statut: "À valider" }, fabrique: null, relecture: alerte });
    expect(p.libelle).toBe("À revoir");
    expect(JSON.stringify(p)).toContain("La relecture signale : Ton trop familier.");
    expect(JSON.stringify(p)).not.toContain("[relecture-ia]");
    expect(raisonLisible("Réponse du relecteur IA illisible.")).toBe("Réponse du relecteur IA illisible.");
  });
  it("une alerte d'une ancienne version ne bloque pas la nouvelle : neutre", () => {
    expect(calculerPastille({ derniere: { version: 3, statut: "À valider" }, fabrique: null, relecture: alerte }).etat).toBe("preparation");
  });
  it("neutre : « En préparation » (texte présent, pas seulement la couleur)", () => {
    expect(calculerPastille({ derniere: null, fabrique: null, relecture: null }).libelle).toBe("En préparation");
  });
});
