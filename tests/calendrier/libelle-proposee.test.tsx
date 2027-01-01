/** Une entrée « proposée » se lit « Proposée » (jamais « Idée de l'IA ») sur la carte, son nom accessible et la légende. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteEntreeCalendrier, type EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { LegendeCalendrier } from "@/components/calendrier/LegendeCalendrier";
import { LIBELLES_ENVOI } from "@/components/calendrier/apercu-reseau";

const base: EntreeCarte = { cle: "propose:c1:linkedin", jour: "2026-11-10", reseau: "linkedin", type: "texte", etat: "idee", heure: "09:00", titre: "Exemple" } as EntreeCarte;

describe("libellé « Proposée »", () => {
  it("la carte et son nom accessible disent Proposée", () => {
    const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={base} libellesEtat={LIBELLES_ENVOI} avecTitre />);
    expect(html).toContain("Proposée");
    expect(html).not.toContain("Idée de l");
  });
  it("une vraie idée (hors proposée) garde son libellé", () => {
    const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={{ ...base, cle: "creneau:x" }} avecTitre />);
    expect(html).toContain("Idée de l");
  });
  it("la légende nomme Proposée", () => {
    expect(renderToStaticMarkup(<LegendeCalendrier />)).toContain("Proposée");
  });
});
