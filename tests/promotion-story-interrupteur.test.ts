/** Une story en brouillon n'est jamais programmée quand zernio.stories est éteint ou illisible : contrôle chez les appelants. */
import { describe, expect, it } from "vitest";
import { postEstStory, storiesAllumees } from "@/services/garde-story-promotion";
import { promouvoirBrouillons } from "@/services/import-buffer/promotion";
import { creerFauxClientZernio, postExemple } from "./zernio/aides/faux-zernio";

const story = () => postExemple({ platforms: [{ platform: "instagram", accountId: "exemple-compte-1", status: "pending", platformSpecificData: { contentType: "story" } }] });

describe("garde story", () => {
  it("reconnaît une story", () => {
    expect(postEstStory(story())).toBe(true);
    expect(postEstStory(postExemple())).toBe(false);
  });
  it("seul true exact allume", async () => {
    expect(await storiesAllumees()).toBe(false);
    expect(await storiesAllumees(() => false)).toBe(false);
    expect(await storiesAllumees(() => "true" as unknown as boolean)).toBe(false);
    expect(await storiesAllumees(() => { throw new Error("lecture"); })).toBe(false);
    expect(await storiesAllumees(async () => true)).toBe(true);
  });
  it("import Buffer : story refusée sans interrupteur, aucun PUT", async () => {
    const { client, faux } = creerFauxClientZernio(() => ({ statut: 200, corps: { post: story() } }));
    const promus: string[] = [];
    const r = await promouvoirBrouillons({ client, postsBuffer: [], aBlanc: false, maintenant: () => Date.now(), journaliser: (l) => { promus.push(String(l.etat)); } });
    expect(JSON.stringify(faux.appels.filter((a) => ((a as { methode?: string; method?: string }).methode ?? (a as { method?: string }).method) === "PUT"))).toBe("[]");
    expect(r).toBeDefined();
  });
});
