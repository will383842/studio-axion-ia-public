/**
 * Le garde « Instagram part tout seul » (controlerTexteSelonRegles, #2002) est propre à Instagram :
 * un « à la main » enregistré pour LinkedIn ou Facebook garde son message (ces réseaux restent « à confirmer »).
 */
import { describe, expect, it } from "vitest";
import { controlerTexteSelonRegles, normaliserReglagesCadence } from "@/domaine/cadence/reglages";

const alaMain = (reseau: "instagram" | "linkedin" | "facebook") => normaliserReglagesCadence({ regles: { [reseau]: { premierCommentaire: { valeur: "a-la-main" } } } });
const MESSAGE = /ne part pas tout seul/;

describe("garde du premier commentaire propre à Instagram", () => {
  it("LinkedIn et Facebook : « à la main » + commentaire saisi => le message reste affiché", () => {
    for (const reseau of ["linkedin", "facebook"] as const) {
      const r = alaMain(reseau);
      expect(r.regles[reseau].premierCommentaire.valeur).toBe("a-la-main");
      const msgs = controlerTexteSelonRegles(r, reseau, { texte: "ok", premierCommentaire: "Et vous ?" });
      expect(msgs).toHaveLength(1);
      expect(msgs[0]).toMatch(MESSAGE);
    }
  });
  it("LinkedIn et Facebook : sans commentaire saisi, aucun message", () => {
    for (const reseau of ["linkedin", "facebook"] as const) {
      expect(controlerTexteSelonRegles(alaMain(reseau), reseau, { texte: "ok" })).toEqual([]);
    }
  });
  it("Instagram : le même « à la main » ne produit plus le message (contraste)", () => {
    expect(controlerTexteSelonRegles(alaMain("instagram"), "instagram", { texte: "ok", premierCommentaire: "Et vous ?" })).toEqual([]);
  });
});
