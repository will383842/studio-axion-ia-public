/** P1 : les comptes (tableaux) Pinterest du formulaire « Ajouter ce jour-là ». Lecture seule, aucun appel réel. */
import { beforeEach, describe, expect, it, vi } from "vitest";

let lecture: () => unknown = () => null;
vi.mock("@/services/comptes-envoi-zernio", async (o) => ({ ...(await o<typeof import("@/services/comptes-envoi-zernio")>()), canauxZernioEnregistres: async () => lecture() }));

import { comptesReseauAjout } from "@/app/(studio)/calendrier/charger-comptes";

const canal = (id: string, service: string, deconnecte = false) => ({ id, organisationId: "o", nom: id, service, deconnecte });
beforeEach(() => { lecture = () => null; });

describe("comptesReseauAjout (P1)", () => {
  it("deux tableaux Pinterest reliés : deux choix", async () => {
    lecture = async () => ({ lusLe: "x", canaux: [canal("pin:1", "pinterest"), canal("pin:2", "pinterest"), canal("lk-1", "linkedin")] });
    const r = await comptesReseauAjout(["pinterest", "linkedin"]);
    expect(r.pinterest?.choix).toHaveLength(2);
  });
  it("un tableau déconnecté ne compte pas", async () => {
    lecture = async () => ({ lusLe: "x", canaux: [canal("pin:1", "pinterest"), canal("pin:2", "pinterest", true)] });
    expect((await comptesReseauAjout(["pinterest"])).pinterest?.choix?.map((c) => c.id)).toEqual(["pin:1"]);
  });
  it("rien de relié ou lecture en panne : objet vide, sans lever", async () => {
    expect(await comptesReseauAjout(["pinterest"])).toEqual({});
    lecture = async () => { throw new Error("base en panne"); };
    expect(await comptesReseauAjout(["pinterest"])).toEqual({});
  });
});
