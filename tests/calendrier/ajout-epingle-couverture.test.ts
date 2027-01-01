/** D10 : l'action relaie la couverture de l'épingle vidéo ; le serveur résout l'identifiant en clé (jamais une clé du navigateur). */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({ id: "s1" })) }));
vi.mock("@/app/(studio)/calendrier/charger-comptes", () => ({ comptesParReseau: async () => ({}) }));
vi.mock("@/services/pinterest-zernio", () => ({ pinterestZernioActif: async () => true }));
const etat = vi.hoisted(() => ({ importer: vi.fn(), fichiers: new Map<string, unknown>() }));
vi.mock("@/services/import-manuel-calendrier", () => ({ importerContenuManuel: etat.importer }));
vi.mock("@/services/fichiers", () => ({
  fichiersEnvoyes: vi.fn(async (ids: string[]) => ids.map((id) => { const f = etat.fichiers.get(id); if (!f) throw new Error("FICHIER_INCONNU"); return f; })),
}));

import { reinitialiserDepots } from "@/donnees/memoire";
import { ajouterEntree, type SaisieEntree } from "@/app/(studio)/calendrier/actions/ajouter";

const EP = { compte: "c", jourDepart: "2099-01-05", url: "https://axion-ia.com/a", tableau: "Idées", texteAlternatif: "Alt", contenuIA: false };
const saisie = (cle: string, epingle: SaisieEntree["epingle"]): SaisieEntree => ({ jour: "2099-01-05", compteCible: "c", reseau: "pinterest", fichierIds: ["f-v"], entiteId: cle, cle, epingle });
beforeEach(() => {
  reinitialiserDepots();
  etat.importer.mockReset();
  etat.importer.mockResolvedValue({ genre: "video", videoId: "v1" });
  etat.fichiers.clear();
  etat.fichiers.set("f-c", { id: "f-c", mime: "image/jpeg", cleStockage: "studio/dev/entree/e/f-c.jpg" });
  etat.fichiers.set("f-t", { id: "f-t", mime: "video/mp4", cleStockage: "studio/dev/entree/e/f-t.mp4" });
});

describe("ajouterEntree : couverture d'une épingle vidéo", () => {
  it("vignetteFichierId → vignetteCle (clé relue côté serveur), l'identifiant n'est pas transmis", async () => {
    await ajouterEntree(saisie("c1", { ...EP, vignetteFichierId: "f-c" }));
    const d = etat.importer.mock.calls[0][0];
    expect(d.epingle.vignetteCle).toBe("studio/dev/entree/e/f-c.jpg");
    expect(d.epingle.vignetteFichierId).toBeUndefined();
  });
  it("une clé envoyée par le navigateur est ignorée", async () => {
    await ajouterEntree(saisie("c2", { ...EP, vignetteCle: "studio/dev/autre/secret.jpg" } as never));
    expect(etat.importer.mock.calls[0][0].epingle.vignetteCle).toBeUndefined();
  });
  it("couverture qui n'est pas une image : refus clair, rien n'est importé", async () => {
    const r = await ajouterEntree(saisie("c3", { ...EP, vignetteFichierId: "f-t" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/image de couverture/);
    expect(etat.importer).not.toHaveBeenCalled();
  });
});
