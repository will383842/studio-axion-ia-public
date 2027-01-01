/** Fiche X-25a : lecture sûre d'une image externe. Aucun réseau : DNS et réponses inventés. */
import { describe, expect, it, vi } from "vitest";
import { lireImageSure, type OptionsImage } from "@/fournisseurs/telechargement-sur";
import * as heygen from "@/fournisseurs/heygen/telechargement";
import * as commun from "@/fournisseurs/telechargement-sur";

const MO = 1024 * 1024;
const options = (appeler: typeof fetch, plus: Partial<OptionsImage> = {}): OptionsImage => ({
  hotes: ["images.exemple.invalid"],
  plafondOctets: 15 * MO,
  delaiMs: 5000,
  appeler,
  resoudre: async () => ["93.184.216.34"],
  ...plus,
});
const image = "https://images.exemple.invalid/a.jpg";

describe("garde commune", () => {
  it("HeyGen réexporte les mêmes règles", () => {
    expect(heygen.ipNonPublique).toBe(commun.ipNonPublique);
    expect(heygen.resoudreDns).toBe(commun.resoudreDns);
    expect(heygen.hoteAutorise("files2.heygen.ai")).toBe(true);
    expect(heygen.hoteAutorise("heygen.ai.exemple.invalid")).toBe(false);
  });
});

describe("lireImageSure", () => {
  it("lit une image d'un hôte de la liste", async () => {
    const octets = await lireImageSure(image, options(vi.fn(async () => new Response(new Uint8Array([1, 2, 3])))));
    expect([...octets]).toEqual([1, 2, 3]);
  });

  it("adresse interne, autre hôte, http, autre port : refus avant tout appel", async () => {
    const appeler = vi.fn();
    for (const a of ["https://autre.invalid/a.jpg", "http://images.exemple.invalid/a.jpg", "https://images.exemple.invalid:8443/a.jpg", "https://127.0.0.1/a.jpg", "https://u:p@images.exemple.invalid/a.jpg", "pas une adresse"]) {
      await expect(lireImageSure(a, options(appeler))).rejects.toMatchObject({ raison: "adresse" });
    }
    await expect(lireImageSure(image, options(appeler, { resoudre: async () => ["10.0.0.1"] }))).rejects.toMatchObject({ raison: "adresse" });
    expect(appeler).not.toHaveBeenCalled();
  });

  it("redirection vers un autre hôte : refusée sans l'appeler", async () => {
    const appeler = vi.fn(async () => new Response(null, { status: 302, headers: { location: "https://autre.invalid/a.jpg" } }));
    await expect(lireImageSure(image, options(appeler))).rejects.toMatchObject({ raison: "adresse" });
    expect(appeler).toHaveBeenCalledTimes(1);
  });

  it("16 Mo annoncés 1 Mo : arrêté en route", async () => {
    let envoyes = 0;
    let coupe = false;
    const corps = new ReadableStream<Uint8Array>({
      pull(c) {
        if (envoyes >= 32) return c.close();
        envoyes++;
        c.enqueue(new Uint8Array(MO));
      },
      cancel() {
        coupe = true;
      },
    });
    const appeler = vi.fn(async () => new Response(corps, { headers: { "content-length": String(MO) } }));
    await expect(lireImageSure(image, options(appeler))).rejects.toMatchObject({ raison: "trop-lourde" });
    expect(coupe).toBe(true);
    expect(envoyes).toBeLessThan(32);
  });

  it("taille annoncée trop grande : refusée ; réponse en erreur : panne, sans l'adresse dans le message", async () => {
    const trop = vi.fn(async () => new Response("x", { headers: { "content-length": String(20 * MO) } }));
    await expect(lireImageSure(image, options(trop))).rejects.toMatchObject({ raison: "trop-lourde" });
    const panne = await lireImageSure(image + "?signature=abc", options(vi.fn(async () => new Response("non", { status: 500 })))).catch((e: Error) => e);
    expect(panne).toMatchObject({ raison: "panne" });
    expect((panne as Error).message).not.toContain("signature");
  });
});
