/** D10 : une vidéo 9:16 cochée Pinterest devient une ÉPINGLE vidéo (lot d'épingles), jamais une « vidéo importée ». Aucun réseau, lot doublé. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { Fichier } from "@/domaine/types";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
const lot = vi.hoisted(() => ({ importerLot: vi.fn(), analyserLot: vi.fn() }));
vi.mock("@/services/epingles/import-lot", async (original) => ({ ...(await original<typeof import("@/services/epingles/import-lot")>()), importerLot: lot.importerLot, analyserLot: lot.analyserLot }));

const { importerContenuAvec } = await import("@/services/import-manuel-calendrier");
type Deps = import("@/services/import-manuel-calendrier").DepsImportManuel;

const LE = "2026-12-04T10:00:00.000Z";
const MO = 1024 * 1024;
const VIDEO: Fichier = { id: "f-v", cleStockage: "studio/dev/entree/ent-1/f-v.mp4", nom: "f-v.mp4", mime: "video/mp4", taille: 20 * MO, sha256: "v".repeat(64), largeur: 1080, hauteur: 1920, dureeSec: 20, origine: "depot", statut: "pret", creeLe: LE, modifieLe: LE } as Fichier;
const EPINGLE = { compte: "compte-pin", jourDepart: "2099-01-05", url: "https://axion-ia.com/a", tableau: "Idées", texteAlternatif: "Une vidéo verticale.", contenuIA: false };
const BASE = { cle: "form-v", entiteId: "ent-1", fichierIds: ["f-v"], reseaux: ["pinterest" as const], format: "fil" as const, titre: "Ma vidéo", texte: "Un texte." };

function faux(): { deps: Deps; videos: string[] } {
  const videos: string[] = [];
  const memo = new Map<string, string>();
  const deps: Deps = {
    maintenant: () => LE,
    fichiers: async () => [VIDEO],
    visuels: { obtenir: async () => null, enregistrer: async () => undefined },
    creerVideo: async (_d, f) => (videos.push(f.id), { videoId: "vid-1" }),
    ecrireTexteKit: async () => undefined,
    cocherRegarde: async () => undefined,
    memo: { lire: async (c) => memo.get(c), ecrire: async (c, v) => void memo.set(c, v) },
    lotEpingles: async () => ({}) as never,
  };
  return { deps, videos };
}

beforeEach(() => {
  lot.importerLot.mockReset();
  lot.analyserLot.mockReset();
  lot.analyserLot.mockResolvedValue({ ok: true, lignes: [] });
  lot.importerLot.mockResolvedValue({ crees: 1, creneauIds: ["cre_vis_ep-1"], rapport: { ok: true, lignes: [] } });
});

describe("vidéo + Pinterest → épingle vidéo", () => {
  it("avec couverture : genre « epingle », le lot reçoit videos[1] (vidéo + clé de la vignette)", async () => {
    const { deps } = faux();
    const r = await importerContenuAvec(deps, { ...BASE, epingle: { ...EPINGLE, vignetteCle: "studio/dev/entree/ent-1/couv.jpg" } });
    expect(r.genre).toBe("epingle");
    const saisie = lot.importerLot.mock.calls[0][1];
    expect(saisie.videos[1].vignetteCle).toBe("studio/dev/entree/ent-1/couv.jpg");
    expect(saisie.videos[1].video).toMatchObject({ cle: VIDEO.cleStockage, mime: "video/mp4", largeur: 1080, hauteur: 1920, dureeSec: 20, sha256: VIDEO.sha256, videoId: "vid-1" });
  });
  it("sans couverture : refus « image de couverture », rien n'est créé, le lot n'est pas appelé", async () => {
    const { deps, videos } = faux();
    await expect(importerContenuAvec(deps, { ...BASE, epingle: EPINGLE })).rejects.toThrow(/image de couverture/);
    expect(videos).toEqual([]);
    expect(lot.importerLot).not.toHaveBeenCalled();
  });
  it("vidéo pour LinkedIn : toujours une vidéo importée (non-régression)", async () => {
    const { deps } = faux();
    const r = await importerContenuAvec(deps, { ...BASE, reseaux: ["linkedin"] });
    expect(r).toEqual({ genre: "video", videoId: "vid-1" });
    expect(lot.importerLot).not.toHaveBeenCalled();
  });
  it("vidéo Pinterest + un autre réseau : refus « à part », rien n'est créé", async () => {
    const { deps, videos } = faux();
    await expect(importerContenuAvec(deps, { ...BASE, reseaux: ["pinterest", "linkedin"], epingle: { ...EPINGLE, vignetteCle: "k" } })).rejects.toThrow(/à part/);
    expect(videos).toEqual([]);
  });
});
