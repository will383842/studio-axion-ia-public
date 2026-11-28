/**
 * P0a · l'aperçu d'une épingle montre le nom de son tableau : la publication porte `canalId` (« <compte>:pin:<idTableau> »)
 * mais pas `canalNom` ; le nom du tableau est lu dans les canaux Zernio enregistrés. Dépôts en mémoire, aucun appel réseau.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const zernio = vi.hoisted(() => ({ canauxZernioEnregistres: vi.fn() }));
vi.mock("@/services/comptes-envoi-zernio", () => ({ canauxZernioEnregistres: zernio.canauxZernioEnregistres }));

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { entreesAvecMedias } = await import("@/app/(studio)/calendrier/charger-medias");
const { nomTableauPinterest } = await import("@/components/calendrier/apercu-reseau");
const { ApercuEpingle } = await import("@/components/visuels/ApercuEpingle");

const pub = { id: "p1", reseau: "pinterest", statut: "programmee", via: "zernio", date: "2030-01-02T09:00:00.000Z", texte: "Une épingle", canalId: "acc1:pin:b1" };
const canal = { id: "acc1:pin:b1", nom: "axion_ia · Idées pour PME", service: "pinterest", organisationId: "o", deconnecte: false };
const enregistres = (canaux: unknown[]) => ({ lusLe: "2030-01-01T00:00:00.000Z", canaux });

beforeEach(() => {
  reinitialiserDepots();
  zernio.canauxZernioEnregistres.mockReset();
});

describe("P0a · tableau de l'épingle dans l'entrée du calendrier", () => {
  it("canal trouvé → tableauPinterest est le nom du tableau (après le compte)", async () => {
    zernio.canauxZernioEnregistres.mockResolvedValue(enregistres([canal]));
    const [e] = await entreesAvecMedias([pub]);
    expect(e.tableauPinterest).toBe("Idées pour PME");
  });

  it("un nom qui contient « · » garde tout ce qui suit le compte", async () => {
    zernio.canauxZernioEnregistres.mockResolvedValue(enregistres([{ ...canal, nom: "axion_ia · Outils · Astuces" }]));
    const [e] = await entreesAvecMedias([pub]);
    expect(e.tableauPinterest).toBe("Outils · Astuces");
  });

  it("canalId absent → pas de tableauPinterest, lecture des canaux inutile", async () => {
    zernio.canauxZernioEnregistres.mockResolvedValue(enregistres([canal]));
    const [e] = await entreesAvecMedias([{ ...pub, canalId: undefined }]);
    expect(e.tableauPinterest).toBeUndefined();
    expect(zernio.canauxZernioEnregistres).not.toHaveBeenCalled();
  });

  it("canalId inconnu → pas de tableauPinterest, et jamais l'identifiant brut", async () => {
    zernio.canauxZernioEnregistres.mockResolvedValue(enregistres([canal]));
    const [e] = await entreesAvecMedias([{ ...pub, canalId: "acc1:pin:inconnu" }]);
    expect(e.tableauPinterest).toBeUndefined();
    expect(JSON.stringify(e)).not.toContain("acc1:pin:inconnu");
  });

  it("canaux jamais enregistrés (null) ou lecture en échec → pas de tableauPinterest, aucune exception", async () => {
    zernio.canauxZernioEnregistres.mockResolvedValue(null);
    expect((await entreesAvecMedias([pub]))[0].tableauPinterest).toBeUndefined();
    zernio.canauxZernioEnregistres.mockRejectedValue(new Error("panne"));
    await expect(entreesAvecMedias([pub])).resolves.toHaveLength(1);
    expect((await entreesAvecMedias([pub]))[0].tableauPinterest).toBeUndefined();
  });

  it("facebook : aucun tableauPinterest, canalNom intact, et jamais de lecture sans épingle", async () => {
    const fb = { id: "p2", reseau: "facebook", statut: "programmee", via: "zernio", date: pub.date, texte: "Un post", canalId: "acc1:fb:1", canalNom: "Ma page" };
    const [e] = await entreesAvecMedias([fb]);
    expect(e.tableauPinterest).toBeUndefined();
    expect(e.canalNom).toBe("Ma page");
    expect(zernio.canauxZernioEnregistres).not.toHaveBeenCalled();
  });

  it("deux épingles dans la même semaine → les canaux ne sont lus qu'une fois", async () => {
    zernio.canauxZernioEnregistres.mockResolvedValue(enregistres([canal]));
    const [a, b] = await entreesAvecMedias([pub, { ...pub, id: "p2" }]);
    expect(a.tableauPinterest).toBe("Idées pour PME");
    expect(b.tableauPinterest).toBe("Idées pour PME");
    expect(zernio.canauxZernioEnregistres).toHaveBeenCalledTimes(1);
  });
});

describe("nomTableauPinterest (fonction pure)", () => {
  it("canalId absent, vide ou sans « :pin: » → undefined", () => {
    expect(nomTableauPinterest(undefined, [canal])).toBeUndefined();
    expect(nomTableauPinterest("", [canal])).toBeUndefined();
    expect(nomTableauPinterest("acc1", [canal])).toBeUndefined();
  });

  it("canaux absents ou d'un autre service → undefined", () => {
    expect(nomTableauPinterest("acc1:pin:b1", undefined)).toBeUndefined();
    expect(nomTableauPinterest("acc1:pin:b1", [{ ...canal, service: "facebook" }])).toBeUndefined();
  });

  it("nom sans « · » ou vide après le compte → undefined", () => {
    expect(nomTableauPinterest("acc1:pin:b1", [{ ...canal, nom: "axion_ia" }])).toBeUndefined();
    expect(nomTableauPinterest("acc1:pin:b1", [{ ...canal, nom: "axion_ia ·  " }])).toBeUndefined();
  });
});

describe("ApercuEpingle · nom du tableau", () => {
  const base = {
    imageUrl: "https://exemple.fr/img/epingle.png",
    titre: "Cinq idées pour un jardin sobre",
    description: "Une courte description du jardin.",
    texteAlternatif: "Un balcon fleuri vu de face, avec trois bacs en bois.",
    lien: "https://exemple.fr/blog/jardin-sobre",
    contenuIA: false,
    domaine: "exemple.fr",
  };

  it("un nom de 200 caractères est rendu en entier", () => {
    const long = "T".repeat(200);
    const h = renderToStaticMarkup(createElement(ApercuEpingle, { ...base, tableau: long }));
    expect(h).toContain(long);
  });

  it("tableau inconnu → « Tableau : — »", () => {
    const h = renderToStaticMarkup(createElement(ApercuEpingle, { ...base, tableau: "—" }));
    expect(h).toContain("Tableau :");
    expect(h).toContain("—");
  });
});
