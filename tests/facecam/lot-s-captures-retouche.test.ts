/** D-10 : la retouche repart des captures d'aujourd'hui, pas de celles figées au lancement. Dépôts en mémoire. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande, lancerRetouche } = await import("@/services/fabrication");

const MDP = "essai-lot-s";
const VIDEO = "v-04";
const CAPTURE = { id: "a", fichierId: "f-a", nom: "Écran", phrase: "la formation", largeur: 600, hauteur: 400, rienACacher: true, zonesCachees: 0, valideLe: "2026-01-01T00:00:00.000Z" };
const RETIREE = { ...CAPTURE, retireLe: "2026-01-02T00:00:00.000Z" };

async function retoucher(marque: Record<string, unknown>) {
  const commande = await construireCommande(VIDEO);
  commande.entrees = { ...commande.entrees, facecamAnimation: marque, facecamCaptures: [CAPTURE] };
  await depots().versions.enregistrer({ id: "ver-s", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande, creeLe: new Date().toISOString(), majLe: new Date().toISOString() } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-s", statut: "prete", entrees: { facecamCaptures: [RETIREE] } });
  const avant = new Set((await depots().versions.lister((v) => v.videoId === VIDEO)).map((v) => v.id));
  await lancerRetouche(VIDEO, [], "Rythme changé");
  return (await depots().versions.lister((v) => v.videoId === VIDEO && !avant.has(v.id)))[0]!.commande.entrees!;
}

beforeAll(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel attendu")));
  await preparerMotDePasse(MDP);
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

describe("D-10 · les captures d'une retouche", () => {
  it("marque allumée : la capture retirée depuis est connue de la nouvelle version", async () => {
    expect((await retoucher({ etape: 1, captures: 1 })).facecamCaptures).toEqual([RETIREE]);
  });

  it("sans la marque : les entrées de la version courante, telles quelles", async () => {
    expect((await retoucher({ etape: 1 })).facecamCaptures).toEqual([CAPTURE]);
  });
});
