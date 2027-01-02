/**
 * X-12 : les conteneurs disent ce qu'ils savent faire, le studio le demande avant d'allumer un réglage.
 * `fetch` est remplacé par un faux ; seul le dernier bloc démarre le vrai serveur de studio-rendu, sur ce poste.
 */
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { capaciteDisponible, refusAllumage } from "@/services/capacites-conteneurs";
import { capacitesRendu, VERSION } from "../studio-rendu/src/capacites";
import { FilesRendu } from "../studio-rendu/src/files";
import { creerServeur } from "../studio-rendu/src/serveur";

const reponse = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut });

describe("capaciteDisponible et refusAllumage", () => {
  const faux = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubEnv("STUDIO_ALIGNEUR_URL", "http://aligneur.essai/");
    vi.stubEnv("STUDIO_RENDU_URL", "http://rendu.essai");
    vi.stubGlobal("fetch", faux);
    faux.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const raisonDe = async (nom = "image.lissage") => {
    const r = await capaciteDisponible(nom);
    return { etat: r.etat, refus: refusAllumage(r) };
  };

  it("capacité présente : allumage permis ; l'aligneur est interrogé par défaut, sur /sante", async () => {
    faux.mockResolvedValue(reponse({ ok: true, version: "1", capacites: ["aligner", "image"] }));
    const r = await capaciteDisponible("image");
    expect(r).toEqual({ etat: "disponible" });
    expect(refusAllumage(r)).toBeNull();
    expect(faux.mock.calls[0][0]).toBe("http://aligneur.essai/sante");
    expect(faux.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("le conteneur « rendu » est interrogé à sa propre adresse", async () => {
    faux.mockResolvedValue(reponse({ ok: true, capacites: ["composition"] }));
    expect(await capaciteDisponible("composition", "rendu")).toEqual({ etat: "disponible" });
    expect(faux.mock.calls[0][0]).toBe("http://rendu.essai/sante");
  });

  it("capacité absente : allumage refusé avec sa raison", async () => {
    faux.mockResolvedValue(reponse({ ok: true, capacites: ["aligner"] }));
    const r = await raisonDe();
    expect(r.etat).toBe("absente");
    expect(r.refus).toContain("image.lissage");
  });

  it.each([
    ["ancien conteneur sans liste", () => Promise.resolve(reponse({ ok: true, modele: "m", file: {} }))],
    ["conteneur injoignable", () => Promise.reject(new TypeError("fetch failed"))],
    ["calcul figé (503)", () => Promise.resolve(reponse({ ok: false, capacites: ["image.lissage"] }, 503))],
    ["autre code que 200", () => Promise.resolve(reponse({ capacites: ["image.lissage"] }, 202))],
    ["réponse illisible", () => Promise.resolve(new Response("<html>"))],
    ["réponse vide", () => Promise.resolve(reponse(null))],
  ])("%s : « non fait », allumage refusé, aucune erreur levée", async (_cas, repondre) => {
    faux.mockImplementation(repondre);
    const r = await raisonDe();
    expect(r.etat).toBe("non-fait");
    expect(r.refus).toBeTruthy();
  });

  it.each(["", "pas-une-adresse"])("adresse non réglée (« %s ») : « non fait » sans aucun appel", async (adresse) => {
    vi.stubEnv("STUDIO_ALIGNEUR_URL", adresse);
    expect((await raisonDe()).etat).toBe("non-fait");
    expect(faux).not.toHaveBeenCalled();
  });

  it("aucun état gardé : chaque demande interroge le conteneur", async () => {
    faux.mockResolvedValueOnce(reponse({ capacites: [] })).mockResolvedValueOnce(reponse({ capacites: ["image"] }));
    expect((await capaciteDisponible("image")).etat).toBe("absente");
    expect((await capaciteDisponible("image")).etat).toBe("disponible");
  });
});

describe("/sante de studio-rendu", () => {
  let fermer: (() => void) | undefined;
  afterEach(() => fermer?.());

  async function sante(options: { operations?: string[] }) {
    const serveur = creerServeur(new FilesRendu({ operations: {} }), options);
    await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
    fermer = () => serveur.close();
    const r = await fetch(`http://127.0.0.1:${(serveur.address() as AddressInfo).port}/sante`);
    return { statut: r.status, corps: await r.json() };
  }

  it("ajoute la version et les capacités, triées et sans doublon, aux champs d'avant", async () => {
    const { statut, corps } = await sante({ operations: ["mixage", "composition", "mixage"] });
    expect(statut).toBe(200);
    expect(corps).toMatchObject({ ok: true, files: expect.anything(), version: VERSION, capacites: ["carte.capture-telephone", "carte.ecran-en-grand", "carte.jauge-chiffre", "composition", "composition.apercu", "composition.fin-facecam", "composition.son-livre", "mixage"] });
  });

  it("option absente : liste vide", async () => {
    expect((await sante({})).corps).toMatchObject({ capacites: [] });
  });
});

describe("D-08 étape 6 · la capacité du plein écran hors 9:16", () => {
  it("annoncée avec l'animation, jamais sans", () => {
    expect(capacitesRendu(["facecam-animation"])).toContain("facecam-animation.plein-ecran");
    expect(capacitesRendu(["composition"])).not.toContain("facecam-animation.plein-ecran");
  });
});
