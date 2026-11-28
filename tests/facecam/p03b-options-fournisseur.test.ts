/**
 * P-03b — OPTIONS FACULTATIVES du fournisseur face cam.
 * La demande `/image` accepte `imagesParSec?: number`, la demande `/son` accepte `normaliser?: boolean`.
 * Ces champs ne sont transmis au conteneur que lorsqu'ils sont fournis : sans eux, le corps est strictement celui
 * d'avant (recopié littéralement ci-dessous, octet pour octet). La simulation les accepte sans erreur et les ignore.
 * Aucun appel réseau réel : `fetch` est un double en mémoire.
 */
import { describe, expect, it } from "vitest";
import { creerFacecamHttp } from "@/fournisseurs/facecam/client";
import { creerFacecamSimule } from "@/fournisseurs/facecam/simulation";

interface Appel {
  route: string;
  corps: string;
  json: Record<string, unknown>;
}

/** Faux conteneur : accepte chaque POST (202) et garde le corps exact reçu. */
function fauxConteneur() {
  const appels: Appel[] = [];
  const fauxFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const route = new URL(String(url)).pathname.replace(/^\/+/, "");
    const corps = String(init?.body ?? "");
    appels.push({ route, corps, json: JSON.parse(corps) as Record<string, unknown> });
    return new Response(JSON.stringify({ idTravail: "t", nouveau: true }), { status: 202 });
  }) as typeof globalThis.fetch;
  return { appels, fetch: fauxFetch };
}

const IMAGE_SANS_OPTIONS = {
  idTravail: "image-sans-options",
  source: "https://r2.exemple/lire/prise.mov",
  depots: { image: "https://r2.exemple/deposer/image-10bits.mp4" },
  parametres: { etape: "cadrage", largeur: 1080 },
};

const SON_SANS_OPTIONS = {
  idTravail: "son-sans-options",
  source: "https://r2.exemple/lire/prise.mov",
  depots: { son: "https://r2.exemple/deposer/son.wav" },
  parametres: { niveauLufs: -14 },
};

describe("P-03b · options facultatives du fournisseur face cam", () => {
  it("sans option, le corps /image reste exactement celui d'avant", async () => {
    const { appels, fetch } = fauxConteneur();
    const client = creerFacecamHttp("http://studio-aligneur:4200", { fetch });

    await client.soumettre("image", IMAGE_SANS_OPTIONS);

    expect(appels[0].route).toBe("image");
    // Ancien corps, recopié littéralement : aucun champ ajouté.
    expect(appels[0].json).toEqual({
      idTravail: "image-sans-options",
      source: "https://r2.exemple/lire/prise.mov",
      depots: { image: "https://r2.exemple/deposer/image-10bits.mp4" },
      parametres: { etape: "cadrage", largeur: 1080 },
    });
    expect(appels[0].corps).toBe(JSON.stringify(IMAGE_SANS_OPTIONS));
  });

  it("sans option, le corps /son reste exactement celui d'avant", async () => {
    const { appels, fetch } = fauxConteneur();
    const client = creerFacecamHttp("http://studio-aligneur:4200", { fetch });

    await client.soumettre("son", SON_SANS_OPTIONS);

    expect(appels[0].route).toBe("son");
    // Ancien corps, recopié littéralement : aucun champ ajouté.
    expect(appels[0].json).toEqual({
      idTravail: "son-sans-options",
      source: "https://r2.exemple/lire/prise.mov",
      depots: { son: "https://r2.exemple/deposer/son.wav" },
      parametres: { niveauLufs: -14 },
    });
    expect(appels[0].corps).toBe(JSON.stringify(SON_SANS_OPTIONS));
  });

  it("avec imagesParSec: 30, le corps /image transmet le champ tel quel", async () => {
    const { appels, fetch } = fauxConteneur();
    const client = creerFacecamHttp("http://studio-aligneur:4200", { fetch });

    await client.soumettre("image", { ...IMAGE_SANS_OPTIONS, imagesParSec: 30 });

    expect(appels[0].json).toEqual({
      idTravail: "image-sans-options",
      source: "https://r2.exemple/lire/prise.mov",
      depots: { image: "https://r2.exemple/deposer/image-10bits.mp4" },
      parametres: { etape: "cadrage", largeur: 1080 },
      imagesParSec: 30,
    });
    expect(appels[0].json.imagesParSec).toBe(30);
  });

  it("avec normaliser: false, le corps /son transmet le champ tel quel (false n'est pas perdu)", async () => {
    const { appels, fetch } = fauxConteneur();
    const client = creerFacecamHttp("http://studio-aligneur:4200", { fetch });

    await client.soumettre("son", { ...SON_SANS_OPTIONS, normaliser: false });

    expect(Object.prototype.hasOwnProperty.call(appels[0].json, "normaliser")).toBe(true);
    expect(appels[0].json).toEqual({
      idTravail: "son-sans-options",
      source: "https://r2.exemple/lire/prise.mov",
      depots: { son: "https://r2.exemple/deposer/son.wav" },
      parametres: { niveauLufs: -14 },
      normaliser: false,
    });
    expect(appels[0].json.normaliser).toBe(false);
  });

  it("la simulation accepte les deux champs sans erreur et les ignore", async () => {
    const simulation = creerFacecamSimule();

    await expect(simulation.soumettre("image", { idTravail: "i-1", source: "https://r2.exemple/x", imagesParSec: 30 })).resolves.toEqual({ statut: "en_file" });
    await expect(simulation.soumettre("son", { idTravail: "s-1", source: "https://r2.exemple/x", normaliser: false })).resolves.toEqual({ statut: "en_file" });

    const image = await simulation.suivre("image", "i-1");
    const son = await simulation.suivre("son", "s-1");
    expect(image.statut).toBe("termine");
    expect(son.statut).toBe("termine");
    expect(JSON.stringify(image)).not.toContain("imagesParSec");
    expect(JSON.stringify(son)).not.toContain("normaliser");
  });
});
