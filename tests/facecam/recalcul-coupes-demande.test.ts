/**
 * A-11c : demander des coupes plus serrées ou plus posées sur une vidéo déjà montée. Un seul chemin : le réglage
 * « Rythme des coupes » de la vidéo (écran et chat). Dépôts en mémoire, moteur simulé, aucun réseau.
 */
import { existsSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireStyle, lireStyleCourant } = await import("@/services/style-facecam");
const { reglerVideoFacecam } = await import("@/services/monteur-facecam");
const { ecrireParametre } = await import("@/services/_commun");

const MDP = "essai-a11c-demande";
const VIDEO = "v-04";
let deja = new Set<string>();
const versions = async () => depots().versions.lister((v) => v.videoId === VIDEO);
const autres = async () => (await versions()).filter((v) => !deja.has(v.id));

beforeAll(async () => preparerMotDePasse(MDP));
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
  const style = structuredClone(STYLE_NEUTRE);
  style.coupes.coupeAuCreux = true;
  await ecrireStyle(style, (await lireStyleCourant()).numero);
  await ecrireParametre("facecam.recalculCoupes", true);
  await ecrireParametre("facecam.ecranUnique", true);
  const commande = await construireCommande(VIDEO);
  const t = new Date().toISOString();
  await depots().versions.enregistrer({ id: "ver-a11c", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande, creeLe: t, majLe: t } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-a11c", statut: "prete" });
  deja = new Set((await versions()).map((v) => v.id));
});

describe("A-11c · la demande de recalcul", () => {
  it("le service en double est retiré", () => {
    expect(existsSync("src/services/recalcul-coupes-facecam.ts")).toBe(false);
  });

  it("le réglage de la vidéo crée une version qui ne change que le rythme ; l'ancienne reste", async () => {
    const avant = structuredClone((await depots().versions.obtenir("ver-a11c"))!.commande!.styles.styleVerrouille!);
    await reglerVideoFacecam(VIDEO, { rythmeCoupes: "pose" });
    const [v, ...reste] = await autres();
    expect(reste).toEqual([]);
    expect(v!.commande!.styles.styleVerrouille).toEqual({ ...avant, coupes: { ...avant.coupes, rythmeCoupes: "pose", coupeAuCreux: true } });
    expect(v!.commande!.styles.styleOrigine).toMatchObject({ "coupes.rythmeCoupes": "video" });
    expect((await depots().versions.obtenir("ver-a11c"))!.commande!.styles.styleVerrouille).toEqual(avant);
  });
});
