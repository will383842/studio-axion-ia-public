/** D7 (relecture) : l'aperçu d'une rapatriée replanifiable offre le champ date/heure ; une rapatriée fixe reste en lecture seule. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer", () => ({ deplacerProgrammationAction: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));

const { ApercuPublication } = await import("@/components/calendrier/ApercuPublication");
const { PHRASE_LECTURE_SEULE_DIFFUSEUR, entreeDepuisPublication } = await import("@/components/calendrier/apercu-reseau");

const MAINTENANT = "2026-12-04T09:00:00Z";
const base = {
  id: "p1", reseau: "linkedin", statut: "programmee", via: "zernio", date: "2026-12-10T08:30:00Z", texte: "Texte",
  etatEnvoi: "envoye", idExterne: "post-1", rapatrieeLe: "2026-12-01T00:00:00Z", cleEnvoi: "a".repeat(64), origineDiffuseur: "studio",
};
const rendu = (sur: Record<string, unknown>) =>
  renderToStaticMarkup(
    <ApercuPublication entree={{ ...entreeDepuisPublication({ ...base, ...sur } as never, MAINTENANT), lienDiffuseur: "https://app.zernio.com/post/1" }} aujourdhui="2026-12-04" onPrecedente={() => {}} onSuivante={() => {}} onFermer={() => {}} onChangerDate={() => {}} onChangerDateHeure={() => {}} />,
  ).replace(/&#x27;/g, "'");

describe("aperçu d'une rapatriée", () => {
  it("replanifiable : champs date et heure présents, phrase de lecture seule absente, lien conservé", () => {
    const h = rendu({});
    expect(h).toContain('id="apercu-date"');
    expect(h).toContain('id="apercu-heure"');
    expect(h).toContain("Enregistrer la date");
    expect(h).not.toContain(PHRASE_LECTURE_SEULE_DIFFUSEUR);
    expect(h).toContain("Ouvrir chez le diffuseur");
  });
  it("créée dans Zernio : lecture seule, pas de champ date", () => {
    const h = rendu({ origineDiffuseur: "zernio" });
    expect(h).toContain(PHRASE_LECTURE_SEULE_DIFFUSEUR);
    expect(h).not.toContain('id="apercu-date"');
  });
});
