/** D9 / ST-6 : les mesures du fichier (prises dans le navigateur) parviennent au serveur. Fichiers stockés SANS largeur ni hauteur (comme /api/depots). */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({ id: "s1" })) }));
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesParReseau: async () => ({}) }));
const fich = vi.hoisted(() => ({ liste: [] as unknown[] }));
vi.mock("@/services/fichiers", () => ({ fichiersEnvoyes: vi.fn(async () => fich.liste) }));
vi.mock("@/services/import-video-externe", () => ({ creerVideoImportee: vi.fn(async () => ({ videoId: "vid-1" })) }));
vi.mock("@/services/publications", () => ({ cocherAvantDePublier: vi.fn(async () => undefined), modifierTexteKit: vi.fn(async () => undefined) }));
vi.mock("@/services/zernio", () => ({ storiesActives: async () => true, publicationEditorialeAutorisee: async () => false }));
vi.mock("@/services/pinterest-zernio", () => ({ pinterestZernioActif: async () => true }));

import { reinitialiserDepots } from "@/donnees/memoire";
import { ajouterEntree, type SaisieEntree } from "@/app/(studio)/calendrier/actions/ajouter";

const fichier = (mime: string, id = "f1") => ({ id, nom: `${id}.bin`, mime, taille: 1000, cleStockage: `k/${id}`, sha256: `sha-${id}` });
const base = (cle: string): SaisieEntree => ({ jour: "2026-12-03", compteCible: "compte-studio", reseau: "instagram", fichierIds: ["f1"], entiteId: cle, cle });
beforeEach(() => { reinitialiserDepots(); vi.useFakeTimers({ now: new Date("2026-11-20T10:00:00Z") }); });

describe("ajouterEntree : mesures envoyées par le navigateur", () => {
  it("PNG 1080×1350 Instagram sans mesure stockée : sans `mesures` → « dimensions n’ont pas pu être lues » (rouge) ; avec → accepté", async () => {
    fich.liste = [fichier("image/png")];
    const sans = await ajouterEntree(base("m1"));
    expect(sans.ok).toBe(false);
    if (!sans.ok) expect(sans.message).toMatch(/dimensions n.ont pas pu être lues/i);
    const avec = await ajouterEntree({ ...base("m2"), mesures: [{ largeur: 1080, hauteur: 1350 }] });
    expect(avec.ok).toBe(true);
  });
  it("un Reel Instagram de 30 s passe ; un Reel Facebook de 90 s est refusé pour la durée", async () => {
    fich.liste = [fichier("video/mp4")];
    expect((await ajouterEntree({ ...base("m3"), format: "reel", mesures: [{ largeur: 1080, hauteur: 1920, dureeSec: 30 }] })).ok).toBe(true);
    const long = await ajouterEntree({ ...base("m4"), reseau: "facebook", format: "reel", mesures: [{ largeur: 1080, hauteur: 1920, dureeSec: 90 }] });
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.message).toMatch(/secondes/i);
  });
  it("des mesures absurdes (−1, 1e9, NaN) sont ignorées : refus « dimensions n’ont pas pu être lues »", async () => {
    fich.liste = [fichier("image/png")];
    for (const [i, m] of [{ largeur: -1, hauteur: -1 }, { largeur: 1e9, hauteur: 1e9 }, { largeur: Number.NaN, hauteur: 1350 }].entries()) {
      const r = await ajouterEntree({ ...base(`a${i}`), mesures: [m] });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/dimensions n.ont pas pu être lues/i);
    }
  });
  it("les mesures du fichier stocké restent prioritaires sur celles du navigateur", async () => {
    fich.liste = [{ ...fichier("image/png"), largeur: 1080, hauteur: 1350 }];
    expect((await ajouterEntree({ ...base("p1"), mesures: [{ largeur: 10, hauteur: 10 }] })).ok).toBe(true);
  });
  it("vidéo 1080×1920 de 20 s pour Pinterest : le contrôle des mesures passe (préalable de D10)", async () => {
    fich.liste = [fichier("video/mp4")];
    const r = await ajouterEntree({ ...base("pin1"), reseau: "pinterest", mesures: [{ largeur: 1080, hauteur: 1920, dureeSec: 20 }] });
    // Le contrôle des mesures ne doit pas refuser : tout refus éventuel vient d'ailleurs (épingle incomplète, D10).
    if (!r.ok) expect(r.message).not.toMatch(/dimensions n.ont pas pu|vertical/i);
  });
});
