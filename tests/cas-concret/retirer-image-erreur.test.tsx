/** « Retirer l'image » : un refus de l'action s'affiche ; l'écran ne se rafraîchit que si le retrait a réussi. */
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const rafraichir = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: rafraichir }) }));
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const retirer = vi.fn(async (): Promise<{ ok: boolean; message?: string }> => ({ ok: false, message: "Le retrait n'a pas pu se faire." }));
vi.mock("@/components/formats/cas-concret/ecran-fourni/actions", () => ({ poserEcranFourniAction: vi.fn(), retirerEcranFourniAction: () => retirer() }));

import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";
import { EcranFourni } from "@/components/formats/cas-concret/ecran-fourni/EcranFourni";

type El = ReactElement<Record<string, unknown>>;
const etapes = [{ numero: 1, titre: "Étape", fournie: true }];

async function cliquerRetirer() {
  const m = monter(EcranFourni, { casId: "c1", etapes });
  const arbre = m.rendre() as ReactNode;
  const bouton = trouver(arbre, (e) => texteDe(e).includes("Retirer l'image") && typeof e.props.onClick === "function").at(-1) as El;
  (bouton.props.onClick as () => void)();
  await attendre();
  return m.rendre() as ReactNode;
}

describe("Retirer l'image", () => {
  it("refus : le message s'affiche et l'écran n'est pas rafraîchi", async () => {
    rafraichir.mockClear();
    retirer.mockResolvedValueOnce({ ok: false, message: "Le retrait n'a pas pu se faire." });
    const arbre = await cliquerRetirer();
    expect(trouver(arbre, (e) => e.props.role === "alert").map((e) => texteDe(e)).join(" ")).toContain("Le retrait n'a pas pu se faire.");
    expect(rafraichir).not.toHaveBeenCalled();
  });
  it("succès : l'écran se rafraîchit", async () => {
    rafraichir.mockClear();
    retirer.mockResolvedValueOnce({ ok: true });
    await cliquerRetirer();
    expect(rafraichir).toHaveBeenCalledTimes(1);
  });
});
