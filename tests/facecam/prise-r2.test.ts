/** X-18b : les deux seaux d'une prise. Aucun appel réel : `fetch` est doublé. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { effacerPrise, presencePrise, seauxDePrise } from "@/fournisseurs/r2/prise-facecam";

const ENV = { R2_ACCOUNT_ID: "compte", R2_ACCESS_KEY_ID: "acces", R2_SECRET_ACCESS_KEY: "secret", R2_BUCKET: "principal-essai", R2_BUCKET_SECOURS: "secours-essai", NODE_ENV: "test" } as unknown as NodeJS.ProcessEnv;
const CLE = "studio/dev/rush/var-1/fic-1.mov";

function double(reponse: () => Response | Promise<Response>) {
  const appels: { methode: string; chemin: string }[] = [];
  const fetch = (async (url: unknown, init?: RequestInit) => {
    appels.push({ methode: init?.method ?? "GET", chemin: new URL(String(url)).pathname });
    return reponse();
  }) as typeof globalThis.fetch;
  return { appels, fetch };
}

describe("les deux seaux", () => {
  it("principal et secours, sur le même compte", () => {
    const s = seauxDePrise(ENV)!;
    expect([s.principal.seau, s.secours.seau]).toEqual(["principal-essai", "secours-essai"]);
    expect({ ...s.secours, seau: "" }).toEqual({ ...s.principal, seau: "" });
  });

  it("secours absent, vide, ou identique au principal : rien", () => {
    for (const secours of [undefined, "", "  ", "principal-essai"]) expect(seauxDePrise({ ...ENV, R2_BUCKET_SECOURS: secours })).toBeNull();
    expect(seauxDePrise({ ...ENV, R2_BUCKET: undefined })).toBeNull();
  });
});

describe("la présence : « pas de réponse » n'est jamais « absent »", () => {
  const seau = () => seauxDePrise(ENV)!.principal;

  it("200 : présent, avec son poids", async () => {
    const d = double(() => new Response(null, { status: 200, headers: { "content-length": "4200" } }));
    expect(await presencePrise(seau(), CLE, { fetch: d.fetch })).toEqual({ presence: "present", octets: 4200 });
    expect(d.appels).toEqual([{ methode: "HEAD", chemin: `/principal-essai/${CLE}` }]);
  });

  it("404 : absent", async () => {
    expect(await presencePrise(seau(), CLE, { fetch: double(() => new Response(null, { status: 404 })).fetch })).toEqual({ presence: "absent", octets: 0 });
  });

  it.each([403, 429, 500, 503])("%i : inconnu", async (status) => {
    expect((await presencePrise(seau(), CLE, { fetch: double(() => new Response(null, { status })).fetch })).presence).toBe("inconnu");
  });

  it("délai dépassé ou réseau coupé : inconnu", async () => {
    const d = double(() => Promise.reject(new Error("TimeoutError")));
    expect((await presencePrise(seau(), CLE, { fetch: d.fetch })).presence).toBe("inconnu");
  });
});

describe("effacer une prise", () => {
  const seau = () => seauxDePrise(ENV)!.secours;

  it("une requête DELETE sur la clé, dans le seau donné", async () => {
    const d = double(() => new Response(null, { status: 204 }));
    await effacerPrise(seau(), CLE, { fetch: d.fetch });
    expect(d.appels).toEqual([{ methode: "DELETE", chemin: `/secours-essai/${CLE}` }]);
  });

  it.each(["", "studio/dev/rush/", "studio/dev/rush/a/../b.mov", "facecam/v-01/x.mp4", "studio/dev/elements/a/b.mov", "studio/sauvegardes/x.sql"])("clé %j : lève, sans aucun appel", async (cle) => {
    const d = double(() => new Response(null, { status: 204 }));
    await expect(effacerPrise(seau(), cle, { fetch: d.fetch })).rejects.toThrow();
    expect(d.appels).toEqual([]);
  });

  it.each([403, 404, 500])("refus %i : lève", async (status) => {
    await expect(effacerPrise(seau(), CLE, { fetch: double(() => new Response(null, { status })).fetch })).rejects.toThrow(String(status));
  });

  it("un seul module appelle l'effacement d'une prise : le service qui porte les gardes", () => {
    const racine = join(__dirname, "../../src");
    const appelants = readdirSync(racine, { recursive: true })
      .map(String)
      .filter((f) => /\.tsx?$/.test(f) && /prise-facecam["']/.test(readFileSync(join(racine, f), "utf8")) && /\beffacerPrise\b/.test(readFileSync(join(racine, f), "utf8")));
    expect(appelants).toEqual([join("services", "garde-prise-facecam.ts")]);
  });
});
