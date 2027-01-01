/**
 * X-32 : on ne choisit qu'une version réellement prête. Dépôts mémoire, session en double : aucun appel réel.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StatutVersion, VersionVideo, Video } from "@/domaine/types";
import { raisonDeRefus } from "@/domaine/version-choisissable";

vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "s1" }) }));
// Pastilles du lecteur : routeur et action serveur en double.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/app/(studio)/videos/actions", () => ({ choisirVersionAction: async () => ({ ok: true }) }));

const { depots, reinitialiserDepots } = await import("@/donnees/memoire");
const { choisirVersion } = await import("@/services/videos");
const { revenirVersionAvant, ID_FORMAT_FACECAM } = await import("@/services/monteur-facecam");
const { LecteurVersions } = await import("@/components/videos/LecteurVersions");

const T = "2026-10-09T10:00:00.000Z";
const VIDEO = "v-x32";
const EN_FABRICATION = "Cette version est encore en fabrication.";
const NON_TERMINEE = "Cette version n'a pas été terminée.";
const APERCU = "C'est un aperçu, pas une version.";
const REFUS: [StatutVersion, string][] = [
  ["echec", NON_TERMINEE],
  ["annulee", NON_TERMINEE],
  ["en_fabrication", EN_FABRICATION],
  ["maquette", APERCU],
];

const version = (id: string, statut: StatutVersion | undefined, plus: Partial<VersionVideo> = {}) =>
  depots().versions.enregistrer({ id, videoId: VIDEO, numero: 2, choisie: false, statut, commande: { formatId: ID_FORMAT_FACECAM, entrees: {} }, creeLe: T, modifieLe: T, ...plus } as unknown as VersionVideo);
const choisie = async () => (await depots().videos.obtenir(VIDEO))!.versionChoisieId;

beforeEach(async () => {
  reinitialiserDepots();
  await version("ver-1", "prete", { numero: 1, choisie: true });
  await depots().videos.enregistrer({ id: VIDEO, titre: "Essai", versionChoisieId: "ver-1", creeLe: T, modifieLe: T } as unknown as Video);
});

describe("raisonDeRefus", () => {
  it("donne la phrase de chaque statut refusé", () => {
    for (const [statut, phrase] of REFUS) expect(raisonDeRefus({ statut } as VersionVideo)).toBe(phrase);
  });

  it("accepte une version prête, même sans fichier, et un statut absent", () => {
    expect(raisonDeRefus({ statut: "prete" } as VersionVideo)).toBeNull();
    expect(raisonDeRefus({} as VersionVideo)).toBeNull();
  });
});

describe("choisirVersion", () => {
  it.each(REFUS)("refuse une version « %s » sans rien écrire", async (statut, phrase) => {
    await version("ver-2", statut);
    await expect(choisirVersion(VIDEO, "ver-2")).rejects.toMatchObject({ code: "VERSION_NON_PRETE", message: phrase });
    expect(await choisie()).toBe("ver-1");
    expect((await depots().versions.obtenir("ver-1"))!.choisie).toBe(true);
    expect((await depots().versions.obtenir("ver-2"))!.choisie).toBe(false);
  });

  it.each([["prête sans sortie ni fichier", "prete"], ["au statut absent", undefined]] as const)("accepte une version %s", async (_cas, statut) => {
    await version("ver-2", statut);
    await choisirVersion(VIDEO, "ver-2");
    expect(await choisie()).toBe("ver-2");
    expect((await depots().versions.obtenir("ver-1"))!.choisie).toBe(false);
  });

  it("une version d'une autre vidéo reste « introuvable », même en échec", async () => {
    await version("ver-2", "echec", { videoId: "autre" });
    await expect(choisirVersion(VIDEO, "ver-2")).rejects.toMatchObject({ code: "INTROUVABLE" });
    expect(await choisie()).toBe("ver-1");
  });
});

describe("revenirVersionAvant", () => {
  it("vers une version en échec : refusé avec la phrase, version choisie inchangée", async () => {
    await version("ver-0", "echec", { numero: 0 });
    await depots().versions.modifier("ver-1", { parentVersionId: "ver-0" });
    await expect(revenirVersionAvant(VIDEO)).rejects.toMatchObject({ code: "VERSION_NON_PRETE", message: NON_TERMINEE });
    expect(await choisie()).toBe("ver-1");
  });
});

describe("pastille de version du lecteur", () => {
  const pastilles = (raisonDeRefus?: string) => {
    const versions = [
      { id: "ver-1", numero: 1, choisie: true, enCours: false },
      { id: "ver-2", numero: 2, choisie: false, enCours: false, raisonDeRefus },
    ];
    const html = renderToStaticMarkup(createElement(LecteurVersions, { videoId: VIDEO, titre: "Essai", sorties: [], versions, versionCouranteId: "ver-1" }));
    return html.match(/<button[^>]*role="radio"[^>]*>/g)!;
  };

  it("refusée : grisée (bloquée) et la raison au survol ; les autres restent libres", () => {
    const [libre, refusee] = pastilles(NON_TERMINEE);
    expect(refusee).toContain('disabled=""');
    expect(refusee).toContain('title="Cette version n&#x27;a pas été terminée."');
    expect(libre).not.toContain('disabled=""');
    expect(libre).not.toContain("title=");
    expect(pastilles()[1]).not.toContain('disabled=""');
  });

  it("la page de la vidéo transmet la raison à chaque pastille", () => {
    expect(readFileSync("src/app/(studio)/videos/[id]/page.tsx", "utf8")).toContain("raisonDeRefus: raisonDeRefus(x) ?? undefined");
  });
});
