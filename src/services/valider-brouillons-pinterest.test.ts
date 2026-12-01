import { describe, expect, it } from "vitest";
import type { Depot } from "@/domaine/depots";
import type { Publication } from "@/domaine/types";
import type { Visuel } from "@/domaine/visuels/visuel";
import { validerBrouillonsPinterest } from "./valider-brouillons-pinterest";

/** Dépôt en mémoire minimal : le service ne reçoit que l'interface `Depot`, aucun dépôt réel n'entre dans le test. */
class DepotEnMemoire<T extends { id: string }> implements Depot<T> {
  private readonly table = new Map<string, T>();

  constructor(initiales: T[] = []) {
    for (const e of initiales) this.table.set(e.id, structuredClone(e));
  }

  async lister(filtre?: (e: T) => boolean): Promise<T[]> {
    return [...this.table.values()].filter((e) => !filtre || filtre(e)).map((e) => structuredClone(e));
  }

  async obtenir(id: string): Promise<T | null> {
    const e = this.table.get(id);
    return e ? structuredClone(e) : null;
  }

  async trouver(filtre: (e: T) => boolean): Promise<T | null> {
    for (const e of this.table.values()) if (filtre(e)) return structuredClone(e);
    return null;
  }

  async enregistrer(entite: T): Promise<T> {
    this.table.set(entite.id, structuredClone(entite));
    return structuredClone(entite);
  }

  async modifier(id: string, patch: Partial<T>): Promise<T> {
    const actuelle = this.table.get(id);
    if (!actuelle) throw new Error(`Introuvable : ${id}`);
    const suivante = { ...actuelle, ...structuredClone(patch) } as T;
    this.table.set(id, suivante);
    return structuredClone(suivante);
  }

  async supprimer(id: string): Promise<boolean> {
    return this.table.delete(id);
  }

  async compter(filtre?: (e: T) => boolean): Promise<number> {
    return [...this.table.values()].filter((e) => !filtre || filtre(e)).length;
  }
}

const CREE = "2026-11-01T10:00:00.000Z";
/** 2 décembre 2026, 10 h à Paris (UTC+1 en hiver). */
const MAINTENANT = "2026-12-02T09:00:00.000Z";

function visuel(id: string, options: { image?: boolean; titre?: string } = {}): Visuel {
  const image = options.image !== false;
  return {
    id,
    famille: "epingle",
    titre: options.titre ?? `Épingle ${id}`,
    entree: { type: "session" },
    statut: "valide",
    modeTexte: "import",
    versionSpec: 1,
    coutCentimes: 0,
    creeLe: CREE,
    modifieLe: CREE,
    ...(image
      ? {
          epingle: {
            titre: options.titre ?? `Épingle ${id}`,
            lien: "https://axion-ia.com/fr/formations",
            texteAlternatif: "Une épingle",
            contenuIA: false,
            cle: `ep-${id}`,
            image: { cle: `images/${id}.jpg`, largeur: 1000, hauteur: 1500, mime: "image/jpeg" as const, sha256: "a".repeat(64), taille: 1234 },
          },
        }
      : {}),
  };
}

function publication(id: string, visuelId: string, date: string, texte: string, statut: Publication["statut"] = "brouillon"): Publication {
  return { id, visuelId, reseau: "pinterest", statut, via: "manuel", date, texte, creeLe: CREE, modifieLe: CREE };
}

function preparer(publications: Publication[], visuels: Visuel[]) {
  const d = { publications: new DepotEnMemoire(publications), visuels: new DepotEnMemoire(visuels) };
  return validerBrouillonsPinterest(d, { maintenant: MAINTENANT, joursMax: 7, validePar: "will" }).then((resultats) => ({ d, resultats }));
}

