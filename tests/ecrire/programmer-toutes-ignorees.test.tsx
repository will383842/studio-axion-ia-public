/**
 * V1-I : la feuille « Programmer » dit TOUTES les versions ignorées (pas seulement la première),
 * et le compte de chaque version programmée.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

import { detailProgrammees, phrasesIgnorees } from "@/components/generateur/FicheSujet";

describe("V1-I · retours de « Programmer »", () => {
  it("une phrase par version ignorée, dans l'ordre", () => {
    const phrases = phrasesIgnorees([
      { code: "0042-AV-IG", reseau: "instagram", message: "Il reste 1 vérification." },
      { code: "0042-AV-LI", reseau: "linkedin", message: "Choisissez le compte." },
      { code: "0042-AV-FB", reseau: "facebook", message: "Trop long." },
    ]);
    expect(phrases).toEqual(["0042-AV-IG : Il reste 1 vérification.", "0042-AV-LI : Choisissez le compte.", "0042-AV-FB : Trop long."]);
  });

  it("aucune ignorée : rien", () => {
    expect(phrasesIgnorees([])).toEqual([]);
  });

  it("le compte de chaque version programmée est dit ; sans compte, rien n'est inventé", () => {
    const d = detailProgrammees([
      { code: "0042-AV-LI", reseau: "linkedin", date: "x", publicationId: "p1", compte: "Compte B" },
      { code: "0042-AV-TT", reseau: "tiktok", date: "x", publicationId: "p2" },
    ]);
    expect(d).toContain("0042-AV-LI");
    expect(d).toContain("Compte B");
    expect(d).not.toContain("0042-AV-TT");
  });
});
