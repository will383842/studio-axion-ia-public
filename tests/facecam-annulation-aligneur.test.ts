/**
 * X-07a · « Arrêter » libère vraiment la place : le site demande au studio-aligneur d'arrêter les calculs en cours.
 * Aucun réseau : `fetch` injecté et double de simulation.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { creerFacecamHttp, creerFacecamSimule, type FournisseurFacecam } from "@/fournisseurs/facecam";
import { lireEtat } from "@/fournisseurs/facecam/client";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import type { Travail } from "@/domaine/types";

afterEach(() => vi.restoreAllMocks());

function travail(travaux: Record<string, { statut: string; id: string }>, statut = "en_cours"): Travail {
  return {
    id: "t1",
    type: "fabrication",
    statut,
    etapes: [{ cle: "montage", nom: "Le montage", icone: "ciseaux", dependDe: [], statut: "en_cours", progression: 10, sortieFichierIds: [] }],
    parametres: { chaine: { version: 1, travaux, sauts: [] } },
  } as unknown as Travail;
}

const TOUS = {
  transcrire: { statut: "soumis", id: "a" },
  visages: { statut: "soumis", id: "b" },
  son: { statut: "soumis", id: "c" },
  passe: { statut: "soumis", id: "d" },
  cadrage: { statut: "soumis", id: "e" },
  controle: { statut: "soumis", id: "f" },
};

describe("annuler : le moteur arrête les travaux en cours", () => {
  it("un appel par travail soumis, sur la bonne route ; le travail rendu ne change pas", async () => {
    const facecam = creerFacecamSimule();
    const rendu = await creerMoteurMontageFacecam({ facecam }).annuler!(travail(TOUS), 0);
    expect(facecam.annulees).toEqual([
      { route: "transcrire", idTravail: "a" },
      { route: "visages", idTravail: "b" },
      { route: "son", idTravail: "c" },
      { route: "image", idTravail: "d" },
      { route: "image", idTravail: "e" },
      { route: "image", idTravail: "f" },
    ]);
    expect(rendu).toEqual(await creerMoteurMontageFacecam({ facecam: creerFacecamSimule() }).annuler!(travail(TOUS), 0));
    expect(rendu.statut).toBe("annule");
    expect(rendu.etapes[0].statut).toBe("ignoree");
  });

  it("ni les travaux finis ni un travail déjà annulé ne sont rappelés", async () => {
    const facecam = creerFacecamSimule();
    const moteur = creerMoteurMontageFacecam({ facecam });
    await moteur.annuler!(travail({ transcrire: { statut: "termine", id: "a" }, son: { statut: "echec", id: "c" } }));
    await moteur.annuler!(travail(TOUS, "annule"));
    expect(facecam.annulees).toEqual([]);
  });

  it("l'annulation réussit même si le fournisseur échoue, ou ne sait pas annuler", async () => {
    const journal = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const base = creerFacecamSimule();
    const sansAnnuler: FournisseurFacecam = { id: "simulation", mode: "simulation", soumettre: base.soumettre, suivre: base.suivre };
    expect((await creerMoteurMontageFacecam({ facecam: sansAnnuler }).annuler!(travail(TOUS))).statut).toBe("annule");
    const enPanne = { ...sansAnnuler, annuler: async () => Promise.reject(new Error("panne")) };
    expect((await creerMoteurMontageFacecam({ facecam: enPanne }).annuler!(travail({ son: TOUS.son }))).statut).toBe("annule");
    expect(journal).toHaveBeenCalledTimes(1);
  });
});

describe("client HTTP et simulation", () => {
  const client = (reponse: () => Promise<Response>) => {
    const appel = vi.fn<typeof fetch>(() => reponse());
    return { appel, facecam: creerFacecamHttp("http://aligneur:4200/", { fetch: appel, cle: "k" }) };
  };

  it("DELETE sur la route du travail, avec la clé et un délai", async () => {
    const journal = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const delai = vi.spyOn(AbortSignal, "timeout");
    const { appel, facecam } = client(async () => new Response(JSON.stringify({ annule: true }), { status: 200 }));
    await facecam.annuler!("image", "t-1");
    expect(appel.mock.calls[0][0]).toBe("http://aligneur:4200/image/t-1");
    expect(appel.mock.calls[0][1]).toMatchObject({ method: "DELETE", headers: { "x-studio-rendu-cle": "k" } });
    expect(delai).toHaveBeenCalledWith(5000);
    expect(journal).not.toHaveBeenCalled();
  });

  it("un ancien aligneur (404, 501) : succès silencieux", async () => {
    const journal = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const status of [404, 501]) await client(async () => new Response("", { status })).facecam.annuler!("son", "t");
    expect(journal).not.toHaveBeenCalled();
  });

  it("injoignable ou en erreur : une ligne de journal sans adresse ni identifiant, jamais d'exception", async () => {
    const journal = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await client(async () => Promise.reject(new Error("http://aligneur:4200 injoignable"))).facecam.annuler!("son", "secret-1");
    await client(async () => new Response("", { status: 500 })).facecam.annuler!("son", "secret-2");
    expect(journal).toHaveBeenCalledTimes(2);
    expect(journal.mock.calls.flat().join(" ")).not.toMatch(/http|secret/);
  });

  it("le code « memoire » est lu, non réessayable", () => {
    expect(lireEtat({ statut: "echec", erreur: { code: "memoire", reessayable: false, message: "Prise trop lourde." } })).toEqual({
      statut: "echec",
      erreur: { code: "memoire", reessayable: false, message: "Prise trop lourde." },
    });
  });

  it("la simulation oublie la demande annulée", async () => {
    const facecam = creerFacecamSimule();
    await facecam.soumettre("son", { idTravail: "s", source: "https://r2.exemple/x" });
    await facecam.annuler!("son", "s");
    expect((await facecam.suivre("son", "s")).statut).toBe("echec");
  });
});
