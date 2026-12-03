/**
 * Z2 : la raison de la pastille orange est AFFICHÉE dans la fiche d'une entrée « à valider » (texte visible, pas un title).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn(async () => ({ ok: false, message: "doublure" })) }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));

const { FicheEntree } = await import("@/components/calendrier/FicheEntree");
const { controlerValidationAuto } = await import("@/domaine/plan-editorial/validation-auto");

const entree = (controleAuto: unknown) =>
  ({ cle: "creneau:c1|pinterest", jour: "2099-01-05", reseau: "pinterest", type: "epingle", etat: "a_valider", heure: "08:30", titre: "Épingle", texte: "Un texte.", controleAuto }) as never;
const lisible = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("Fiche « à valider » : la raison orange est visible", () => {
  it("affiche la phrase issue du contrôle, avec les jetons orange", () => {
    const controle = controlerValidationAuto({ statut: "a_valider", textes: { pinterest: { texte: "Un texte.", premierCommentaire: "" } }, heuresParReseau: { pinterest: "2099-01-05T08:30:00.000Z" } });
    const html = renderToStaticMarkup(<FicheEntree entree={entree(controle)} aujourdhui="2026-11-14" />);
    expect(lisible(html)).toContain("Reste à valider : Visuel absent. Lien de destination absent pour Pinterest.");
    expect(html).toContain("bg-orange-doux");
  });
  it("contrôle réussi ou absent : aucune raison", () => {
    expect(renderToStaticMarkup(<FicheEntree entree={entree({ ok: true })} aujourdhui="2026-11-14" />)).not.toContain("Reste à valider");
    expect(renderToStaticMarkup(<FicheEntree entree={entree(undefined)} aujourdhui="2026-11-14" />)).not.toContain("Reste à valider");
  });
});
