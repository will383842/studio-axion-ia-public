/** X-27 : « Version complète » part seulement d'une vidéo livrée sans retouche du visage. Mémoire, aucun rendu. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const lancerRetouche = vi.fn<(...a: unknown[]) => Promise<{ retoucheId: string; travailId: string }>>(async () => ({ retoucheId: "r-1", travailId: "t-complet" }));
vi.mock("server-only", () => ({}));
vi.mock("@/services/fabrication", () => ({ lancerRetouche: (...a: unknown[]) => lancerRetouche(...a) }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));

const T = "2027-01-01T00:00:00Z";
async function preparer(o: { sautee?: boolean; corbeille?: boolean; formatId?: string } = {}) {
  const memoire = await import("@/donnees/memoire");
  memoire.reinitialiserDepots();
  const d = memoire.depots();
  const formatId = o.formatId ?? "facecam";
  await d.videos.enregistrer({ id: "vid-1", formatId, statut: "prete", versionChoisieId: "ver-1", ...(o.corbeille ? { corbeilleLe: T } : {}), creeLe: T, modifieLe: T } as never);
  const lignes = o.sautee ? [{ cle: "retouche-sautee" }] : [];
  await d.versions.enregistrer({ id: "ver-1", videoId: "vid-1", numero: 1, statut: "prete", commande: { formatId, entrees: { facecam: { x: 1 } } }, projetMontage: { controleFin: { lignes } }, creeLe: T, modifieLe: T } as never);
  return { d, service: await import("@/services/version-complete-facecam") };
}

beforeEach(() => lancerRetouche.mockClear());

describe("lancerVersionComplete", () => {
  it("relance la retouche avec les entrées de la version et la demande", async () => {
    const { service } = await preparer({ sautee: true });
    expect(await service.lancerVersionComplete("vid-1")).toEqual({ travailId: "t-complet" });
    expect(lancerRetouche).toHaveBeenCalledWith("vid-1", [], "Version complète", { entrees: { facecam: { x: 1 }, facecamVersionComplete: true } });
  });

  it("refuse : vidéo déjà complète, à la corbeille, absente ou d'un autre format", async () => {
    for (const o of [{}, { sautee: true, corbeille: true }, { sautee: true, formatId: "cas-concret" }]) {
      const { service } = await preparer(o);
      await expect(service.lancerVersionComplete("vid-1")).rejects.toThrow();
    }
    const { service } = await preparer({ sautee: true });
    await expect(service.lancerVersionComplete("autre")).rejects.toThrow();
    expect(lancerRetouche).not.toHaveBeenCalled();
  });

  it("le travail demandé est relu : en cours, en échec", async () => {
    const { d, service } = await preparer({ sautee: true });
    expect(await service.travailVersionComplete("vid-1")).toBeNull();
    await d.versions.enregistrer({ id: "ver-2", videoId: "vid-1", numero: 2, statut: "en_fabrication", travailId: "t-2", commande: { formatId: "facecam", entrees: { facecamVersionComplete: true } }, creeLe: T, modifieLe: T } as never);
    await d.travaux.enregistrer({ id: "t-2", statut: "en_cours", cibleId: "vid-1", creeLe: T, modifieLe: T } as never);
    expect(await service.travailVersionComplete("vid-1")).toEqual({ id: "t-2", etat: "en-cours" });
    await d.travaux.modifier("t-2", { statut: "echec" });
    expect(await service.travailVersionComplete("vid-1")).toEqual({ id: "t-2", etat: "echec" });
  });
});
