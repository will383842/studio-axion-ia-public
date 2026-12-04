/**
 * D2 · l'empreinte de validation de l'Usine d'un créneau SANS `comptesParReseau` ne change pas (valeur figée calculée sur master) ;
 * avec le champ, elle change. TC2 : idem pour `motsParReseau`. Données fictives.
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

const BASE_TC2 = { id: "cmd-x", jourVise: "2026-12-03", heuresParReseau: { facebook: "2026-12-03T08:00:00.000Z" }, compteCible: "compte-studio", videoId: "v1", textes: { facebook: { texte: "Un texte", premierCommentaire: "" } }, statut: "propose", decalages: 0 } as never;

describe("TC2 · empreinteCreneau", () => {
  it("sans motsParReseau : empreinte identique à celle de master", () => {
    expect(empreinteCreneau(BASE_TC2)).toBe("976755725b0879ebd33b3da5988797767970f52e7b15033acf2a71c34596d9dc");
    expect(empreinteCreneau({ ...(BASE_TC2 as object), motsParReseau: undefined } as never)).toBe(empreinteCreneau(BASE_TC2));
  });
  it("avec motsParReseau : l'empreinte change (le mot fait partie de ce que l'Usine a vu)", () => {
    const avec = { ...(BASE_TC2 as object), motsParReseau: { facebook: { mot: "GUIDE", guideId: "guide-a" } } } as never;
    expect(empreinteCreneau(avec)).not.toBe(empreinteCreneau(BASE_TC2));
  });
});
