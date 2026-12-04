/** D1 : le compte visé pour un réseau donné (une seule règle de lecture). */
import { describe, expect, it } from "vitest";
import { compteDuReseau } from "../../src/domaine/plan-editorial/types";

const base = { compteCible: "x:li:page" };

describe("compteDuReseau", () => {
  it("sans comptesParReseau : compteCible pour tous les réseaux", () => {
    expect(compteDuReseau(base, "linkedin")).toBe("x:li:page");
    expect(compteDuReseau(base, "facebook")).toBe("x:li:page");
  });
  it("avec un compte pour Facebook : Facebook le rend, LinkedIn garde compteCible", () => {
    const c = { ...base, comptesParReseau: { facebook: "x:fb:2" } };
    expect(compteDuReseau(c, "facebook")).toBe("x:fb:2");
    expect(compteDuReseau(c, "linkedin")).toBe("x:li:page");
  });
  it("valeur vide ou blanche : compteCible", () => {
    expect(compteDuReseau({ ...base, comptesParReseau: { facebook: "" } }, "facebook")).toBe("x:li:page");
    expect(compteDuReseau({ ...base, comptesParReseau: { facebook: "  " } }, "facebook")).toBe("x:li:page");
  });
});
