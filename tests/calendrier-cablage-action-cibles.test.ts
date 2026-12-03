/** Action « enregistrer les cibles par format » : session exigée, valeurs bornées, bonne clé de paramètre. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ecrireParametre = vi.fn(async () => undefined);
const exigerSession = vi.fn(async () => ({}));
vi.mock("@/services/auth", () => ({ exigerSession: () => exigerSession() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/_commun", async (o) => ({ ...(await o<typeof import("@/services/_commun")>()), ecrireParametre: (...a: unknown[]) => (ecrireParametre as (...x: unknown[]) => unknown)(...a), journaliser: vi.fn(async () => undefined), lireParametre: vi.fn(async (_c: string, d: unknown) => d) }));

const { enregistrerCiblesFormatAction } = await import("@/app/(studio)/calendrier/actions/cibles-format");

beforeEach(() => {
  ecrireParametre.mockClear();
  exigerSession.mockReset();
  exigerSession.mockResolvedValue({});
});

describe("enregistrerCiblesFormatAction", () => {
  it("sans session : rien n'est écrit", async () => {
    exigerSession.mockRejectedValue(new Error("pas de session"));
    await expect(enregistrerCiblesFormatAction({ carrouselsInstagram: 5 })).rejects.toThrow();
    expect(ecrireParametre).not.toHaveBeenCalled();
  });

  it("écrit sous la clé calendrier.ciblesFormat des valeurs bornées de 0 à 99", async () => {
    const r = await enregistrerCiblesFormatAction({ carrouselsInstagram: 500, infographiesLinkedin: -3, carrouselsLinkedin: 2, carrousels: 7, epinglesPinterest: "12", inconnue: 4 });
    expect(r.ok).toBe(true);
    expect(ecrireParametre).toHaveBeenCalledTimes(1);
    const [cle, valeur] = ecrireParametre.mock.calls[0] as unknown as [string, Record<string, number>];
    expect(cle).toBe("calendrier.ciblesFormat");
    expect(valeur.epinglesPinterest).toBe(12);
    expect(valeur.carrouselsInstagram).toBe(1); // 500 illisible : valeur de départ
    expect(valeur.infographiesLinkedin).toBe(1); // -3 illisible : valeur de départ
    // l'ancienne cible « tous réseaux » reçoit la SOMME des cibles par réseau de sa famille (retour à la version précédente)
    expect(valeur.carrousels).toBe(4); // Instagram 1 (départ) + LinkedIn 2 + TikTok 1 (départ) + Facebook 0
    expect(valeur.infographies).toBe(2); // LinkedIn 1 (départ) + Pinterest 1 + Instagram 0 + Facebook 0
    expect(valeur.infographiesAnimees).toBe(1); // LinkedIn 1 + les autres 0
    expect(valeur.videosCourtes).toBe(0);
    expect(valeur).toHaveProperty("animeesTiktok"); // les nouvelles clés par réseau sont enregistrées
    expect(valeur).not.toHaveProperty("inconnue");
    for (const v of Object.values(valeur)) expect(v >= 0 && v <= 99).toBe(true);
  });

  it("entrée invalide (null, texte, tableau) : valeurs de départ, jamais d'exception", async () => {
    for (const brut of [null, "n'importe quoi", [1, 2]]) {
      const r = await enregistrerCiblesFormatAction(brut);
      expect(r.ok).toBe(true);
    }
    expect(ecrireParametre).toHaveBeenCalledTimes(3);
  });
});
