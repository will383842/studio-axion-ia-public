/**
 * X-07a · « Arrêter » libère vraiment la place : le site demande au studio-aligneur d'arrêter les calculs en cours.
 * Aucun réseau : `fetch` injecté et double de simulation.
 */
import { hash } from "@node-rs/argon2";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "./helpers/next-mocks";
import { creerFacecamHttp, creerFacecamSimule, type FournisseurFacecam } from "@/fournisseurs/facecam";
import { lireEtat } from "@/fournisseurs/facecam/client";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import type { Travail } from "@/domaine/types";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const travaux = await import("@/services/travaux");

const MDP = "essai-annulation-aligneur";

beforeAll(async () => {
  process.env.SESSION_SECRET = "x".repeat(48);
  const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
});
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

  it("les travaux d'image des autres formats aussi (passe élargie et cadrages)", async () => {
    const facecam = creerFacecamSimule();
    const t = travail({});
    (t.parametres!.chaine as Record<string, unknown>).declinaisons = {
      passeLarge: { statut: "soumis", id: "large" },
      cadrages: { "1:1": { statut: "soumis", id: "carre" }, "4:5": { statut: "termine", id: "fini" } },
    };
    await creerMoteurMontageFacecam({ facecam }).annuler!(t);
    expect(facecam.annulees).toEqual([
      { route: "image", idTravail: "large" },
      { route: "image", idTravail: "carre" },
    ]);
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

describe("« Arrêter » pendant que la boucle avance", () => {
  /** Arrête un travail ; `pendant` joue ce que la boucle écrit pendant le premier appel au serveur de montage. */
  async function arreter(pendant?: Travail["parametres"]) {
    reinitialiserDepots();
    reinitialiserRequete();
    await auth.seConnecter(MDP, false);
    const depart = { ...travail({ son: TOUS.son }), id: "t-arret", cibleId: "v-03", titre: "Essai", tentatives: 0 } as Travail;
    await depots().travaux.enregistrer(depart);
    const facecam = creerFacecamSimule();
    const annuler = facecam.annuler!;
    let ecrit = false;
    facecam.annuler = async (route, id) => {
      if (pendant && !ecrit) {
        ecrit = true;
        await depots().travaux.enregistrer({ ...depart, parametres: pendant, modifieLe: "2027-01-01T00:00:00.000Z" });
      }
      await annuler(route, id);
    };
    const moteur = creerMoteurMontageFacecam({ facecam });
    await travaux.annulerTravail("t-arret", () => moteur);
    expect((await depots().travaux.obtenir("t-arret"))!.statut).toBe("annule");
    return facecam.annulees.map((a) => `${a.route}:${a.idTravail}`);
  }

  it("un calcul soumis pendant l'arrêt est arrêté à son tour", async () => {
    const vus = await arreter(travail({ son: { statut: "termine", id: "c" }, cadrage: { statut: "soumis", id: "neuf" } }).parametres);
    expect(vus).toEqual(["son:c", "image:neuf"]);
  });

  it("rien n'a bougé : pas de second appel", async () => {
    expect(await arreter()).toEqual(["son:c"]);
  });
});

describe("retour d'un tour de boucle après « Arrêter »", () => {
  const ecritures = {
    "dans le délai": (lu: never, sortie: { travail: Travail }) => travaux.ecrireAvancement(lu, sortie),
    "après le délai": (lu: never, sortie: { travail: Travail }) => travaux.ecrireAvancementTardif(lu, sortie),
  };
  for (const [nom, ecrire] of Object.entries(ecritures)) {
    it(`le calcul que ce tour vient de soumettre est arrêté (${nom})`, async () => {
      reinitialiserDepots();
      reinitialiserRequete();
      await auth.seConnecter(MDP, false);
      const depart = { ...travail({ son: TOUS.son }), id: "t-tour", cibleId: "v-03", titre: "Essai", tentatives: 0 } as Travail;
      await depots().travaux.enregistrer(depart);
      const facecam = creerFacecamSimule();
      const moteur = creerMoteurMontageFacecam({ facecam });
      await travaux.annulerTravail("t-tour", () => moteur);
      const tour = { ...depart, parametres: travail({ son: { statut: "termine", id: "c" }, cadrage: { statut: "soumis", id: "neuf" } }).parametres };
      const rendu = await ecrire({ travail: depart, commande: null, moteur } as never, { travail: tour });
      expect(rendu.ecrit).toBe(false);
      await vi.waitFor(() => expect(facecam.annulees.map((a) => `${a.route}:${a.idTravail}`)).toEqual(["son:c", "image:neuf"]));
      expect((await depots().travaux.obtenir("t-tour"))!.statut).toBe("annule");
    });
  }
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
