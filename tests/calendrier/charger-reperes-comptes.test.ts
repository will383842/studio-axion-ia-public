/** D3 : reperesComptes() lit les canaux enregistrés UNE fois, sans appel fournisseur, et ne lève jamais. */
import { beforeEach, describe, expect, it, vi } from "vitest";

let lecture: () => unknown = () => null;
let appels = 0;
vi.mock("@/services/comptes-envoi-zernio", async (o) => ({ ...(await o<typeof import("@/services/comptes-envoi-zernio")>()), canauxZernioEnregistres: async () => { appels += 1; return lecture(); } }));

import { reperesComptes } from "@/app/(studio)/calendrier/charger-comptes";

beforeEach(() => { lecture = () => null; appels = 0; });

describe("reperesComptes (D3)", () => {
  it("rend les canaux LinkedIn et Facebook, avec leur genre, en une seule lecture", async () => {
    lecture = async () => ({ lusLe: "x", canaux: [
      { id: "a:li:page", organisationId: "o", nom: "Axion IA", service: "linkedin", genre: "page" },
      { id: "ig-1", organisationId: "o", nom: "Autre", service: "instagram" },
      { id: "a:fb:1", organisationId: "o", nom: "Page Test", service: "facebook" },
    ] });
    const r = await reperesComptes();
    expect(r.map((c) => c.id)).toEqual(["a:li:page", "a:fb:1"]);
    expect(appels).toBe(1);
  });
  it("jamais lus ou en panne : liste vide, sans lever", async () => {
    expect(await reperesComptes()).toEqual([]);
    lecture = async () => { throw new Error("base en panne"); };
    expect(await reperesComptes()).toEqual([]);
  });
});
