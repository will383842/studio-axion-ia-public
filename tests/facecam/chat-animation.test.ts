/** D-23b, étape 4 : les animations réglées au chat. Dépôts en mémoire, aucun appel Claude (`fetch` interdit). */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
const claude = vi.hoisted(() => ({ appels: 0 }));
vi.mock("@/services/depense-claude-video", async (original) => {
  const reel = await original<typeof import("@/services/depense-claude-video")>();
  return { ...reel, executerRolePourVideo: (async (...a: Parameters<typeof reel.executerRolePourVideo>) => (claude.appels++, reel.executerRolePourVideo(...a))) as typeof reel.executerRolePourVideo };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const service = await import("@/services/monteur-facecam");
const { ecrireParametre } = await import("@/services/_commun");
const { entreesFacecamVides } = await import("@/domaine/facecam");
const { depuisElements } = await import("@/domaine/facecam-animation");
const { VERSION_REPRISE } = await import("@/moteurs/montage-facecam/retouche");

const MDP = "essai-chat-animation";
const VIDEO = "v-04";
const MOTS = Array.from({ length: 40 }, (_, i) => ({ mot: i === 20 ? "devis" : `mot${i}`, debutSec: i, finSec: i + 0.8 }));
const bloc = depuisElements([{ id: "BadgeCompteur", debut: 10, fin: 12, motIndex: 10, mots: ["ESSAI"], nombre: 3 }], MOTS, { moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 0 });

let deja = new Set<string>();
const nouvelles = async () => (await depots().versions.lister((v) => v.videoId === VIDEO)).filter((v) => !deja.has(v.id));
const dire = async (texte: string) => (await service.discuterAvecMonteur(VIDEO, texte)).monteur;

/** Une version prête ; `avecBloc` : elle porte le bloc d'animations gardé dans la reprise. */
async function preparer(avecBloc = true) {
  await service.deposerJsonGz("essai/mots.json.gz", MOTS);
  const commande = await construireCommande(VIDEO);
  commande.entrees = { ...commande.entrees, facecam: { ...entreesFacecamVides(), transcriptionCle: "essai/mots.json.gz" } };
  const reprise = { version: VERSION_REPRISE, travaux: {}, sauts: [], signature: {}, dureeSec: 40, cartes: [], ...(avecBloc ? { animation: { bloc } } : {}) };
  await depots().versions.enregistrer({ id: "ver-anim", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande, creeLe: new Date().toISOString(), majLe: new Date().toISOString(), projetMontage: { moteur: "montage-facecam", reprise } } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-anim", statut: "prete" });
  deja = new Set((await depots().versions.lister((v) => v.videoId === VIDEO)).map((v) => v.id));
}

beforeAll(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel attendu")));
  await preparerMotDePasse(MDP);
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  claude.appels = 0;
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

describe("réglages allumés", () => {
  beforeEach(async () => {
    await ecrireParametre("facecam.chat.ordresHabillage", true);
    await ecrireParametre("facecam.animation.etape", true);
  });

  it("« enlève l'animation à 0:10 » : UNE version qui porte la retouche, sans Claude", async () => {
    await preparer();
    const r = await dire("enlève l'animation à 0:10");
    expect(r.texte).toContain("J'ai retiré l'animation");
    const [v, ...reste] = await nouvelles();
    expect(reste).toEqual([]);
    expect(v!.commande.entrees?.facecamAnimationRetouches).toEqual([{ type: "retirer", id: "p1" }]);
    expect(claude.appels).toBe(0);
  });

  it("aucune animation à cet instant : c'est dit, aucune version", async () => {
    await preparer();
    expect((await dire("enlève l'animation à 0:30")).texte).toContain("Je ne vois pas d'animation à 0:30");
    expect(await nouvelles()).toEqual([]);
  });

  it("confirmation allumée : proposée, puis « Lancer » pose la retouche ; « annule » rend la version d'avant", async () => {
    await ecrireParametre("facecam.chat.confirmation", true);
    await preparer();
    const r = await dire("enlève l'animation à 0:10");
    expect(await nouvelles()).toEqual([]);
    await service.lancerProposition(VIDEO, r.proposition!.id);
    const [v] = await nouvelles();
    expect(v!.commande.entrees?.facecamAnimationRetouches).toHaveLength(1);
    await depots().versions.enregistrer({ ...v!, statut: "prete" });
    await depots().videos.modifier(VIDEO, { versionChoisieId: v!.id, statut: "prete" });
    expect((await dire("annule")).texte).toContain("version d'avant");
    const choisie = (await depots().videos.obtenir(VIDEO))!.versionChoisieId!;
    expect((await depots().versions.obtenir(choisie))!.commande.entrees?.facecamAnimationRetouches).toBeUndefined();
  });

  it("version sans animations gardées : la demande suit son chemin habituel", async () => {
    await preparer(false);
    await dire("enlève l'animation à 0:10");
    expect(claude.appels).toBeGreaterThan(0);
  });
});

describe("réglage éteint", () => {
  it("la demande part chez Claude, aucune retouche d'animation", async () => {
    await preparer();
    await dire("enlève l'animation à 0:10");
    expect(claude.appels).toBeGreaterThan(0);
    expect((await nouvelles()).every((v) => !v.commande.entrees?.facecamAnimationRetouches)).toBe(true);
  });
});
