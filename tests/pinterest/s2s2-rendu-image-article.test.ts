/**
 * Image d'épingle d'article (S2s-2) : le service demande un rendu `image-fixe` vers `TableauEpingleArticle`,
 * 1000 × 1500 ; les règles recopiées sont celles du gabarit, prix et mots interdits refusés AVANT toute soumission ;
 * mesures contrôlées, échec et délai remontent. Aucun appel réel (service injecté).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { EtatRendu, ServiceRendu } from "../../src/fournisseurs/types";
import {
  COMPOSITION_EPINGLE_ARTICLE,
  HAUTEUR_EPINGLE_ARTICLE,
  LARGEUR_EPINGLE_ARTICLE,
  MOTS_TITRE_MAX,
  SIGNES_PIED_MAX,
  SIGNES_TITRE_MAX,
  VERSION_EPINGLE_ARTICLE,
  controlerImageArticle,
  demandeImageArticle,
  motCleImageArticle,
  proprietesImageArticle,
  rendreImageArticle,
  type EntreeImageArticle,
} from "../../src/services/epingles/rendu-image-article";
import {
  controlerEpingleArticle,
  DIMENSIONS_EPINGLE_ARTICLE,
  MOTS_TITRE_MAX as MOTS_TITRE_GABARIT,
  SIGNES_PIED_MAX as SIGNES_PIED_GABARIT,
  SIGNES_TITRE_MAX as SIGNES_TITRE_GABARIT,
  VERSION_EPINGLE_ARTICLE as VERSION_GABARIT,
  type ProprietesEpingleArticle,
} from "../../studio-rendu/compositions/commune/epingle-article/plan";

vi.mock("server-only", () => ({}));

const sortie = { urlDepot: "https://depot.test/x", cle: "studio/test/epingles/x.png" };
const entree: EntreeImageArticle = { titre: "Gagner une heure par jour sur vos devis", pied: "axion-ia.com" };
const attendreJamais = async () => {};
const maintenantFixe = () => 0;

describe("service : règles et demande de rendu", () => {
  it("les règles du service sont celles du gabarit, mêmes constantes", () => {
    const cas: EntreeImageArticle[] = [
      { titre: "Une astuce simple pour ranger son bureau", pied: "axion-ia.com" },
      { titre: Array.from({ length: 15 }, (_, i) => `m${i}`).join(" "), pied: "axion-ia.com" },
      { titre: "a".repeat(101), pied: "axion-ia.com" },
      { titre: "   ", pied: "axion-ia.com" },
      { titre: "Une astuce simple", pied: " " },
      { titre: "Une astuce simple", pied: "x".repeat(41) },
    ];

    expect(LARGEUR_EPINGLE_ARTICLE).toBe(1000);
    expect(HAUTEUR_EPINGLE_ARTICLE).toBe(1500);
    expect({ largeur: LARGEUR_EPINGLE_ARTICLE, hauteur: HAUTEUR_EPINGLE_ARTICLE }).toEqual(DIMENSIONS_EPINGLE_ARTICLE);
    expect(MOTS_TITRE_MAX).toBe(MOTS_TITRE_GABARIT);
    expect(SIGNES_TITRE_MAX).toBe(SIGNES_TITRE_GABARIT);
    expect(SIGNES_PIED_MAX).toBe(SIGNES_PIED_GABARIT);
    expect(VERSION_EPINGLE_ARTICLE).toBe(VERSION_GABARIT);

    for (const c of cas) {
      const mot = c.titre.split(/\s+/).find((m) => /[\p{L}\p{N}]/u.test(m)) ?? "x";
      const gabarit = controlerEpingleArticle({ version: VERSION_GABARIT, titre: c.titre, motCle: mot, pied: c.pied }).filter((m) => !/mot-clé/.test(m));
      expect(controlerImageArticle(c).length > 0, JSON.stringify(c)).toBe(gabarit.length > 0);
    }
  });

  it("propriétés : mot-clé demandé (autre casse) ou plus long mot, acceptées par le gabarit", () => {
    const demandees = proprietesImageArticle({ titre: "Vos réponses restent vagues ?", pied: "axion-ia.com", motCle: "VAGUES" });
    expect(demandees).toEqual({ version: VERSION_GABARIT, titre: "Vos réponses restent vagues ?", motCle: "vagues", pied: "axion-ia.com" });
    expect(controlerEpingleArticle(demandees as unknown as ProprietesEpingleArticle)).toEqual([]);

    const parDefaut = proprietesImageArticle({ titre: "Vos réponses restent vagues ?", pied: "axion-ia.com" });
    expect(parDefaut.motCle).toBe("réponses");
    expect(controlerEpingleArticle(parDefaut as unknown as ProprietesEpingleArticle)).toEqual([]);

    expect(motCleImageArticle("Vos réponses restent vagues ?", "VAGUES")).toBe("vagues");
    expect(() => motCleImageArticle("Vos réponses", "autre")).toThrow(/pas un mot du titre/);
  });

  it("prix, mot interdit et ville interdite : refus, aucune soumission au service", async () => {
    const signe = "\u20AC";
    const montant = "12" + " " + signe;
    const prix: EntreeImageArticle = { titre: `Une astuce pour ${montant}`, pied: "axion-ia.com" };
    expect(controlerImageArticle(prix).join()).toMatch(/prix interdit/);
    expect(() => proprietesImageArticle(prix)).toThrow(/prix interdit/);
    expect(controlerImageArticle({ titre: "Une astuce", pied: `Seulement ${montant}` }).join()).toMatch(/prix interdit/);

    const motInterdit = ["cert", "ifié"].join("");
    expect(controlerImageArticle({ titre: `Un guide ${motInterdit}`, pied: "axion-ia.com" }).join()).toMatch(/mot interdit/);
    expect(controlerImageArticle({ titre: "Une astuce", pied: motInterdit }).join()).toMatch(/mot interdit/);

    const ville = ["Gre", "noble"].join("");
    const avecVille: EntreeImageArticle = { titre: `Vivre à ${ville}`, pied: "axion-ia.com" };
    expect(controlerImageArticle(avecVille).join()).toMatch(/mot interdit/);

    const soumettre = vi.fn(async (d: { idRendu: string }) => ({ idRendu: d.idRendu }));
    const etat = vi.fn(async (): Promise<EtatRendu> => ({ statut: "termine", sortieCle: sortie.cle }));
    const service: ServiceRendu = { soumettre, etat };
    await expect(rendreImageArticle(service, prix, "art-1", sortie)).rejects.toThrow(/prix interdit/);
    await expect(rendreImageArticle(service, avecVille, "art-2", sortie)).rejects.toThrow(/mot interdit/);
    expect(soumettre).not.toHaveBeenCalled();
    expect(etat).not.toHaveBeenCalled();
  });

  it("demande `image-fixe` vers TableauEpingleArticle", () => {
    const d = demandeImageArticle(entree, "art-1", sortie);
    expect(d).toMatchObject({ idRendu: "art-1", operation: "image-fixe", file: "courte", entrees: {}, sortie });
    expect(d.parametres).toMatchObject({ composition: "TableauEpingleArticle", image: 0 });
    expect(d.parametres.composition).toBe(COMPOSITION_EPINGLE_ARTICLE);
  });

  it("rendu : mesures contrôlées ; échec et délai remontent", async () => {
    const ok: ServiceRendu = {
      soumettre: async (x) => ({ idRendu: x.idRendu }),
      etat: async (): Promise<EtatRendu> => ({ statut: "termine", sortieCle: sortie.cle, mesures: { largeur: 1000, hauteur: 1500 } }),
    };
    await expect(rendreImageArticle(ok, entree, "art-1", sortie, 60_000, { attendre: attendreJamais, maintenant: maintenantFixe })).resolves.toBe(sortie.cle);

    const sansMesures: ServiceRendu = {
      soumettre: async (x) => ({ idRendu: x.idRendu }),
      etat: async (): Promise<EtatRendu> => ({ statut: "termine", sortieCle: sortie.cle }),
    };
    await expect(rendreImageArticle(sansMesures, entree, "art-2", sortie, 60_000, { attendre: attendreJamais, maintenant: maintenantFixe })).resolves.toBe(sortie.cle);

    const mauvaisesMesures: ServiceRendu = {
      soumettre: async (x) => ({ idRendu: x.idRendu }),
      etat: async (): Promise<EtatRendu> => ({ statut: "termine", sortieCle: sortie.cle, mesures: { largeur: 1080, hauteur: 1920 } }),
    };
    await expect(rendreImageArticle(mauvaisesMesures, entree, "art-3", sortie, 60_000, { attendre: attendreJamais, maintenant: maintenantFixe })).rejects.toThrow(/1000 x 1500 attendu/);

    const echec: ServiceRendu = {
      soumettre: async (x) => ({ idRendu: x.idRendu }),
      etat: async (): Promise<EtatRendu> => ({ statut: "echec", erreur: { code: "refuse", reessayable: false, message: "Le rendu a échoué." } }),
    };
    await expect(rendreImageArticle(echec, entree, "art-4", sortie, 60_000, { attendre: attendreJamais, maintenant: maintenantFixe })).rejects.toThrow(/Le rendu a échoué/);

    // Délai dépassé : faux `attendre`/`maintenant`, aucune vraie attente.
    let t = 0;
    const enFile: ServiceRendu = {
      soumettre: async (x) => ({ idRendu: x.idRendu }),
      etat: async (): Promise<EtatRendu> => ({ statut: "en_file", rang: 0 }),
    };
    await expect(
      rendreImageArticle(enFile, entree, "art-5", sortie, 1_000, {
        attendre: async () => {
          t += 800;
        },
        maintenant: () => t,
      }),
    ).rejects.toThrow(/fini à temps/);
  });

  it("échec reessayable : un seul essai (garde essais: 0), l'erreur remonte", async () => {
    const soumettre = vi.fn(async (x: { idRendu: string }) => ({ idRendu: x.idRendu }));
    const service: ServiceRendu = {
      soumettre,
      etat: async (): Promise<EtatRendu> => ({ statut: "echec", erreur: { code: "indisponible", reessayable: true, message: "Le service de rendu est momentanément indisponible." } }),
    };
    await expect(rendreImageArticle(service, entree, "art-1", sortie, 60_000, { attendre: attendreJamais, maintenant: maintenantFixe })).rejects.toThrow(/indisponible/);
    expect(soumettre).toHaveBeenCalledTimes(1);
  });

  it("hauteur seule fausse (1000 × 1920) : refusée « 1000 x 1500 attendu »", async () => {
    const service: ServiceRendu = {
      soumettre: async (x) => ({ idRendu: x.idRendu }),
      etat: async (): Promise<EtatRendu> => ({ statut: "termine", sortieCle: sortie.cle, mesures: { largeur: 1000, hauteur: 1920 } }),
    };
    await expect(rendreImageArticle(service, entree, "art-h", sortie, 60_000, { attendre: attendreJamais, maintenant: maintenantFixe })).rejects.toThrow(/1000 x 1500 attendu/);
  });

  it("src/ n'importe jamais studio-rendu ; aucun accès réseau", async () => {
    const source = readFileSync(join(process.cwd(), "src/services/epingles/rendu-image-article.ts"), "utf8");
    expect(source).not.toMatch(/studio-rendu\//);

    const reseau = vi.fn(() => Promise.reject(new Error("réseau interdit")));
    vi.stubGlobal("fetch", reseau);
    try {
      const service: ServiceRendu = {
        soumettre: async (x) => ({ idRendu: x.idRendu }),
        etat: async (): Promise<EtatRendu> => ({ statut: "termine", sortieCle: sortie.cle, mesures: { largeur: 1000, hauteur: 1500 } }),
      };
      await rendreImageArticle(service, entree, "art-1", sortie, 60_000, { attendre: attendreJamais, maintenant: maintenantFixe });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(reseau).not.toHaveBeenCalled();
  });
});
