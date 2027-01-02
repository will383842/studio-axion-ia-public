/** X-27b : assez de place avant de commencer. Tout simulé, aucun réseau. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { preparerMotDePasse } from "../helpers/g1a";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { conseilPlace } from "@/components/facecam/EnvoiIphone";
import type { Travail } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { lireEtat, type RouteFacecam } from "@/fournisseurs/facecam/client";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { ACCROCHES, type ContexteAccroche } from "@/moteurs/montage-facecam/accroches";
import { etatChaineInitial, type CleTravailChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { arreterSiDisquePlein, MESSAGE_DISQUE_PLEIN } from "@/moteurs/montage-facecam/place-disque";
import { preparerRecalcul } from "@/moteurs/montage-facecam/recalcul-coupes";
import { lirePlaceAligneur } from "@/services/place-aligneur";
import { commandeEssai, TOURS_MAX } from "./aide-chaine";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => ({ ...mockNavigation, useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.setConfig({ testTimeout: 60_000 });

const MDP = "essai-facecam-place";
beforeAll(() => preparerMotDePasse(MDP));

const PLEIN = { code: "disque_plein", reessayable: false, message: "Le serveur n'a plus assez de place pour ce montage." } as const;

describe("X-27b · code d'erreur", () => {
  it("« disque_plein » est lu tel quel, non réessayable (jamais « inconnu »)", () => {
    expect(lireEtat({ statut: "echec", erreur: PLEIN })).toEqual({ statut: "echec", erreur: PLEIN });
  });
});

describe("X-27b · accroche", () => {
  const avec = (nom: CleTravailChaine, code = "disque_plein"): EtatChaine => ({
    ...etatChaineInitial(),
    travaux: { [nom]: { id: "x", statut: "echec", progression: 0, essais: 0, erreur: { code, message: "m", reessayable: false } } },
  });
  const passer = async (etat: EtatChaine) => arreterSiDisquePlein({ etat } as unknown as ContexteAccroche);

  it("est branchée après la mise en texte", () => {
    expect(ACCROCHES.apresMiseEnTexte).toEqual([arreterSiDisquePlein, preparerRecalcul, expect.any(Function)]);
  });

  for (const nom of ["transcrire", "visages", "son", "passe", "cadrage"] as const) {
    it(`${nom} sans place : travail retiré, montage arrêté avec le message`, async () => {
      const etat = avec(nom);
      expect(await passer(etat)).toBe("attendre");
      expect(etat.travaux[nom]).toBeUndefined();
      expect(etat.echec).toEqual({ brique: "export", message: MESSAGE_DISQUE_PLEIN, reessayable: true });
    });
  }

  it("autre panne, ou aucune : rien ne change", async () => {
    for (const etat of [avec("son", "inconnu"), etatChaineInitial()]) {
      const avant = structuredClone(etat);
      expect(await passer(etat)).toBe("continuer");
      expect(etat).toEqual(avant);
    }
  });

  it("le message exact", () => {
    expect(MESSAGE_DISQUE_PLEIN).toBe("Le serveur n'a plus assez de place. Votre vidéo est gardée : relancez le montage dans un moment.");
  });
});

/** Aligneur simulé où `plein(route, étape)` échoue faute de place tant que `place.revenue` est faux. */
function aligneur(plein: (route: RouteFacecam, id: string) => boolean) {
  const facecam = creerFacecamSimule();
  const place = { revenue: false };
  const suivre = facecam.suivre;
  return {
    place,
    facecam,
    deps: {
      facecam: {
        ...facecam,
        suivre: async (route: RouteFacecam, id: string) => (!place.revenue && plein(route, id) ? { statut: "echec" as const, erreur: { ...PLEIN } } : suivre(route, id)),
      } as typeof facecam,
    },
    soumis: () => facecam.soumises.map((s) => `${s.route}${s.demande.parametres?.etape ? `:${s.demande.parametres.etape}` : ""}`),
  };
}

async function jusquA(moteur: ReturnType<typeof creerMoteurMontageFacecam>, travail: Travail) {
  const c = commandeEssai();
  for (let i = 0; i < TOURS_MAX && travail.statut !== "echec" && travail.statut !== "termine"; i++) travail = (await moteur.avancer(travail, c, Date.now())).travail;
  return travail;
}

describe("X-27b · dans la chaîne", () => {
  const CTX = { travailId: "t-place", versionId: "ver-place", titre: "Essai" };

  for (const [nom, plein, gardes] of [
    ["à la mise en texte", (route: RouteFacecam) => route === "transcrire", []],
    ["à la passe image", (_: RouteFacecam, id: string) => id.includes("-passe"), ["transcrire", "son"]],
  ] as const) {
    it(`plus de place ${nom} : arrêt clair, puis « Relancer » avec de la place = vidéo complète`, async () => {
      const a = aligneur(plein);
      const moteur = creerMoteurMontageFacecam({ chaine: () => a.deps });
      let travail = await jusquA(moteur, await moteur.lancer(commandeEssai(), CTX));
      expect(travail.statut).toBe("echec");
      expect(travail.erreur?.messagePourWill).toBe(MESSAGE_DISQUE_PLEIN);
      expect(travail.erreur?.reessayable).toBe(true);
      // Jamais une vidéo « sans sous-titres » ou « sans retouche ».
      expect((travail.parametres?.chaine as EtatChaine).sauts).toEqual([]);

      a.place.revenue = true;
      const avant = a.soumis().length;
      travail = await jusquA(moteur, await moteur.reessayer(travail, Date.now()));
      expect(travail.statut).toBe("termine");
      expect((travail.parametres?.chaine as EtatChaine).sauts).toEqual([]);
      for (const deja of gardes) expect(a.soumis().slice(avant)).not.toContain(deja);
    });
  }
});

