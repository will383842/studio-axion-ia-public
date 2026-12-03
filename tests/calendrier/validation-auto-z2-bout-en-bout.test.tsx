/**
 * Z2 : de bout en bout, SANS injecter `controleAuto` : publication « à valider » → constructeur de l'aperçu → fiche.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn(async () => ({ ok: false, message: "doublure" })) }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));

const { FicheEntree } = await import("@/components/calendrier/FicheEntree");
const { entreeDepuisPublication } = await import("@/components/calendrier/apercu-reseau");

const publication = (texte: string, statut = "a_valider") => ({ id: "p1", reseau: "instagram", statut, via: "zernio", date: "2099-01-05T08:30:00.000Z", texte, visuelId: "v1" });
const rendre = (texte: string, statut?: string) =>
  renderToStaticMarkup(<FicheEntree entree={entreeDepuisPublication(publication(texte, statut)) as never} aujourdhui="2026-11-14" />).replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("Fiche « à valider » alimentée par le constructeur de l'aperçu", () => {
  it("légende vide : la phrase orange apparaît", () => {
    expect(rendre("")).toContain("Reste à valider : Texte du réseau Instagram absent.");
  });
  it("« Lorem ipsum » : la phrase orange apparaît", () => {
    expect(rendre("Lorem ipsum dolor")).toContain("Reste à valider : Texte du réseau Instagram : c'est encore un texte d'exemple.");
  });
  it("légende correcte : aucune phrase orange", () => {
    expect(rendre("Une belle légende, prête à partir.")).not.toContain("Reste à valider");
  });
  it("hors « à valider » : aucune phrase orange, même légende vide", () => {
    expect(rendre("", "programmee")).not.toContain("Reste à valider");
  });
});
