/**
 * P0c · l'aperçu d'une épingle programmée dit « Partira seule » seulement quand l'envoi Pinterest ET la publication
 * éditoriale sont allumés ; sinon « envoi éteint ». Les deux portes sont lues UNE fois par appel, et seulement s'il y a
 * une épingle dans la semaine. Dépôts en mémoire, aucun appel réseau.
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("server-only", () => ({}));

const pinterest = vi.hoisted(() => ({ pinterestZernioActif: vi.fn() }));
const zernio = vi.hoisted(() => ({ publicationEditorialeAutorisee: vi.fn(), cleZernioPresente: vi.fn() }));
vi.mock("@/services/pinterest-zernio", () => ({ pinterestZernioActif: pinterest.pinterestZernioActif }));
vi.mock("@/services/zernio", () => ({ publicationEditorialeAutorisee: zernio.publicationEditorialeAutorisee, cleZernioPresente: zernio.cleZernioPresente }));

// Espion du repli : seul `entreeDepuisPublication` est doublé, `apercuReseau` reste la vraie fonction.
const espion = vi.hoisted(() => ({ entree: undefined as unknown as Mock }));
vi.mock("@/components/calendrier/apercu-reseau", async (importOriginal) => {
  const reel = await importOriginal<typeof import("@/components/calendrier/apercu-reseau")>();
  espion.entree = vi.fn(reel.entreeDepuisPublication);
  return { ...reel, entreeDepuisPublication: (...a: Parameters<typeof reel.entreeDepuisPublication>) => espion.entree(...a) };
});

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
  zernio.cleZernioPresente.mockReset();
  zernio.cleZernioPresente.mockReturnValue(true);
  espion.entree.mockClear();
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

  it("clé Zernio absente → éteint, et les deux portes ne sont pas lues", async () => {
    zernio.cleZernioPresente.mockReturnValue(false);
    pinterest.pinterestZernioActif.mockResolvedValue(true);
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    const [e] = await entreesAvecMedias([pub]);
    expect(e.envoiAllume).toBe(false);
    expect(apercuReseau(e, AUJOURDHUI).phraseEtat).toBe(PHRASE_ETEINT);
    expect(pinterest.pinterestZernioActif).not.toHaveBeenCalled();
    expect(zernio.publicationEditorialeAutorisee).not.toHaveBeenCalled();
  });

  it("une porte qui ne répond jamais → éteint en ~500 ms et la liste est rendue", async () => {
    pinterest.pinterestZernioActif.mockImplementation(() => new Promise(() => {}));
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    const debut = Date.now();
    const [e] = await entreesAvecMedias([pub]);
    expect(e.envoiAllume).toBe(false);
    expect(apercuReseau(e, AUJOURDHUI).phraseEtat).toBe(PHRASE_ETEINT);
    expect(Date.now() - debut).toBeLessThan(3000);
  });

  it("une porte qui lève de façon synchrone → éteint, sans exception", async () => {
    pinterest.pinterestZernioActif.mockImplementation(() => {
      throw new Error("panne synchrone");
    });
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    const [e] = await entreesAvecMedias([pub]);
    expect(e.envoiAllume).toBe(false);
    expect(apercuReseau(e, AUJOURDHUI).phraseEtat).toBe(PHRASE_ETEINT);
  });

  it("repli du catch extérieur → l'entrée de secours de l'épingle porte envoiAllume", async () => {
    pinterest.pinterestZernioActif.mockResolvedValue(true);
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    espion.entree.mockImplementationOnce(() => {
      throw new Error("panne");
    });
    const [e] = await entreesAvecMedias([pub]);
    expect(espion.entree).toHaveBeenCalledTimes(2);
    expect(e.envoiAllume).toBe(true);
  });

  it("semaine mixte Pinterest + Facebook, tout allumé → épingle allumée, Facebook sans champ", async () => {
    pinterest.pinterestZernioActif.mockResolvedValue(true);
    zernio.publicationEditorialeAutorisee.mockResolvedValue(true);
    const fb = { id: "p2", reseau: "facebook", statut: "programmee", via: "zernio", date: pub.date, texte: "Un post" };
    const [epingle, reseauSocial] = await entreesAvecMedias([pub, fb]);
    expect(epingle.envoiAllume).toBe(true);
    expect(reseauSocial).not.toHaveProperty("envoiAllume");
  });
});
