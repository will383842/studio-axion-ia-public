/** A-13 : le réglage `facecam.controleCommun` arrive bien jusqu'à la chaîne (services réels branchés, rien n'est appelé). */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let reglages: Record<string, unknown> = {};
vi.mock("@/services/_commun", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  lireParametre: async (cle: string, defaut: unknown) => (cle in reglages ? reglages[cle] : defaut),
}));
import { dependancesChaineParDefaut } from "@/moteurs/montage-facecam/dependances";
import "@/services/facecam-branchements";
import { commandeEssai } from "./aide-chaine";

const deps = () => {
  const c = commandeEssai();
  return dependancesChaineParDefaut({ ...c, entrees: { ...c.entrees, facecamAligneurReel: true } }, { STUDIO_ALIGNEUR_URL: "http://studio-aligneur:4200" })!;
};

beforeEach(() => {
  reglages = {};
});

describe("A-13 · branchement du réglage", () => {
  it("éteint par défaut ; seul `true` allume la chaîne", async () => {
    expect(await deps().controleCommun!()).toBe(false);
    reglages["facecam.controleCommun"] = "oui";
    expect(await deps().controleCommun!()).toBe(false);
    reglages["facecam.controleCommun"] = true;
    expect(await deps().controleCommun!()).toBe(true);
  });
});
