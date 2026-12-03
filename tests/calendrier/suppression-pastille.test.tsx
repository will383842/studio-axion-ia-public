/** Suite Z3 · une `erreur` de suppression renseignée allume la pastille orange et la phrase ; sans erreur, rien. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApercuPublication } from "@/components/calendrier/ApercuPublication";
import { CarteEntreeCalendrier } from "@/components/calendrier/CarteEntreeCalendrier";
import { PHRASE_SUPPRESSION_NON_ABOUTIE, entreeDepuisPublication, erreurSuppressionDe, type PublicationApercu } from "@/components/calendrier/apercu-reseau";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("server-only", () => ({}));

const pub = (o: Partial<PublicationApercu> = {}): PublicationApercu => ({ id: "p1", reseau: "instagram", statut: "programmee", via: "zernio", date: "2026-12-10T08:00:00.000Z", texte: "Texte fictif.", etatEnvoi: "envoye", idExterne: "ext1", ...o });
const carte = (p: PublicationApercu) => renderToStaticMarkup(createElement(CarteEntreeCalendrier, { entree: entreeDepuisPublication(p), libellesEtat: {} }));

const panneau = (p: PublicationApercu) =>
  renderToStaticMarkup(createElement(ApercuPublication, { entree: entreeDepuisPublication(p), aujourdhui: "2026-12-01", onPrecedente: () => {}, onSuivante: () => {}, onFermer: () => {}, onChangerDate: () => {} }));

describe("suppression refusée : pastille orange", () => {
  it("erreur renseignée : l'entrée porte le signal, la carte montre la pastille orange", () => {
    const p = pub({ erreur: "Refusé par le diffuseur" });
    expect(entreeDepuisPublication(p).erreurSuppression).toBe(true);
    expect(carte(p)).toContain("Pas d&#x27;accord avec le diffuseur");
  });
  it("le panneau montre la phrase quand l'erreur est renseignée", () => {
    expect(panneau(pub({ erreur: "Refusé" }))).toContain("La suppression n&#x27;a pas abouti chez le diffuseur : réessaie ou vérifie.");
  });
  it("sans erreur (ou vide) : rien", () => {
    for (const erreur of [undefined, "", "   "]) {
      const p = pub({ erreur });
      expect(entreeDepuisPublication(p).erreurSuppression).toBeUndefined();
      expect(carte(p)).not.toContain("Pas d&#x27;accord");
      expect(panneau(p)).not.toContain("La suppression n&#x27;a pas abouti");
    }
  });
  it("publication retirée : pas de signal", () => {
    expect(erreurSuppressionDe({ erreur: "x", retireeLe: "2026-12-01" })).toBeUndefined();
  });
  it("la phrase simple est celle attendue", () => {
    expect(PHRASE_SUPPRESSION_NON_ABOUTIE).toBe("La suppression n'a pas abouti chez le diffuseur : réessaie ou vérifie.");
  });
});
