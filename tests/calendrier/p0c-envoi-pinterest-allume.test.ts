/**
 * P0c · l'aperçu d'une épingle programmée dit « Partira seule » seulement quand l'envoi Pinterest ET la publication
 * éditoriale sont allumés ; sinon « envoi éteint ». Les deux portes sont lues UNE fois par appel, et seulement s'il y a
 * une épingle dans la semaine. Dépôts en mémoire, aucun appel réseau.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const pinterest = vi.hoisted(() => ({ pinterestZernioActif: vi.fn() }));
const zernio = vi.hoisted(() => ({ publicationEditorialeAutorisee: vi.fn() }));
vi.mock("@/services/pinterest-zernio", () => ({ pinterestZernioActif: pinterest.pinterestZernioActif }));
vi.mock("@/services/zernio", () => ({ publicationEditorialeAutorisee: zernio.publicationEditorialeAutorisee }));

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { entreesAvecMedias } = await import("@/app/(studio)/calendrier/charger-medias");
const { apercuReseau } = await import("@/components/calendrier/apercu-reseau");

const AUJOURDHUI = "2029-12-30";
const PHRASE_ETEINT = "Programmé, envoi éteint : rien ne partira tant que l'envoi n'est pas allumé.";
const pub = { id: "p1", reseau: "pinterest", statut: "programmee", via: "zernio", date: "2030-01-02T09:00:00.000Z", texte: "Une épingle" };

beforeEach(() => {
  reinitialiserDepots();
  pinterest.pinterestZernioActif.mockReset();
  zernio.publicationEditorialeAutorisee.mockReset();
});

describe("P0c · « Partira seule » d'une épingle programmée", () => {
  it("les deux portes à true → la phrase contient « Partira seule » et l'entrée porte envoiAllume", async () => {
    pinterest.pinterestZernioActif.mockResolvedValue(true);
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    const [e] = await entreesAvecMedias([pub]);
    expect(e.envoiAllume).toBe(true);
    expect(apercuReseau(e, AUJOURDHUI).phraseEtat).toContain("Partira seule");
  });

  it("pinterestZernioActif false → « envoi éteint »", async () => {
    pinterest.pinterestZernioActif.mockResolvedValue(false);
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    const [e] = await entreesAvecMedias([pub]);
    expect(e.envoiAllume).toBe(false);
    expect(apercuReseau(e, AUJOURDHUI).phraseEtat).toBe(PHRASE_ETEINT);
  });

  it("publicationEditorialeAutorisee false → « envoi éteint »", async () => {
    pinterest.pinterestZernioActif.mockResolvedValue(true);
    zernio.publicationEditorialeAutorisee.mockResolvedValue(false);
    const [e] = await entreesAvecMedias([pub]);
    expect(apercuReseau(e, AUJOURDHUI).phraseEtat).toBe(PHRASE_ETEINT);
  });

  it("une lecture qui lève → éteint, et entreesAvecMedias ne lève pas", async () => {
    pinterest.pinterestZernioActif.mockRejectedValue(new Error("panne"));
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    const [e] = await entreesAvecMedias([pub]);
    expect(e.envoiAllume).toBe(false);
    expect(apercuReseau(e, AUJOURDHUI).phraseEtat).toBe(PHRASE_ETEINT);
  });

  it("Facebook seul → pinterestZernioActif jamais appelé, pas de champ envoiAllume", async () => {
    const fb = { id: "p2", reseau: "facebook", statut: "programmee", via: "zernio", date: pub.date, texte: "Un post" };
    const [e] = await entreesAvecMedias([fb]);
    expect(pinterest.pinterestZernioActif).not.toHaveBeenCalled();
    expect(zernio.publicationEditorialeAutorisee).not.toHaveBeenCalled();
    expect(e).not.toHaveProperty("envoiAllume");
  });

  it("deux épingles dans la même semaine → chaque porte lue une seule fois", async () => {
    pinterest.pinterestZernioActif.mockResolvedValue(true);
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    const [a, b] = await entreesAvecMedias([pub, { ...pub, id: "p2" }]);
    expect(pinterest.pinterestZernioActif).toHaveBeenCalledTimes(1);
    expect(zernio.publicationEditorialeAutorisee).toHaveBeenCalledTimes(1);
    expect(a.envoiAllume).toBe(true);
    expect(b.envoiAllume).toBe(true);
  });

  it("épingle en brouillon → « Ne partira pas tant que vous n'avez pas validé. » (inchangé)", async () => {
    pinterest.pinterestZernioActif.mockResolvedValue(true);
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    const [e] = await entreesAvecMedias([{ ...pub, statut: "brouillon" }]);
    expect(apercuReseau(e, AUJOURDHUI).phraseEtat).toBe("Ne partira pas tant que vous n'avez pas validé.");
  });
});
