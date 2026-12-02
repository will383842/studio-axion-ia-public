/** Le genre d'une épingle importée est déduit (photo de Will, formation IA, autre) et nourrit la planification. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "./helpers/next-mocks";
import { genreDeLEpingle } from "@/domaine/epingles/genre-epingle";
import type { CanalPublication } from "@/fournisseurs/types";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots, appliquerLot } = await import("@/donnees/memoire");
const { analyserLot, importerLot } = await import("@/services/epingles/import-lot");
const { sousVerrou } = await import("@/services/_commun");

describe("genreDeLEpingle", () => {
  it("photo de Will, avec accents et casse", () => {
    expect(genreDeLEpingle({ titre: "Photo de Will au bureau" })).toBe("photo-will");
    expect(genreDeLEpingle({ texteAlternatif: "Portrait du fondateur" })).toBe("photo-will");
  });
  it("photo de Williams Jullin", () => {
    expect(genreDeLEpingle({ titre: "Photo de Williams Jullin" })).toBe("photo-will");
    expect(genreDeLEpingle({ titre: "Portrait de Williams" })).toBe("photo-will");
  });
  it("formation IA : toute formation IA compte (comme les brouillons)", () => {
    expect(genreDeLEpingle({ titre: "Formation IA à Lyon" })).toBe("formation-ville");
    expect(genreDeLEpingle({ titre: "Formation IA à distance" })).toBe("formation-ville");
    expect(genreDeLEpingle({ titre: "Formation IA Lyon" })).toBe("formation-ville");
    expect(genreDeLEpingle({ titre: "Formation IA pour dirigeants" })).toBe("formation-ville");
  });
  it("sans indice : autre", () => {
    expect(genreDeLEpingle({ titre: "Guide des outils" })).toBe("autre");
    expect(genreDeLEpingle({})).toBe("autre");
  });
});

/* --- analyserLot : au plus une formation et une photo de Will par jour --- */
function png(l: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, l);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
const COMPTE = "compte-pin";
const IDEES = `${COMPTE}:pin:111`;
const CANAUX: CanalPublication[] = [{ id: IDEES, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false }];
let images: Record<string, { cle: string; debut: Uint8Array; taille: number; sha256: string }>;
const ligne = (n: number, titre: string) => ({ titre, description: `Description ${n}`, url: `https://axion-ia.com/page-${n}`, tableau: "Idées", texteAlternatif: `Alt ${n}`, contenuIA: false, image: `img${n}.png` });
const json = (...l: unknown[]) => JSON.stringify({ version: 1, epingles: l });
const deposer = (n: number) => { images[`img${n}.png`] = { cle: `epingles/pinterest/2x3/img${n}.png`, debut: png(1000, 1500), taille: 4000, sha256: String(n).padStart(64, "0") }; };
const saisie = (j: string) => ({ json: j, compte: COMPTE, jourDepart: "2099-01-05", heures: ["08:30", "12:30", "17:30", "21:00"] });
function deps() {
  const d = depots();
  return {
    maintenant: () => "2098-12-01T08:00:00.000Z",
    domaineSite: async () => "axion-ia.com",
    canaux: async () => CANAUX,
    heuresCadence: async () => ({ heures: ["08:30", "12:30", "17:30", "21:00"], ecartMinMinutes: 210 }),
    image: async (nom: string) => images[nom] ?? null,
    appliquerLot,
    verrou: sousVerrou,
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}
beforeEach(() => { reinitialiserDepots(); images = {}; vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test"))); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("analyserLot : variété par jour", () => {
  it("2 formations + 2 photos de Will, un créneau déjà pris par une photo de Will : jamais 2 formations ni 2 photos le même jour", async () => {
    for (let n = 1; n <= 5; n++) deposer(n);
    const premier = await importerLot(deps(), saisie(json(ligne(1, "Photo de Will au bureau"))));
    expect(premier.crees).toBe(1);
    const r = await analyserLot(deps(), saisie(json(
      ligne(2, "Formation IA à Lyon"),
      ligne(3, "Formation IA à distance"),
      ligne(4, "Photo de Williams Jullin"),
      ligne(5, "Portrait du fondateur"),
    )));
    expect(r.ok).toBe(true);
    const placees = r.lignes.map((l) => ({ numero: l.numero, jour: l.placement?.jour }));
    expect(placees.every((p) => p.jour)).toBe(true);
    const jourPhotoOccupe = "2099-01-05";
    const formations = placees.filter((p) => p.numero === 1 || p.numero === 2).map((p) => p.jour);
    const photos = placees.filter((p) => p.numero === 3 || p.numero === 4).map((p) => p.jour);
    expect(new Set(formations).size).toBe(2);
    expect(new Set(photos).size).toBe(2);
    expect(photos).not.toContain(jourPhotoOccupe);
  });
});
