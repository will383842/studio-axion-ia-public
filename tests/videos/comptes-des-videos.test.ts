/**
 * D15 · `lireComptesDesVideos` : pour chaque vidéo, les familles de compte (marque / personne) de ses publications (`canalId`),
 * lues en base, une lecture par page. Lecture seule. Dépôts en mémoire, données fictives.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const { PARAM_CANAUX_ZERNIO } = await import("@/services/comptes-envoi-zernio");
const { lireComptesDesVideos } = await import("@/services/comptes-des-videos");

const CANAUX = [
  { id: "c1:li:org", organisationId: "z", nom: "Axion IA", service: "linkedin", genre: "page" },
  { id: "c1:li:profil", organisationId: "z", nom: "Prénom Test", service: "linkedin", genre: "profile" },
  { id: "c1:fb:page-1", organisationId: "z", nom: "Page de Prénom Test", service: "facebook", genre: "page" },
  { id: "c2", organisationId: "z", nom: "Compte Instagram", service: "instagram" },
];
const pub = (id: string, videoId: string, reseau: string, canalId: string | undefined, p: Record<string, unknown> = {}) =>
  depots().publications.enregistrer({ id, videoId, reseau, canalId, via: "zernio", statut: "programmee", date: "2026-12-10T08:00:00Z", texte: "t", creeLe: "2026-11-01T00:00:00Z", modifieLe: "2026-11-01T00:00:00Z", ...p } as never);

beforeEach(async () => {
  reinitialiserDepots();
  await ecrireParametre(PARAM_CANAUX_ZERNIO, { lusLe: "2026-11-01T00:00:00Z", canaux: CANAUX });
});

describe("D15 · lireComptesDesVideos", () => {
  it("vidéo → familles de ses publications ; noms lus dans les canaux", async () => {
    await pub("p1", "v1", "linkedin", "c1:li:org");
    await pub("p2", "v1", "facebook", "c1:fb:page-1");
    await pub("p3", "v2", "linkedin", "c1:li:org");
    const r = await lireComptesDesVideos();
    expect([...(r.parVideo.get("v1") ?? [])].sort()).toEqual(["marque", "personne"]);
    expect(r.parVideo.get("v2")).toEqual(["marque"]);
    expect(r.noms).toEqual({ marque: "Axion IA", personne: "Prénom Test" });
  });
  it("sans canalId, en échec, ou réseau sans plusieurs comptes : aucune famille", async () => {
    await pub("p1", "v1", "linkedin", undefined);
    await pub("p2", "v2", "linkedin", "c1:li:org", { statut: "echec" });
    await pub("p3", "v3", "instagram", "c2");
    const r = await lireComptesDesVideos();
    expect(r.parVideo.get("v1") ?? []).toEqual([]);
    expect(r.parVideo.get("v2") ?? []).toEqual([]);
    expect(r.parVideo.get("v3") ?? []).toEqual([]);
  });
  it("une publication de visuel (sans videoId) est ignorée", async () => {
    await depots().publications.enregistrer({ id: "px", visuelId: "vis1", reseau: "linkedin", canalId: "c1:li:org", via: "zernio", statut: "programmee", date: "2026-12-10T08:00:00Z", texte: "t", creeLe: "2026-11-01T00:00:00Z", modifieLe: "2026-11-01T00:00:00Z" } as never);
    expect((await lireComptesDesVideos()).parVideo.size).toBe(0);
  });
  it("canaux jamais lus : rien, sans erreur ; aucune écriture", async () => {
    reinitialiserDepots();
    await pub("p1", "v1", "linkedin", "c1:li:org");
    const avant = await depots().publications.compter();
    const r = await lireComptesDesVideos();
    expect(r.parVideo.size).toBe(0);
    expect(r.noms).toEqual({});
    expect(await depots().publications.compter()).toBe(avant);
  });
});