describe("validerBrouillonsPinterest", () => {
  it("laisse un brouillon sans légende", async () => {
    const p = publication("pub-sans-legende", "vis-sans-legende", "2026-12-03T09:00:00.000Z", "   ");
    const { d, resultats } = await preparer([p], [visuel("vis-sans-legende")]);

    expect(resultats).toEqual([{ cle: "pub-sans-legende", etat: "laissee", raison: "Légende vide : rien n'est validé." }]);
    expect((await d.publications.obtenir(p.id))?.statut).toBe("brouillon");
  });

  it("laisse un brouillon sans image", async () => {
    const p = publication("pub-sans-image", "vis-sans-image", "2026-12-03T09:00:00.000Z", "Une légende");
    const { d, resultats } = await preparer([p], [visuel("vis-sans-image", { image: false })]);

    expect(resultats).toEqual([{ cle: "pub-sans-image", etat: "laissee", raison: "Image absente : rien n'est validé." }]);
    expect((await d.publications.obtenir(p.id))?.statut).toBe("brouillon");
  });

  it("laisse un brouillon dont l'heure est passée", async () => {
    // 8 h UTC = 9 h à Paris, avant MAINTENANT (10 h à Paris).
    const p = publication("pub-passee", "vis-passee", "2026-12-02T08:00:00.000Z", "Une légende");
    const { d, resultats } = await preparer([p], [visuel("vis-passee")]);

    expect(resultats).toEqual([{ cle: "pub-passee", etat: "laissee", raison: "Heure passée : rien n'est validé." }]);
    expect((await d.publications.obtenir(p.id))?.statut).toBe("brouillon");
  });

  it("ne valide qu'une seule formation IA à ville par jour", async () => {
    const premiere = publication("pub-formation-1", "vis-formation-1", "2026-12-03T09:00:00.000Z", "Formation IA à Lyon : inscrivez-vous.");
    const seconde = publication("pub-formation-2", "vis-formation-2", "2026-12-03T10:00:00.000Z", "Formation IA à Lyon : une deuxième épingle.");
    const { d, resultats } = await preparer(
      [premiere, seconde],
      [visuel("vis-formation-1"), visuel("vis-formation-2")],
    );

    expect(resultats).toEqual([
      { cle: "pub-formation-1", etat: "validee", raison: "Légende et image présentes, heure à venir : programmée." },
      { cle: "pub-formation-2", etat: "laissee", raison: "Une autre « Formation IA à <ville> » est déjà validée ce jour-là : celle-ci reste brouillon." },
    ]);
    expect((await d.publications.obtenir(premiere.id))?.statut).toBe("programmee");
    expect((await d.publications.obtenir(seconde.id))?.statut).toBe("brouillon");
  });

  it("ne valide qu'une seule photo du fondateur par jour", async () => {
    const premiere = publication("pub-photo-1", "vis-photo-1", "2026-12-03T09:00:00.000Z", "Photo du fondateur au bureau.");
    const seconde = publication("pub-photo-2", "vis-photo-2", "2026-12-03T10:00:00.000Z", "Photo du fondateur en formation.");
    const { d, resultats } = await preparer([premiere, seconde], [visuel("vis-photo-1"), visuel("vis-photo-2")]);

    expect(resultats.map((r) => [r.cle, r.etat])).toEqual([
      ["pub-photo-1", "validee"],
      ["pub-photo-2", "laissee"],
    ]);
    expect((await d.publications.obtenir(premiere.id))?.statut).toBe("programmee");
    expect((await d.publications.obtenir(seconde.id))?.statut).toBe("brouillon");
  });

  it("rejoué, ne valide rien de plus", async () => {
    const premiere = publication("pub-formation-1", "vis-formation-1", "2026-12-03T09:00:00.000Z", "Formation IA à Lyon.");
    const seconde = publication("pub-formation-2", "vis-formation-2", "2026-12-03T10:00:00.000Z", "Formation IA à Lyon, bis.");
    const publications = new DepotEnMemoire([premiere, seconde]);
    const visuels = new DepotEnMemoire([visuel("vis-formation-1"), visuel("vis-formation-2")]);
    const d = { publications, visuels };

    const premier = await validerBrouillonsPinterest(d, { maintenant: MAINTENANT, joursMax: 7, validePar: "will" });
    const second = await validerBrouillonsPinterest(d, { maintenant: MAINTENANT, joursMax: 7, validePar: "will" });

    expect(premier.filter((r) => r.etat === "validee")).toHaveLength(1);
    expect(second.filter((r) => r.etat === "validee")).toHaveLength(0);
    expect(second).toEqual([
      { cle: "pub-formation-2", etat: "laissee", raison: "Une autre « Formation IA à <ville> » est déjà validée ce jour-là : celle-ci reste brouillon." },
    ]);
    expect((await publications.obtenir(premiere.id))?.statut).toBe("programmee");
    expect((await publications.obtenir(seconde.id))?.statut).toBe("brouillon");
  });
});
