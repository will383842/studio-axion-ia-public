/**
 * Fiche X-36 : la liste de vos mots (services) et son raccord à la chaîne. Dépôts en mémoire, mots inventés, réseau
 * remplacé par un faux.
 */
import { gzipSync } from "node:zlib";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GLOSSAIRE_FACECAM } from "@/moteurs/montage-facecam/glossaire";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre } = await import("@/services/_commun");
const service = await import("@/services/vos-mots");
const { construireCommande } = await import("@/services/fabrication");
const { entreesAvecLivraison } = await import("@/moteurs/montage-facecam/raccords");
const { dependancesChaineParDefaut } = await import("@/moteurs/montage-facecam/dependances");
await import("@/services/facecam-branchements");

const MDP = "essai-vos-mots";
const VIDEO = "v-04";
const allumer = (oui: boolean) => ecrireParametre("facecam.vosMots", oui);

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
});

afterEach(() => vi.unstubAllGlobals());

describe("la liste", () => {
  it("ajoute, met le plus récent d'abord, refuse le doublon avec sa raison, retire", async () => {
    await service.ajouterMot("  Zorblex ");
    const liste = await service.ajouterMot("Quivra");
    expect(liste.map((x) => x.mot)).toEqual(["Quivra", "Zorblex"]);
    await expect(service.ajouterMot("zorblex")).rejects.toThrow(/déjà/);
    expect((await service.retirerMot("ZORBLEX")).map((x) => x.mot)).toEqual(["Quivra"]);
    expect((await service.listerVosMots()).map((x) => x.mot)).toEqual(["Quivra"]);
  });

  it("le journal dit le nombre de mots, jamais un mot", async () => {
    await service.ajouterMot("Zorblex");
    await service.retirerMot("Zorblex");
    const journal = JSON.stringify(await depots().evenements.lister());
    expect(journal).toContain("Vos mots : 1 dans la liste.");
    expect(journal.toLowerCase()).not.toContain("zorblex");
  });

  it("sans session : refus", async () => {
    await service.ajouterMot("Zorblex");
    reinitialiserRequete();
    await expect(service.listerVosMots()).rejects.toThrow();
    await expect(service.ajouterMot("Quivra")).rejects.toThrow();
    await expect(service.retirerMot("Zorblex")).rejects.toThrow();
    await expect(service.motsAVerifierDeLaVideo(VIDEO)).rejects.toThrow();
  });

  it("deux ajouts en même temps : les deux sont gardés", async () => {
    await Promise.all([service.ajouterMot("Zorblex"), service.ajouterMot("Quivra")]);
    expect(await service.listerVosMots()).toHaveLength(2);
  });
});

describe("jusqu'à la demande de transcription", () => {
  const env = { STUDIO_ALIGNEUR_URL: "http://aligneur.invalid", STUDIO_ALIGNEUR_TOKEN: "jeton-essai" };

  async function glossaireEnvoye(): Promise<string[]> {
    const corps: string[] = [];
    vi.stubGlobal("fetch", async (_u: unknown, i?: { body?: string }) => {
      if (i?.body) corps.push(i.body);
      return new Response(JSON.stringify({ statut: "en_cours" }), { status: 202, headers: { "content-type": "application/json" } });
    });
    const deps = dependancesChaineParDefaut({ entrees: { facecamAligneurReel: true }, videoId: VIDEO }, env);
    await deps!.facecam.soumettre("transcrire", { idTravail: "t1", source: "https://exemple.invalid/p", depots: {}, parametres: { glossaire: deps!.glossaire } });
    return (JSON.parse(corps[0]) as { parametres: { glossaire: string[] } }).parametres.glossaire;
  }

  it("réglage allumé : le mot part en tête", async () => {
    await service.ajouterMot("Zorblex");
    await allumer(true);
    expect((await glossaireEnvoye())[0]).toBe("Zorblex");
  });

  it("réglage éteint (défaut) : la liste maison seule", async () => {
    await service.ajouterMot("Zorblex");
    expect(await glossaireEnvoye()).toEqual(GLOSSAIRE_FACECAM);
  });
});

