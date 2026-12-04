/** ST-5 : `comptesParReseau` donne les comptes de TOUS les réseaux (LinkedIn, Facebook, Pinterest). Lecture seule. */
import { beforeEach, describe, expect, it, vi } from "vitest";

let lecture: () => unknown = () => null;
vi.mock("@/services/comptes-envoi-zernio", async (o) => ({ ...(await o<typeof import("@/services/comptes-envoi-zernio")>()), canauxZernioEnregistres: async () => lecture() }));
import { comptesParReseau } from "@/app/(studio)/calendrier/charger-comptes";

const canal = (id: string, service: string, nom = id, deconnecte = false) => ({ id, organisationId: "o", nom, service, deconnecte });
beforeEach(() => { lecture = () => null; });

describe("comptesParReseau", () => {
  it("2 comptes LinkedIn, 2 pages Facebook, 1 tableau Pinterest", async () => {
    lecture = async () => ({ lusLe: "x", canaux: [canal("li-1", "linkedin", "Axion IA"), canal("li-2", "linkedin", "Prénom Test"), canal("zernio:fb:111", "facebook", "A"), canal("zernio:fb:222", "facebook", "B"), canal("pin:1", "pinterest")] });
    const r = await comptesParReseau(["linkedin", "facebook", "pinterest", "tiktok"]);
    expect(r.linkedin?.choix?.map((c) => c.id)).toEqual(["li-1", "li-2"]);
    expect(r.facebook?.choix).toHaveLength(2);
    expect(r.pinterest?.choix).toHaveLength(1);
    expect(r.tiktok).toBeUndefined();
  });
  it("un seul compte LinkedIn : rien à choisir ; déconnecté : ignoré ; panne : objet vide", async () => {
    lecture = async () => ({ lusLe: "x", canaux: [canal("li-1", "linkedin"), canal("li-2", "linkedin", "x", true)] });
    expect((await comptesParReseau(["linkedin"])).linkedin).toBeUndefined();
    lecture = async () => { throw new Error("panne"); };
    expect(await comptesParReseau(["linkedin"])).toEqual({});
  });
});
