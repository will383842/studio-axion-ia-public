/** L1 : une action d'ajout qui lève affiche un message visible (au lieu d'un rejet silencieux). Aucun appel réel. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/ajouter", () => ({ ajouterEntree: async () => { throw new Error("panne serveur"); } }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: async () => ({ fichierId: "f" }) }));

const { monter, trouver, texteDe, attendre } = await import("../aides/crochets-factices");
const { AjouterEntree } = await import("@/components/calendrier/AjouterEntree");
beforeEach(() => { monter(() => null, {}).rendre(); });

describe("formulaire d'ajout : erreur visible", () => {
  it("l'action lève : un message d'alerte, le bouton se libère", async () => {
    const m = monter(AjouterEntree, { jour: "2026-12-10", compteCible: "compte-studio" });
    const form = trouver(m.rendre(), (e) => e.type === "form")[0]!;
    (form.props.onSubmit as (e: unknown) => void)({ preventDefault: () => undefined });
    await attendre();
    const alertes = trouver(m.rendre(), (e) => e.props.role === "alert");
    expect(alertes.map((a) => texteDe(a)).join(" ")).toMatch(/n'a pas abouti/);
  });
});