describe("X-27b · lecture de /sante", () => {
  const depart = process.env.STUDIO_ALIGNEUR_URL;
  afterEach(() => {
    vi.unstubAllGlobals();
    if (depart === undefined) delete process.env.STUDIO_ALIGNEUR_URL;
    else process.env.STUDIO_ALIGNEUR_URL = depart;
  });
  const repondre = (corps: unknown) => {
    const appel = vi.fn(async () => new Response(JSON.stringify(corps)));
    vi.stubGlobal("fetch", appel);
    process.env.STUDIO_ALIGNEUR_URL = "http://aligneur.essai:4200/";
    return appel;
  };

  it("place et coefficient", async () => {
    const appel = repondre({ ok: true, placeLibreGo: 10.5, coefficientPlace: 2 });
    expect(await lirePlaceAligneur()).toEqual({ placeLibreGo: 10.5, coefficientPlace: 2 });
    expect(appel.mock.calls[0]).toEqual(["http://aligneur.essai:4200/sante", { signal: expect.any(AbortSignal) }]);
  });

  it("champ absent ou null (ancien aligneur, contrôle éteint) : null", async () => {
    for (const corps of [{ ok: true }, { placeLibreGo: 10, coefficientPlace: null }, { placeLibreGo: null, coefficientPlace: 2 }, { placeLibreGo: 10, coefficientPlace: 0 }, null]) {
      repondre(corps);
      expect(await lirePlaceAligneur()).toBeNull();
    }
  });

  it("adresse absente ou aligneur injoignable : null, jamais d'erreur", async () => {
    delete process.env.STUDIO_ALIGNEUR_URL;
    expect(await lirePlaceAligneur()).toBeNull();
    process.env.STUDIO_ALIGNEUR_URL = "http://aligneur.essai:4200";
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("coupé")));
    expect(await lirePlaceAligneur()).toBeNull();
  });
});

describe("X-27b · conseil avant l'envoi", () => {
  it("fichier plus gros que la place : un conseil ; sinon, ou sans mesure, rien", () => {
    expect(conseilPlace(5_000, 4_000)).toBe("Le serveur manque de place en ce moment : votre vidéo sera reçue, mais son montage devra peut-être attendre.");
    expect(conseilPlace(4_000, 4_000)).toBeUndefined();
    expect(conseilPlace(5_000, undefined)).toBeUndefined();
    expect(conseilPlace(1, 0)).toBeDefined();
  });
});

describe("X-27b · déploiement", () => {
  it("la variable de l'aligneur est vide par défaut", () => {
    expect(readFileSync(join(process.cwd(), "deploiement/docker-compose.yml"), "utf8")).toContain("STUDIO_ALIGNEUR_COEFFICIENT_PLACE: ${STUDIO_ALIGNEUR_COEFFICIENT_PLACE:-}");
  });
});

describe("X-27b · vue de l'écran d'envoi", () => {
  const depart = process.env.STUDIO_ALIGNEUR_URL;
  afterEach(() => {
    vi.unstubAllGlobals();
    if (depart === undefined) delete process.env.STUDIO_ALIGNEUR_URL;
    else process.env.STUDIO_ALIGNEUR_URL = depart;
  });

  async function vue(allume: boolean, sante: unknown) {
    vi.resetModules();
    process.env.STUDIO_ALIGNEUR_URL = "http://aligneur.essai:4200";
    const appel = vi.fn(async () => new Response(JSON.stringify(sante)));
    vi.stubGlobal("fetch", appel);
    const memoire = await import("@/donnees/memoire");
    memoire.reinitialiserDepots();
    reinitialiserRequete();
    await (await import("@/services/auth")).seConnecter(MDP, false);
    (await import("@/services/boucle-generation")).suspendreBoucleGeneration(true);
    const envoi = await import("@/services/envoi-facecam");
    const { varianteId } = await envoi.creerVersionFacecamDepuisTexte("", "Essai");
    if (allume) await (await import("@/services/_commun")).ecrireParametre("facecam.controlePlace", true);
    return { vue: (await envoi.vueEnvoiFacecam(varianteId))!, appel };
  }

  it("éteint : aucun champ, aucun appel", async () => {
    const r = await vue(false, { placeLibreGo: 10, coefficientPlace: 2 });
    expect(r.vue).not.toHaveProperty("placeMontageOctets");
    expect(r.appel).not.toHaveBeenCalled();
  });

  it("allumé : la plus grosse prise montable, jamais sous zéro ; coefficient null : champ absent", async () => {
    expect((await vue(true, { placeLibreGo: 10, coefficientPlace: 2 })).vue.placeMontageOctets).toBe(4_000_000_000);
    expect((await vue(true, { placeLibreGo: 1, coefficientPlace: 2 })).vue.placeMontageOctets).toBe(0);
    expect((await vue(true, { placeLibreGo: 10, coefficientPlace: null })).vue).not.toHaveProperty("placeMontageOctets");
  });
});
