/** TC2 : le volet « Mot à commenter » n'existe que si Facebook ou Instagram est coché (et pas pour une story). Aucun appel réel. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/ajouter", () => ({ ajouterEntree: async () => ({ ok: false, message: "non" }) }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: async () => ({ fichierId: "f" }) }));

const { monter, trouver } = await import("../aides/crochets-factices");
const { AjouterEntree } = await import("@/components/calendrier/AjouterEntree");
beforeEach(() => { monter(() => null, {}).rendre(); });

const guides = [{ code: "guide-a", type: "guide" as const, titre: "Guide A", actif: true, test: false }];
const props = { jour: "2026-12-10", compteCible: "compte-studio", guides };
const volet = (reseau: "linkedin" | "tiktok" | "facebook" | "instagram") => trouver(monter(AjouterEntree, { ...props, reseau }).rendre(), (e) => e.props["data-volet"] === "mot");

describe("formulaire d'ajout : volet « Mot à commenter »", () => {
  it("visible avec Facebook ou Instagram", () => {
    expect(volet("facebook")).toHaveLength(1);
    expect(volet("instagram")).toHaveLength(1);
  });
  it("absent avec LinkedIn ou TikTok", () => {
    expect(volet("linkedin")).toHaveLength(0);
    expect(volet("tiktok")).toHaveLength(0);
  });
  it("le volet porte un champ « mot » et la liste des guides", () => {
    const m = monter(AjouterEntree, { ...props, reseau: "facebook" as const });
    const arbre = m.rendre();
    expect(trouver(arbre, (e) => e.type === "input" && e.props.name === "mot-commentaire")).toHaveLength(1);
    const liste = trouver(arbre, (e) => typeof e.type === "function" && e.type.name === "ChoixCibleMot");
    expect(liste).toHaveLength(1);
    expect(liste[0]!.props.catalogue).toEqual(guides);
  });
});
