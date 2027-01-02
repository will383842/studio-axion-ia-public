/** Fiche X-36 (étape 5) : « ajoute le mot … à ma liste », compris sans Claude. PUR. */
import { describe, expect, it } from "vitest";
import { ordreMot } from "@/moteurs/montage-facecam/monteur/ordres-mots";

describe("ordreMot", () => {
  it.each([
    ["ajoute le mot Zorblex à ma liste", "ajouter", "Zorblex"],
    ["Ajoute « Zorblex Pro » à ma liste.", "ajouter", "Zorblex Pro"],
    ["retire le mot Zorblex de ma liste", "retirer", "Zorblex"],
    ["enlève Zorblex de mes mots", "retirer", "Zorblex"],
  ])("« %s »", (demande, geste, mot) => {
    expect(ordreMot(demande)).toEqual({ geste, mot });
  });

  it.each(["ajoute une carte à 0:20", "retire le mot Zorblex", "ajoute le mot Zorblex à ma liste et coupe la fin", "ajoute le mot Zorblex à ma liste ?", "ajoute une liste"])("« %s » : pas pour nous", (demande) => {
    expect(ordreMot(demande)).toBeNull();
  });
});
