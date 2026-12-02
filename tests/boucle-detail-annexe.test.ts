import { describe, expect, it } from "vitest";
import { detailErreurAnnexe } from "@/services/boucle";

describe("detailErreurAnnexe", () => {
  it("garde le message, coupé à 300 caractères", () => {
    const d = detailErreurAnnexe(new Error("cause précise " + "x".repeat(500)));
    expect(d).toContain("cause précise");
    expect(d).toContain("x".repeat(280));
    expect(d).not.toContain("x".repeat(300));
  });
  it("masque les secrets", () => {
    const d = detailErreurAnnexe(new Error("GET https://api.z.io/v1?key=ABC123SECRET et Bearer tok_987 et token: zzz"));
    expect(d).not.toContain("ABC123SECRET");
    expect(d).not.toContain("tok_987");
    expect(d).not.toContain("zzz");
    expect(d).toContain("***");
  });
  it("ne casse pas sur une valeur non-Error", () => {
    expect(detailErreurAnnexe("x")).toBe("erreur");
  });
});
