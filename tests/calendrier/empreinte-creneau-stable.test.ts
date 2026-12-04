/**
 * D2 · l'empreinte de validation de l'Usine d'un créneau SANS `comptesParReseau` ne change pas (valeur figée calculée sur master) ;
 * avec le champ, elle change. Données fictives.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { empreinteCreneau } = await import("@/services/porte-validation");

const BASE = {
  id: "cr-empreinte", jourVise: "2026-12-10", heuresParReseau: { linkedin: "2026-12-10T08:00:00Z", facebook: "2026-12-10T09:00:00Z" },
  compteCible: "a:li:profil", videoId: "vid_1", textes: { linkedin: { texte: "Texte", premierCommentaire: "" } }, statut: "valide", decalages: 0,
} as never;

describe("D2 · empreinteCreneau", () => {
  it("sans le champ : la valeur d'avant, à l'octet près", () => {
    expect(empreinteCreneau(BASE)).toBe("b5e5c7fea576db42bd5eeb09b9400d6f0dd324721f9f34c89bb8e66e4f83394c");
  });
  it("avec le champ : l'empreinte change", () => {
    const avec = { ...(BASE as object), comptesParReseau: { facebook: "b:fb:2" } } as never;
    expect(empreinteCreneau(avec)).not.toBe(empreinteCreneau(BASE));
  });
  it("champ absent ou undefined : même empreinte", () => {
    expect(empreinteCreneau({ ...(BASE as object), comptesParReseau: undefined } as never)).toBe(empreinteCreneau(BASE));
  });
});
