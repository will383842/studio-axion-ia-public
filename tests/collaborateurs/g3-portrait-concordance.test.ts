import { describe, expect, it } from "vitest";
import * as src from "@/domaine/collaborateurs/portrait";
import * as rendu from "../../studio-rendu/compositions/commune/portrait-collaborateur/plan";

describe("G3 · les deux copies des règles du portrait concordent", () => {
  it("version, dimensions, rôle, ratio, propriétés", () => {
    expect(src.VERSION_PORTRAIT_COLLABORATEUR).toBe(rendu.VERSION_PORTRAIT_COLLABORATEUR);
    expect(src.DIMENSIONS_PORTRAIT).toEqual(rendu.DIMENSIONS_PORTRAIT);
    for (const g of ["f", "m", "n"] as const) expect(src.libelleRolePortrait(g)).toBe(rendu.libelleRolePortrait(g));
    for (const r of ["instagram", "linkedin", "facebook"]) expect(src.ratioPourReseau(r)).toBe(rendu.ratioPourReseau(r));
    const e = { prenom: " Prénom-test ", genre: "m" as const, lieu: "en Isère", photo: "x", ratio: "4:5" as const };
    expect(src.proprietesPortrait(e)).toEqual(rendu.proprietesPortrait(e));
  });
});
