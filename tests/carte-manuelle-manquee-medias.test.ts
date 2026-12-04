/** Le branchement de l'horloge : `entreesAvecMedias` pose « manquee » sur une ligne locale passée. Données fictives. */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/services/_commun", () => ({
  depots: () => ({ visuels: { obtenir: async () => undefined }, videos: { obtenir: async () => undefined }, creneauxEditoriaux: { lister: async () => [] } }),
  fournisseur: async () => ({ urlLecture: async () => "" }),
  lireParametre: async () => undefined,
}));

const { entreesAvecMedias } = await import("@/app/(studio)/calendrier/charger-medias");

const A = (o: object = {}) => ({ id: "pub_envoi:vis_1:instagram:v0", reseau: "instagram", visuelId: "vis_1", via: "manuel", statut: "programmee", date: "2026-11-30T11:30:00.000Z", texte: "Texte fictif", ...o });

describe("entreesAvecMedias", () => {
  it("ligne locale passée : manquee ; future : programme", async () => {
    const [passee, future] = await entreesAvecMedias([A(), A({ id: "pub_envoi:vis_1:instagram:v1", date: "2026-12-09T11:30:00.000Z" })] as never, new Date("2026-12-02T09:00:00.000Z"));
    expect(passee.etat).toBe("manquee");
    expect(future.etat).toBe("programme");
  });
});
