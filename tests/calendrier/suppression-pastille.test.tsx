/** Suite Z3 · une `erreur` de suppression renseignée allume la pastille orange et la phrase ; sans erreur, rien. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApercuPublication } from "@/components/calendrier/ApercuPublication";
import { CarteEntreeCalendrier } from "@/components/calendrier/CarteEntreeCalendrier";
import { PHRASES_SUPPRESSION } from "@/domaine/phrases-suppression";
import { PHRASE_SUPPRESSION_NON_ABOUTIE, entreeDepuisPublication, erreurSuppressionDe, type PublicationApercu } from "@/components/calendrier/apercu-reseau";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("server-only", () => ({}));

const pub = (o: Partial<PublicationApercu> = {}): PublicationApercu => ({ id: "p1", reseau: "instagram", statut: "programmee", via: "zernio", date: "2026-12-10T08:00:00.000Z", texte: "Texte fictif.", etatEnvoi: "envoye", idExterne: "ext1", ...o });
const carte = (p: PublicationApercu) => renderToStaticMarkup(createElement(CarteEntreeCalendrier, { entree: entreeDepuisPublication(p), libellesEtat: {} }));

const panneau = (p: PublicationApercu) =>
  renderToStaticMarkup(createElement(ApercuPublication, { entree: entreeDepuisPublication(p), aujourdhui: "2026-12-01", onPrecedente: () => {}, onSuivante: () => {}, onFermer: () => {}, onChangerDate: () => {} }));

const PHRASES_POSEES = [
  PHRASES_SUPPRESSION.sansReponse,
  PHRASES_SUPPRESSION.envoiCoupe,
  PHRASES_SUPPRESSION.desaccord,
  PHRASES_SUPPRESSION.refuse("quota atteint"),
];
const AUTRES_ERREURS = [
  "L'outil de publication n'a rien reçu : la publication n'est pas partie.",
  "Refusé par le diffuseur",
  "Réponse illisible du diffuseur",
];

describe("suppression refusée : pastille orange", () => {
  it.each(PHRASES_POSEES)("phrase de suppression « %s » : signal, pastille et phrase du panneau", (erreur) => {
    const p = pub({ erreur });
    expect(entreeDepuisPublication(p).erreurSuppression).toBe(true);
    expect(carte(p)).toContain("Pas d&#x27;accord avec le diffuseur");
    expect(panneau(p)).toContain("La suppression n&#x27;a pas abouti chez le diffuseur : réessaie ou vérifie.");
  });
  it.each(AUTRES_ERREURS)("échec d'envoi « %s » (statut echec) : pas de pastille", (erreur) => {
    const p = pub({ statut: "echec", etatEnvoi: undefined, idExterne: undefined, erreur });
    expect(entreeDepuisPublication(p).erreurSuppression).toBeUndefined();
    expect(carte(p)).not.toContain("Pas d&#x27;accord");
    expect(panneau(p)).not.toContain("La suppression n&#x27;a pas abouti");
  });
  it.each(AUTRES_ERREURS)("envoi refusé « %s » (etatEnvoi refuse) : pas de pastille", (erreur) => {
    const p = pub({ etatEnvoi: "refuse", erreur });
    expect(entreeDepuisPublication(p).erreurSuppression).toBeUndefined();
    expect(carte(p)).not.toContain("Pas d&#x27;accord");
    expect(panneau(p)).not.toContain("La suppression n&#x27;a pas abouti");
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
    expect(erreurSuppressionDe({ erreur: PHRASES_SUPPRESSION.sansReponse, retireeLe: "2026-12-01" })).toBeUndefined();
  });
  it("la phrase simple est celle attendue", () => {
    expect(PHRASE_SUPPRESSION_NON_ABOUTIE).toBe("La suppression n'a pas abouti chez le diffuseur : réessaie ou vérifie.");
  });
});
