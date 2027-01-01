/** D11 : le formulaire d'ajout propose 6 types ; « Épingle » coche Pinterest seul. Aucun appel réel. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/ajouter", () => ({ ajouterEntree: async () => ({ ok: false, message: "non" }) }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: async () => ({ fichierId: "f" }) }));

const { monter, trouver, texteDe } = await import("../aides/crochets-factices");
const { AjouterEntree } = await import("@/components/calendrier/AjouterEntree");
beforeEach(() => { monter(() => null, {}).rendre(); });

const props = { jour: "2026-12-10", compteCible: "compte-studio", reseau: "linkedin" as const, comptesReseau: { pinterest: { choix: [{ id: "pin:1", nom: "Axion" }] } } };
const radios = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.type === "input" && e.props.name === "type");
const cochesDe = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => typeof e.type === "function" && e.type.name === "ChoixReseauxImport")[0]!.props.reseaux;

describe("formulaire d'ajout : les 6 types", () => {
  it("Vidéo, Carrousel, Infographie, Infographie animée, Image, Épingle", () => {
    const m = monter(AjouterEntree, props);
    expect(radios(m).map((r) => r.props.value)).toEqual(["video", "carrousel", "infographie", "infographie-animee", "image", "epingle"]);
    const libelles = trouver(m.rendre(), (e) => e.type === "label" && trouver(e, (x) => x.props.name === "type").length > 0).map((l) => texteDe(l).trim());
    expect(libelles).toEqual(expect.arrayContaining(["Infographie animée", "Épingle"]));
  });
  it("Épingle : Pinterest seul est coché (LinkedIn se décoche)", () => {
    const m = monter(AjouterEntree, props);
    expect(cochesDe(m)).toEqual(["linkedin"]);
    (radios(m).find((r) => r.props.value === "epingle")!.props.onChange as () => void)();
    expect(cochesDe(m)).toEqual(["pinterest"]);
  });
});
