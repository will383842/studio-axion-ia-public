/** Une story en brouillon n'est promue (programmée) que si l'interrupteur des stories est allumé AU MOMENT de la promotion. */
import { describe, expect, it } from "vitest";
import { creerFauxClientZernio, postExemple } from "./aides/faux-zernio";

const D = { postId: "exemple-post-1", cleJournal: "studio-exemple", dateJournal: "2026-11-09T10:00:00Z" };
const story = () => postExemple({ platforms: [{ platform: "instagram", accountId: "exemple-compte-1", status: "pending", platformSpecificData: { contentType: "story" } }] });
const puts = (faux: { appels: { methode?: string; method?: string }[] }) => faux.appels.filter((a) => (a.methode ?? a.method) === "PUT");

describe("promotion d'une story : interrupteur relu", () => {
  for (const [nom, opt] of [
    ["éteint", { storiesActives: async () => false }],
    ["illisible", { storiesActives: async () => { throw new Error("lecture"); } }],
    ["non branché", {}],
  ] as const) {
    it(`${nom} : refus, aucun PUT`, async () => {
      const { client, faux } = creerFauxClientZernio(() => ({ statut: 200, corps: { post: story() } }), { ...opt });
      const r = await client.promouvoir(D);
      expect(r.etat).toBe("refuse");
      expect(puts(faux)).toHaveLength(0);
    });
  }
  it("un post ordinaire n'est pas concerné par l'interrupteur", async () => {
    const { client, faux } = creerFauxClientZernio(() => ({ statut: 200, corps: { post: postExemple() } }), { storiesActives: async () => false });
    await client.promouvoir(D);
    expect(puts(faux).length).toBeGreaterThan(0);
  });
  it("allumé : la story est promue", async () => {
    const { client, faux } = creerFauxClientZernio(() => ({ statut: 200, corps: { post: story() } }), { storiesActives: async () => true });
    await client.promouvoir(D);
    expect(puts(faux).length).toBeGreaterThan(0);
  });
});