describe("les mots à vérifier d'une vidéo", () => {
  const CLE = "facecam/v-04/transcription-essai.json.gz";
  const MOTS = [{ mot: "Zorblecs", debutSec: 12, finSec: 12.4, proba: 0.4 }];
  const ATTENDU = [{ lu: "Zorblecs", propose: "Zorblex", debutSec: 12 }];

  async function preparer(texte = "", mots: unknown = MOTS) {
    const memoire = ((globalThis as Record<symbol, unknown>)[Symbol.for("studio-axion-ia.facecam-json")] ??= new Map()) as Map<string, Buffer>;
    memoire.set(CLE, gzipSync(JSON.stringify({ mots })));
    await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"] });
    const commande = await construireCommande(VIDEO);
    const version = (await depots().versions.lister((v) => v.videoId === VIDEO))[0];
    await depots().versions.modifier(version.id, { commande: { ...commande, script: { ...commande.script, blocs: [], texteComplet: texte }, entrees: { facecam: { transcriptionCle: CLE } } } });
    await depots().videos.modifier(VIDEO, { versionChoisieId: version.id });
    await service.ajouterMot("Zorblex");
  }

  it("signale le mot douteux de la version choisie", async () => {
    await preparer();
    await allumer(true);
    expect(await service.motsAVerifierDeLaVideo(VIDEO)).toEqual(ATTENDU);
  });

  /** Après une première fabrication : la clé va dans `video.entrees` (fin du travail), pas dans la commande. */
  async function apresPremiereFabrication(mots: unknown, coupes: { id: string; type: "silence"; debutSec: number; finSec: number }[] = []) {
    await preparer("", mots);
    const version = (await depots().versions.lister((v) => v.videoId === VIDEO))[0];
    await depots().versions.modifier(version.id, { commande: { ...version.commande, entrees: {} } });
    const video = await depots().videos.obtenir(VIDEO);
    await depots().videos.modifier(VIDEO, { entrees: entreesAvecLivraison(video!.entrees, { transcriptionCle: CLE, coupes: { auto: coupes, retablies: [] } }) });
  }

  it("après une première fabrication, la transcription est lue sur la vidéo", async () => {
    await apresPremiereFabrication(MOTS);
    await allumer(true);
    expect(await service.motsAVerifierDeLaVideo(VIDEO)).toEqual(ATTENDU);
  });

  it("un mot coupé n'est pas signalé ; l'instant rendu est celui de la vidéo montée", async () => {
    const coupe = { id: "c1", type: "silence" as const, debutSec: 4, finSec: 8 };
    await apresPremiereFabrication([{ mot: "Zorblecs", debutSec: 5, finSec: 5.4, proba: 0.4 }, ...MOTS], [coupe]);
    await allumer(true);
    expect(await service.motsAVerifierDeLaVideo(VIDEO)).toEqual([{ ...ATTENDU[0], debutSec: 8 }]);
  });

  it("éteint, texte validé, transcription absente ou sans probabilité : liste vide", async () => {
    await preparer();
    expect(await service.motsAVerifierDeLaVideo(VIDEO)).toEqual([]);
    await allumer(true);
    await preparer_autre("Un texte validé.", MOTS);
    await preparer_autre("", [{ mot: "Zorblecs", debutSec: 1, finSec: 2 }]);
    await preparer_autre("", "illisible");
    expect(await service.motsAVerifierDeLaVideo("video-inconnue")).toEqual([]);

    async function preparer_autre(texte: string, mots: unknown) {
      await service.retirerMot("Zorblex");
      await preparer(texte, mots);
      expect(await service.motsAVerifierDeLaVideo(VIDEO)).toEqual([]);
    }
  });
});
