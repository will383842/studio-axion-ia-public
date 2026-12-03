/** T11 PR3 : pastille « Guide prêt / À revoir / En préparation » (rendu serveur, jsdom absent). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PastilleGuide } from "@/components/mots/PastilleGuide";
import { calculerPastille, lienPdf, raisonLisible } from "@/domaine/guides-pdf/pastille-guide";

const rendre = (p: Parameters<typeof PastilleGuide>[0]["pastille"]) => renderToStaticMarkup(createElement(PastilleGuide, { pastille: p }));
const alerte = { version: 2, empreinte: "e", etat: "alerte" as const, raisons: ["[relecture-ia] Ton trop familier.", "[prix] Un montant est cité."], relueLe: "t" };

describe("pastille du guide", () => {
  it("vert : « Guide prêt » avec lien vers le PDF", () => {
    const p = calculerPastille({ derniere: { version: 1, statut: "Validé" }, fabrique: { version: 1, cheminPdf: "guides-reseau/gde-abc/v1.pdf" }, relecture: null }, "https://exemple.test/pdf/");
    expect(p).toEqual({ etat: "pret", libelle: "Guide prêt", lien: "https://exemple.test/pdf/guides-reseau/gde-abc/v1.pdf" });
    const html = rendre(p);
    expect(html).toContain("Guide prêt");
    expect(html).toContain('href="https://exemple.test/pdf/guides-reseau/gde-abc/v1.pdf"');
  });
  it("vert sans base publique : pas de lien inventé", () => {
    const p = calculerPastille({ derniere: { version: 1, statut: "Validé" }, fabrique: { version: 1, cheminPdf: "guides-reseau/gde-abc/v1.pdf" }, relecture: null });
    expect(rendre(p)).not.toContain("href");
    expect(lienPdf("http://pas-https.test", "a.pdf")).toBeNull();
  });
  it("orange : « À revoir » avec les raisons en français simple", () => {
    const p = calculerPastille({ derniere: { version: 2, statut: "À valider" }, fabrique: null, relecture: alerte });
    const html = rendre(p);
    expect(html).toContain("À revoir");
    expect(html).toContain("La relecture signale : Ton trop familier.");
    expect(html).not.toContain("[relecture-ia]");
    expect(raisonLisible("Réponse du relecteur IA illisible.")).toBe("Réponse du relecteur IA illisible.");
  });
  it("une alerte d'une ancienne version ne bloque pas la nouvelle : neutre", () => {
    expect(calculerPastille({ derniere: { version: 3, statut: "À valider" }, fabrique: null, relecture: alerte }).etat).toBe("preparation");
  });
  it("neutre : « En préparation » (texte présent, pas seulement la couleur)", () => {
    const html = rendre(calculerPastille({ derniere: null, fabrique: null, relecture: null }));
    expect(html).toContain("En préparation");
    expect(html).toContain('aria-hidden="true"');
  });
});
