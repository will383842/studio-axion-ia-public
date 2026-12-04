/**
 * Import manuel, lot 3 : service « créer le contenu importé ».
 * Cœur à dépendances injectées : aucun appel à Zernio, aucun interrupteur lu ou écrit, aucun réseau.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { Fichier } from "@/domaine/types";
import type { Visuel } from "@/domaine/visuels/visuel";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
const lot = vi.hoisted(() => ({ importerLot: vi.fn(), analyserLot: vi.fn() }));
vi.mock("@/services/epingles/import-lot", async (original) => ({ ...(await original<typeof import("@/services/epingles/import-lot")>()), importerLot: lot.importerLot, analyserLot: lot.analyserLot }));

const { importerContenuAvec } = await import("@/services/import-manuel-calendrier");
type Deps = import("@/services/import-manuel-calendrier").DepsImportManuel;

const LE = "2026-12-04T10:00:00.000Z";
const MO = 1024 * 1024;
function fichier(id: string, p: Partial<Fichier> = {}): Fichier {
  return { id, cleStockage: `studio/dev/entree/ent-1/${id}.jpg`, nom: `${id}.jpg`, mime: "image/jpeg", taille: 2 * MO, sha256: `sha-${id}`, largeur: 1080, hauteur: 1350, origine: "depot", statut: "pret", creeLe: LE, modifieLe: LE, ...p };
}

interface Faux { deps: Deps; visuels: Map<string, Visuel>; videos: string[]; textes: string[]; regardees: string[]; memo: Map<string, string>; demandes: { ids: string[]; entiteId: string }[] }
function faux(stock: Fichier[]): Faux {
  const visuels = new Map<string, Visuel>();
  const f: Faux = { visuels, videos: [], textes: [], regardees: [], memo: new Map(), demandes: [], deps: undefined as never };
  f.deps = {
    maintenant: () => LE,
    fichiers: async (ids, entiteId) => {
      f.demandes.push({ ids, entiteId });
      return ids.map((id) => {
        const x = stock.find((s) => s.id === id && s.cleStockage.split("/")[3] === entiteId);
        if (!x) throw new Error("FICHIER_INCONNU");
        return x;
      });
    },
    visuels: { obtenir: async (id) => visuels.get(id) ?? null, enregistrer: async (v) => void visuels.set(v.id, v) },
    creerVideo: async (_d, fic) => (f.videos.push(fic.id), { videoId: `v-${f.videos.length}` }),
    ecrireTexteKit: async (videoId, reseau, texte) => void f.textes.push(`${videoId}|${reseau}|${texte}`),
    cocherRegarde: async (videoId) => void f.regardees.push(videoId),
    memo: { lire: async (c) => f.memo.get(c), ecrire: async (c, v) => void f.memo.set(c, v) },
  };
  return f;
}
const BASE = { cle: "form-1", entiteId: "ent-1", titre: "Mon contenu", texte: "Un texte relu.", textesAlternatifs: ["Une image"] };

beforeEach(() => lot.importerLot.mockReset());

describe("images et PDF → Visuel importé", () => {
  it("une image seule : infographie validée, rendu construit sur la clé déposée", async () => {
    const f = faux([fichier("f-a")]);
    const r = await importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-a"], reseaux: ["instagram"], format: "fil" });
    expect(r.genre).toBe("visuel");
    const v = f.visuels.get((r as { visuelId: string }).visuelId)!;
    expect(v.famille).toBe("infographie");
    expect(v.statut).toBe("valide");
    expect(v.valideLe).toBe(LE);
    expect(v.importe).toEqual({ le: LE, fichierIds: ["f-a"] });
    expect(v.rendu?.pages).toEqual([{ index: 1, x1Cle: "studio/dev/entree/ent-1/f-a.jpg", x2Cle: "studio/dev/entree/ent-1/f-a.jpg" }]);
    expect(v.rendu?.vignetteCle).toBe("studio/dev/entree/ent-1/f-a.jpg");
    expect(v.coutCentimes).toBe(0);
    expect(v.reseaux).toEqual(["instagram"]);
  });

  it("un carrousel d'images : famille carrousel, pages dans l'ordre déposé, vignette = page 1", async () => {
    const f = faux([fichier("f-a"), fichier("f-b")]);
    const r = await importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-b", "f-a"], reseaux: ["instagram", "facebook"], format: "fil" });
    const v = f.visuels.get((r as { visuelId: string }).visuelId)!;
    expect(v.famille).toBe("carrousel");
    expect(v.rendu?.pages.map((p) => p.index)).toEqual([1, 2]);
    expect(v.rendu?.pages[0].x1Cle).toContain("f-b");
    expect(v.rendu?.vignetteCle).toBe(v.rendu?.pages[0].x1Cle);
  });

  it("un PDF pour LinkedIn : pdfCle posée", async () => {
    const f = faux([fichier("f-p", { mime: "application/pdf", cleStockage: "studio/dev/entree/ent-1/f-p.pdf", nom: "d.pdf", largeur: undefined, hauteur: undefined })]);
    const r = await importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-p"], reseaux: ["linkedin"], format: "fil" });
    const v = f.visuels.get((r as { visuelId: string }).visuelId)!;
    expect(v.famille).toBe("carrousel");
    expect(v.rendu?.pdfCle).toBe("studio/dev/entree/ent-1/f-p.pdf");
  });

  it("refuse (rien créé) un PDF sur Instagram, trop d'images, ou Pinterest mêlé aux autres réseaux", async () => {
    const f = faux([fichier("f-p", { mime: "application/pdf", cleStockage: "studio/dev/entree/ent-1/f-p.pdf", largeur: undefined, hauteur: undefined }), ...Array.from({ length: 11 }, (_, i) => fichier(`f-${i}`))]);
    await expect(importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-p"], reseaux: ["instagram"], format: "fil" })).rejects.toThrow(/JPG/);
    await expect(importerContenuAvec(f.deps, { ...BASE, fichierIds: Array.from({ length: 11 }, (_, i) => `f-${i}`), reseaux: ["facebook"], format: "fil" })).rejects.toThrow(/10 images/);
    await expect(importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-0"], reseaux: ["pinterest", "instagram"], format: "fil" })).rejects.toThrow(/Pinterest/);
    expect(f.visuels.size).toBe(0);
  });

  it("un fichier d'une autre entité est refusé : la relecture serveur passe par la voie commune", async () => {
    const f = faux([fichier("f-a", { cleStockage: "studio/dev/entree/autre/f-a.jpg" })]);
    await expect(importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-a"], reseaux: ["instagram"], format: "fil" })).rejects.toThrow();
    expect(f.visuels.size).toBe(0);
    expect(f.demandes[0]).toEqual({ ids: ["f-a"], entiteId: "ent-1" });
  });

  it("rejeu avec la même clé : même contenu, jamais deux", async () => {
    const f = faux([fichier("f-a")]);
    const a = await importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-a"], reseaux: ["instagram"], format: "fil" });
    const b = await importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-a"], reseaux: ["instagram"], format: "fil" });
    expect(b).toEqual(a);
    expect(f.visuels.size).toBe(1);
    const c = await importerContenuAvec(f.deps, { ...BASE, cle: "form-2", fichierIds: ["f-a"], reseaux: ["instagram"], format: "fil" });
    expect((c as { visuelId: string }).visuelId).not.toBe((a as { visuelId: string }).visuelId);
  });

  it("deux envois simultanés de la même clé ne créent qu'un contenu", async () => {
    const f = faux([fichier("f-a")]);
    const d = { ...BASE, fichierIds: ["f-a"], reseaux: ["instagram" as const], format: "fil" as const };
    await Promise.all([importerContenuAvec(f.deps, d), importerContenuAvec(f.deps, d)]);
    expect(f.visuels.size).toBe(1);
  });
});

describe("garde-fous de la saisie", () => {
  it("un visuel garde le texte et les mots-dièse saisis (rendus à l'appelant)", async () => {
    const f = faux([fichier("f-a")]);
    const r = await importerContenuAvec(f.deps, { ...BASE, texte: "  Mon texte  ", motsDiese: ["#a", " #b ", ""], fichierIds: ["f-a"], reseaux: ["instagram"], format: "fil" });
    expect(r).toMatchObject({ genre: "visuel", texte: "Mon texte", motsDiese: ["#a", "#b"] });
    // Rejeu : même contenu, mêmes textes.
    expect(await importerContenuAvec(f.deps, { ...BASE, texte: "  Mon texte  ", motsDiese: ["#a", " #b ", ""], fichierIds: ["f-a"], reseaux: ["instagram"], format: "fil" })).toEqual(r);
  });

  it("un fichier cité deux fois est refusé, sans rien créer", async () => {
    const f = faux([fichier("f-a"), fichier("f-b")]);
    await expect(importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-a", "f-b", "f-a"], reseaux: ["instagram"], format: "fil" })).rejects.toThrow(/plusieurs fois/);
    expect(f.visuels.size).toBe(0);
    expect(f.demandes).toHaveLength(0);
  });

  it("l'ordre des fichiers sans doublon est gardé", async () => {
    const f = faux([fichier("f-a"), fichier("f-b")]);
    const r = await importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-b", "f-a"], reseaux: ["instagram"], format: "fil" });
    expect(f.visuels.get((r as { visuelId: string }).visuelId)!.importe?.fichierIds).toEqual(["f-b", "f-a"]);
  });

  it("textes pour malvoyants : pas plus que de fichiers, 500 signes au plus", async () => {
    const f = faux([fichier("f-a")]);
    const d = { ...BASE, fichierIds: ["f-a"], reseaux: ["instagram" as const], format: "fil" as const };
    await expect(importerContenuAvec(f.deps, { ...d, textesAlternatifs: ["a", "b"] })).rejects.toThrow(/plus de textes/);
    await expect(importerContenuAvec(f.deps, { ...d, textesAlternatifs: ["x".repeat(501)] })).rejects.toThrow(/trop long/);
    expect(f.visuels.size).toBe(0);
    await expect(importerContenuAvec(f.deps, { ...d, textesAlternatifs: ["x".repeat(500)] })).resolves.toMatchObject({ genre: "visuel" });
  });
});

describe("vidéo → Video importée", () => {
  const video = (p: Partial<Fichier> = {}) => fichier("f-v", { mime: "video/mp4", cleStockage: "studio/dev/entree/ent-1/f-v.mp4", nom: "v.mp4", largeur: 1080, hauteur: 1920, dureeSec: 30, ...p });

  it("crée la vidéo, pose les textes dans le kit, coche « J'ai regardé »", async () => {
    const f = faux([video()]);
    const r = await importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-v"], reseaux: ["instagram", "linkedin"], format: "fil" });
    expect(r).toEqual({ genre: "video", videoId: "v-1" });
    expect(f.textes).toEqual(["v-1|instagram|Un texte relu.", "v-1|linkedin|Un texte relu."]);
    expect(f.regardees).toEqual(["v-1"]);
  });

  it("rejeu : une seule vidéo", async () => {
    const f = faux([video()]);
    const d = { ...BASE, fichierIds: ["f-v"], reseaux: ["instagram" as const], format: "fil" as const };
    const a = await importerContenuAvec(f.deps, d);
    expect(await importerContenuAvec(f.deps, d)).toEqual(a);
    expect(f.videos).toHaveLength(1);
  });

  it("échec partiel (coche « J'ai regardé » en panne) : le renvoi reprend la même vidéo et repose textes et coches", async () => {
    const f = faux([video()]);
    const d = { ...BASE, fichierIds: ["f-v"], reseaux: ["instagram" as const], format: "fil" as const };
    const cocher = f.deps.cocherRegarde;
    f.deps.cocherRegarde = async () => {
      throw new Error("panne");
    };
    await expect(importerContenuAvec(f.deps, d)).rejects.toThrow("panne");
    expect(f.regardees).toEqual([]);
    f.deps.cocherRegarde = cocher;
    expect(await importerContenuAvec(f.deps, d)).toEqual({ genre: "video", videoId: "v-1" });
    expect(f.videos).toHaveLength(1);
    expect(f.regardees).toEqual(["v-1"]);
    expect(f.textes).toEqual(["v-1|instagram|Un texte relu.", "v-1|instagram|Un texte relu."]);
  });

  it("un Reel trop long est refusé côté serveur, sans rien créer", async () => {
    const f = faux([video({ dureeSec: 90 })]);
    await expect(importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-v"], reseaux: ["facebook"], format: "reel" })).rejects.toThrow(/60 secondes/);
    expect(f.videos).toHaveLength(0);
  });

  it("une durée absente du fichier est complétée par la mesure du navigateur", async () => {
    const f = faux([video({ dureeSec: undefined })]);
    await importerContenuAvec(f.deps, { ...BASE, fichierIds: ["f-v"], reseaux: ["instagram"], format: "fil", mesures: [{ dureeSec: 12 }] });
    expect(f.videos).toEqual(["f-v"]);
  });
});

describe("Pinterest → épingle du lot d'épingles", () => {
  it("appelle importerLot une fois, sans rien créer d'autre", async () => {
    lot.analyserLot.mockResolvedValue({ ok: true, lignes: [] });
    lot.importerLot.mockResolvedValue({ crees: 1, creneauIds: ["cre_vis_ep-1"], rapport: { ok: true, lignes: [] } });
    const f = faux([fichier("f-a", { mime: "image/jpeg", largeur: 1000, hauteur: 1500 })]);
    const depsLot = {} as never;
    const r = await importerContenuAvec({ ...f.deps, lotEpingles: async () => depsLot }, { ...BASE, fichierIds: ["f-a"], reseaux: ["pinterest"], format: "fil", epingle: { compte: "compte-1", jourDepart: "2026-12-10", url: "https://axion-ia.fr/blog/x", tableau: "Tableau", texteAlternatif: "Alt", contenuIA: false } });
    expect(lot.importerLot).toHaveBeenCalledTimes(1);
    const [d, saisie] = lot.importerLot.mock.calls[0];
    expect(d).toBe(depsLot);
    expect(saisie.compte).toBe("compte-1");
    const ligne = JSON.parse(saisie.json).epingles[0];
    expect(ligne).toMatchObject({ titre: "Mon contenu", description: "Un texte relu.", url: "https://axion-ia.fr/blog/x", tableau: "Tableau", image: "f-a.jpg", contenuIA: false });
    expect(r).toMatchObject({ genre: "epingle", creneauIds: ["cre_vis_ep-1"] });
    expect(f.visuels.size).toBe(0);
  });

  it("sans branchement du lot d'épingles ou sans détails de l'épingle : refus clair", async () => {
    const f = faux([fichier("f-a", { largeur: 1000, hauteur: 1500 })]);
    const d = { ...BASE, fichierIds: ["f-a"], reseaux: ["pinterest" as const], format: "fil" as const };
    await expect(importerContenuAvec(f.deps, d)).rejects.toThrow(/épingle/i);
    await expect(importerContenuAvec({ ...f.deps, lotEpingles: async () => ({}) as never }, d)).rejects.toThrow(/épingle/i);
    expect(lot.importerLot).not.toHaveBeenCalled();
  });
});
