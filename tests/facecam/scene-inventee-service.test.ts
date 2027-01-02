/** D-16c, étape 4 : « Inventer une scène ». Le seul chemin qui dépense. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";
import { FAUTIVE, MOTS, REPONSE, VIDEO } from "./aide-scene";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
const faux = vi.hoisted(() => ({ depot: false, appels: 0, reponses: [] as unknown[], rendus: [] as string[], imagesEnPanne: false, capacite: true, cout: 0.05, modele: "claude-inconnu", effaces: [] as string[], auRendu: null as null | (() => Promise<void>) }));
vi.mock("@/services/depense-claude-video", async (original) => ({
  ...(await original<typeof import("@/services/depense-claude-video")>()),
  executerRolePourVideo: async () => {
    faux.appels++;
    const donnees = faux.reponses.shift();
    return donnees === undefined ? { ok: false, arret: "erreur", message: "muet" } : { ok: true, donnees, coutUsd: faux.cout, modele: faux.modele };
  },
}));
vi.mock("@/fournisseurs/rendu/attente", () => ({
  executerRendu: async (_s: unknown, d: { sortie: { cle: string } }) => {
    await faux.auRendu?.();
    if (faux.imagesEnPanne) throw new Error("délai");
    faux.rendus.push(d.sortie.cle);
    return { statut: "termine" };
  },
}));
vi.mock("@/services/capacites-conteneurs", async (original) => ({
  ...(await original<typeof import("@/services/capacites-conteneurs")>()),
  capacitesDisponibles: async (noms: string[]) => noms.map((nom) => ({ nom, etat: faux.capacite ? "disponible" : "absente" })),
}));
vi.mock("@/services/_commun", async (original) => {
  const reel = await original<typeof import("@/services/_commun")>();
  const stockage = { urlLecture: async (c: string) => `https://essai.invalid/lire/${encodeURIComponent(c).slice(-12)}`, supprimer: async (c: string) => void faux.effaces.push(c) };
  return { ...reel, fournisseur: (async (type: string) => { const f = await reel.fournisseur(type as never); // L'adresse de dépôt n'est donnée qu'à la scène : la préparation écrit en mémoire.
    return type === "stockage" ? Object.assign(Object.create(f), stockage, faux.depot ? { urlDepotDuree: async (c: string) => `https://essai.invalid/deposer/${c}` } : {}) : f; }) as typeof reel.fournisseur };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const monteur = await import("@/services/monteur-facecam");
const { ecrireParametre } = await import("@/services/_commun");
const { entreesFacecamVides } = await import("@/domaine/facecam");
const { depuisElements } = await import("@/domaine/facecam-animation");
const { VERSION_REPRISE } = await import("@/moteurs/montage-facecam/retouche");
const service = await import("@/services/scene-inventee-facecam");

const MDP = "essai-scene";
const REGLAGES = ["facecam.animation.sceneOriginale", "facecam.animation.etape", "facecam.renduSurPiste"];
const bloc = (niveau: "dynamique" | "equilibre" = "dynamique") => depuisElements([{ id: "BadgeCompteur", debut: 7.5, fin: 8.4, motIndex: 15, mots: ["ESSAI"], nombre: 3 }], MOTS, { moteur: "plaquettes-v4", niveau, numeroStyle: 0 });

async function preparer(o: { niveau?: "equilibre"; formatId?: string } = {}) {
  faux.depot = false;
  await preparer0(o);
  faux.depot = true;
}
async function preparer0(o: { niveau?: "equilibre"; formatId?: string } = {}) {
  await monteur.deposerJsonGz("essai/mots.json.gz", MOTS);
  const commande = await construireCommande(VIDEO);
  commande.entrees = { ...commande.entrees, facecam: { ...entreesFacecamVides(), transcriptionCle: "essai/mots.json.gz" } };
  const reprise = { version: VERSION_REPRISE, travaux: {}, sauts: [], signature: {}, dureeSec: 9, cartes: [], animation: { bloc: bloc(o.niveau) } };
  await depots().versions.enregistrer({ id: "ver-anim", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande: { ...commande, ...(o.formatId ? { formatId: o.formatId } : {}) }, creeLe: new Date().toISOString(), majLe: new Date().toISOString(), projetMontage: { moteur: "montage-facecam", reprise } } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-anim", statut: "prete" });
}
const allumer = async () => {
  for (const r of REGLAGES) await ecrireParametre(r, true);
};

beforeAll(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel attendu")));
  await preparerMotDePasse(MDP);
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  Object.assign(faux, { appels: 0, reponses: [], rendus: [], imagesEnPanne: false, capacite: true, cout: 0.05, modele: "claude-inconnu", effaces: [], auRendu: null });
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

describe("D-16c · ce qui ne dépense pas", () => {
  it.each(REGLAGES)("%s éteint : zéro appel, zéro rendu, aucune carte", async (eteint) => {
    await allumer();
    await ecrireParametre(eteint, false);
    await preparer();
    await expect(service.sceneDeLaVideo(VIDEO)).rejects.toThrow();
    await expect(service.proposerScene(VIDEO)).rejects.toThrow();
    expect([faux.appels, faux.rendus.length]).toEqual([0, 0]);
  });

  it("dix lectures : zéro appel", async () => {
    await allumer();
    await preparer();
    for (let i = 0; i < 10; i++) expect(await service.sceneDeLaVideo(VIDEO)).toEqual({ etat: "aucune" });
    expect(faux.appels).toBe(0);
  });

  it("niveau plus bas, capacité absente, autre format : une phrase, zéro appel", async () => {
    await allumer();
    await preparer({ niveau: "equilibre" });
    await expect(service.proposerScene(VIDEO)).rejects.toThrow("Passez les animations sur Intense pour en inventer une.");
    await preparer();
    faux.capacite = false;
    await expect(service.proposerScene(VIDEO)).rejects.toThrow("Pas encore possible");
    faux.capacite = true;
    await preparer({ formatId: "reel" });
    await expect(service.proposerScene(VIDEO)).rejects.toThrow("face caméra");
    expect(faux.appels).toBe(0);
  });
});

describe("D-16c · la recherche", () => {
  beforeEach(async () => {
    await allumer();
    await preparer();
  });

  it("un appel, trois images, « en attente » sans aucune clé de stockage", async () => {
    faux.reponses = [REPONSE];
    const vue = await service.proposerScene(VIDEO);
    expect(vue).toMatchObject({ etat: "en-attente", raison: REPONSE.scene!.raison, debutSec: 1, remplace: false });
    expect(vue.images).toHaveLength(3);
    expect(JSON.stringify(vue)).not.toContain("facecam/");
    expect(faux.rendus).toEqual([1, 2, 3].map((n) => `facecam/${VIDEO}/apercus/scene-${vue.id}-${n}.jpg`));
    expect(faux.appels).toBe(1);
  });

  it("la bonne réponse est rangée AVANT les images : un redémarrage pendant le rendu ne la repaie pas", async () => {
    await allumer();
    await preparer();
    faux.reponses = [REPONSE];
    let pendant: Video | undefined;
    faux.auRendu = async () => {
      pendant ??= structuredClone((await depots().videos.obtenir(VIDEO))!);
    };
    await service.proposerScene(VIDEO);
    expect((pendant!.entrees as { facecamScene?: unknown }).facecamScene).toMatchObject({ etat: "echec", sceneId: expect.any(String), plaquette: expect.anything() });
    // Redémarrage pendant le rendu : l'état d'alors est tout ce qui reste.
    await depots().videos.enregistrer(pendant!);
    faux.auRendu = null;
    expect((await service.proposerScene(VIDEO)).etat).toBe("en-attente");
    expect(faux.appels).toBe(1);
  });

  it("un « non » donné pendant le rendu des images n'est pas écrasé", async () => {
    await allumer();
    await preparer();
    faux.reponses = [REPONSE];
    const rangee = async () => (await depots().videos.obtenir(VIDEO))!.entrees as { facecamScene?: { etat: string; sceneId: string } };
    let dit = false;
    faux.auRendu = async () => {
      if (dit) return;
      dit = true;
      await service.repondreScene(VIDEO, (await rangee()).facecamScene!.sceneId, "non");
    };
    expect((await service.proposerScene(VIDEO)).etat).toBe("refusee");
    expect((await rangee()).facecamScene!.etat).toBe("refusee");
  });

  it("deux clics ensemble : une recherche", async () => {
    faux.reponses = [REPONSE, REPONSE];
    await Promise.all([service.proposerScene(VIDEO), service.proposerScene(VIDEO)]);
    expect(faux.appels).toBe(1);
  });

  it("deux réponses fautives : deux appels, « rien », jamais trois", async () => {
    faux.reponses = [FAUTIVE, FAUTIVE, REPONSE];
    expect(await service.proposerScene(VIDEO)).toMatchObject({ etat: "rien" });
    expect(faux.appels).toBe(2);
    expect(await service.sceneDeLaVideo(VIDEO)).toMatchObject({ etat: "rien" });
  });

  it("une reprise entre les deux appels : un seul appel de plus", async () => {
    faux.reponses = [FAUTIVE];
    await expect(service.proposerScene(VIDEO)).rejects.toThrow("Je n'ai pas pu chercher");
    faux.appels = 0;
    faux.reponses = [REPONSE];
    expect(await service.proposerScene(VIDEO)).toMatchObject({ etat: "en-attente" });
    expect(faux.appels).toBe(1);
  });

  it("images en panne : « échec », la vidéo reste prête ; « Réessayer » ne refait que les images", async () => {
    faux.reponses = [REPONSE];
    faux.imagesEnPanne = true;
    expect(await service.proposerScene(VIDEO)).toMatchObject({ etat: "echec" });
    expect((await depots().videos.obtenir(VIDEO))!.statut).toBe("prete");
    faux.imagesEnPanne = false;
    expect(await service.proposerScene(VIDEO)).toMatchObject({ etat: "en-attente" });
    expect(faux.appels).toBe(1);
  });

  it("seuil dépassé ou tarif inconnu : la scène arrive quand même", async () => {
    faux.reponses = [REPONSE];
    faux.cout = 99;
    expect(await service.proposerScene(VIDEO)).toMatchObject({ etat: "en-attente" });
  });

  it("Claude n'a rien à proposer : « rien », aucune image", async () => {
    faux.reponses = [{ scene: null }];
    expect(await service.proposerScene(VIDEO)).toMatchObject({ etat: "rien" });
    expect(faux.rendus).toEqual([]);
  });
});
