/** B-04 : choix du modèle de calage de la face caméra, et garde contre un conteneur qui ne sait pas le lire. */
import { describe, expect, it, vi } from "vitest";
import { demandeAlignement } from "@/briques/calage/alignement";
import { avancerVoixMaitre, type EtatVoixMaitre, type OutilsVoixMaitre } from "@/briques/voix-maitre/machine";
import type { CommandeFabrication } from "@/domaine/types";
import type { DemandeAlignement, FournisseurAlignement, StockageFichiers } from "@/fournisseurs/types";
import { creerMoteurMontageAvocat } from "@/moteurs/montage-avocat";
import { aligneurAvecModele, alignementFacecam, modeleDemande } from "@/moteurs/montage-facecam/alignement-modele";
import { avancerChaineDemo, etatDemoInitial, type DependancesDemo } from "@/moteurs/montage-demo-facecam/chaine";

vi.mock("server-only", () => ({}));

const commande = (aligneur?: unknown) =>
  ({ styles: aligneur === undefined ? {} : { styleVerrouille: { coupes: { aligneur } } } }) as unknown as CommandeFabrication;

const demande = (): DemandeAlignement => demandeAlignement({ idBase: "t-facecam", audio: "https://exemple.invalide/son", texte: "un deux", reference: [] });

function aligneur() {
  const soumettre = vi.fn<(d: DemandeAlignement) => Promise<void>>(async () => {});
  const suivre = vi.fn(async () => ({ statut: "en_cours" as const, progression: 1 }));
  const f = { id: "a", type: "alignement", mode: "reel", nom: "a", soumettre, suivre } as unknown as FournisseurAlignement;
  return { f, soumettre, suivre };
}

describe("modèle demandé", () => {
  it("sans style, ou valeur inconnue : actuel", () => {
    expect(modeleDemande(commande(), false)).toBe("actuel");
    expect(modeleDemande(commande("autre"), false)).toBe("actuel");
  });

  it("le style figé dans la commande est suivi", () => {
    expect(modeleDemande(commande("libre"), false)).toBe("libre");
    expect(modeleDemande(commande("sans"), false)).toBe("sans");
  });

  it("parcours unifié : actuel devient sans, libre reste libre", () => {
    expect(modeleDemande(commande("actuel"), true)).toBe("sans");
    expect(modeleDemande(commande(), true)).toBe("sans");
    expect(modeleDemande(commande("libre"), true)).toBe("libre");
  });
});

describe("enveloppe de l'aligneur", () => {
  it("actuel : la demande d'aujourd'hui, le même objet, sans interroger le conteneur", async () => {
    const { f, soumettre } = aligneur();
    const disponible = vi.fn(async () => false);
    const d = demande();
    await aligneurAvecModele(f, async () => "actuel", disponible).soumettre(d);
    expect(soumettre.mock.calls[0][0]).toBe(d);
    expect("modele" in d).toBe(false);
    expect(disponible).not.toHaveBeenCalled();
  });

  it("sans ou libre : le champ est ajouté, la demande reçue n'est pas changée", async () => {
    for (const modele of ["sans", "libre"] as const) {
      const { f, soumettre } = aligneur();
      const d = demande();
      await aligneurAvecModele(f, async () => modele, async () => true).soumettre(d);
      expect(soumettre.mock.calls[0][0]).toEqual({ ...d, modele });
      expect("modele" in d).toBe(false);
    }
  });

  it("conteneur ancien : lève, et rien ne part", async () => {
    const { f, soumettre } = aligneur();
    await expect(aligneurAvecModele(f, async () => "sans", async () => false).soumettre(demande())).rejects.toThrow("calage");
    expect(soumettre).not.toHaveBeenCalled();
  });

  it("suivre passe tel quel et le mode reste", async () => {
    const { f, suivre } = aligneur();
    const e = aligneurAvecModele(f, async () => "sans", async () => true);
    expect(e.mode).toBe("reel");
    await e.suivre("x");
    expect(suivre).toHaveBeenCalledWith("x");
  });
});

describe("prêt à brancher", () => {
  it("sans services : actuel passe, et sans ne part jamais", async () => {
    const a = aligneur();
    const d = demande();
    await alignementFacecam(a.f, commande()).soumettre(d);
    expect(a.soumettre.mock.calls[0][0]).toBe(d);
    const b = aligneur();
    await expect(alignementFacecam(b.f, commande("sans")).soumettre(demande())).rejects.toThrow();
    expect(b.soumettre).not.toHaveBeenCalled();
  });

  it("avec services : le parcours unifié envoie sans", async () => {
    const { f, soumettre } = aligneur();
    await alignementFacecam(f, commande(), { unifie: async () => true, disponible: async () => true }).soumettre(demande());
    expect(soumettre.mock.calls[0][0].modele).toBe("sans");
  });
});

describe("les autres générateurs ne changent pas : la demande qu'ils envoient", () => {
  const MOTS = [{ mot: "un", debutSec: 0.1, finSec: 0.4 }, { mot: "deux", debutSec: 0.5, finSec: 0.9 }];
  const stockage = { mode: "reel", urlLecture: async (cle: string) => `https://exemple.invalide/${cle}` } as unknown as StockageFichiers;
  const sansModele = (soumettre: ReturnType<typeof aligneur>["soumettre"]) => {
    expect(soumettre).toHaveBeenCalledTimes(1);
    expect("modele" in soumettre.mock.calls[0][0]).toBe(false);
  };

  it("voix maîtresse", async () => {
    const { f, soumettre } = aligneur();
    const outils = { stockage: () => stockage, aligneur: () => f, idBase: "t-voix" } as unknown as OutilsVoixMaitre;
    await avancerVoixMaitre({ phase: "a-aligner", brut: { fichierCle: "son.mp3", dureeSec: 1, mots: MOTS }, texte: "un deux" } as unknown as EtatVoixMaitre, outils);
    sansModele(soumettre);
  });

  it("avocat, prises filmées", async () => {
    const { f, soumettre } = aligneur();
    const moteur = creerMoteurMontageAvocat({ stockage: () => stockage, alignement: () => ({ ...f, mode: "reel" }) });
    const commande = {
      videoId: "v-essai", formatId: "avocat", moteurId: "montage-avocat", ratios: ["9:16"], dureeCibleSec: 2,
      script: { blocs: [{ id: "b1", blocRecette: "coeur", segments: [{ id: "s1", texte: "un deux" }] }], texteComplet: "un deux" },
      distribution: [{ role: "Avocat", source: "rush", modeAngles: "un-angle" }],
      prises: [{ id: "p1", partie: "version", cle: "prises/essai.mp4", mime: "video/mp4", dureeSec: 2, segmentIds: ["s1"] }],
      briques: {}, styles: {}, entrees: {}, reglages: {}, plans: [], prononciations: [],
    } as unknown as CommandeFabrication;
    let travail = await moteur.lancer(commande, { travailId: "t-avocat", versionId: "ver", titre: "Essai", maintenant: 0 });
    for (let ms = 0; ms < 60_000 && !soumettre.mock.calls.length; ms += 500) travail = (await moteur.avancer(travail, commande, ms)).travail;
    sansModele(soumettre);
  });

  it("démo face caméra", async () => {
    const { f, soumettre } = aligneur();
    const commande = { videoId: "v-essai", ratios: ["4:5"], entrees: { demoFacecam: { facecam: { cle: "prises/essai.mp4", dureeSec: 2 } } } } as unknown as CommandeFabrication;
    const etat = { ...etatDemoInitial(), travaux: { "transcrire-facecam": { id: "tr", essais: 1, statut: "termine" as const, resultat: { mots: MOTS, dureeSec: 1 } } } };
    await avancerChaineDemo(etat, commande, { travailId: "t-demo", versionId: "ver" }, { alignement: f, urlLecture: stockage.urlLecture } as unknown as DependancesDemo);
    sansModele(soumettre);
  });

  it("la demande commune ne porte pas la clé modele", () => {
    expect("modele" in demande()).toBe(false);
  });
});

describe("branchement réel : dépendances et services", () => {
  const ENV = { STUDIO_ALIGNEUR_URL: "http://aligneur.invalide" };

  async function monter(options: { unifie: unknown; capacite: "disponible" | "non-fait" }) {
    vi.resetModules();
    const { f, soumettre } = aligneur();
    const capaciteDisponible = vi.fn(async () => ({ etat: options.capacite }));
    vi.doMock("@/fournisseurs", async (original) => ({ ...(await original<object>()), resoudreFournisseur: (type: string) => (type === "alignement" ? f : { urlLecture: async () => "" }) }));
    vi.doMock("@/services/_commun", async (original) => ({ ...(await original<object>()), lireParametre: async (cle: string) => (cle === "facecam.unifie" ? options.unifie : undefined) }));
    vi.doMock("@/services/capacites-conteneurs", () => ({ capaciteDisponible }));
    await import("@/services/facecam-branchements");
    const { dependancesChaineParDefaut } = await import("@/moteurs/montage-facecam/dependances");
    const deps = dependancesChaineParDefaut({ entrees: { facecamAligneurReel: true }, styles: {} } as unknown as CommandeFabrication, ENV);
    return { alignement: deps!.alignement!, soumettre, capaciteDisponible };
  }

  it("réglage éteint : la demande d'aujourd'hui, le même objet, le conteneur n'est pas interrogé", async () => {
    const { alignement, soumettre, capaciteDisponible } = await monter({ unifie: undefined, capacite: "non-fait" });
    const d = demande();
    await alignement.soumettre(d);
    expect(soumettre.mock.calls[0][0]).toBe(d);
    expect(capaciteDisponible).not.toHaveBeenCalled();
  });

  it("parcours unifié et conteneur capable : modele « sans »", async () => {
    const { alignement, soumettre, capaciteDisponible } = await monter({ unifie: true, capacite: "disponible" });
    await alignement.soumettre(demande());
    expect(soumettre.mock.calls[0][0].modele).toBe("sans");
    expect(capaciteDisponible).toHaveBeenCalledWith("aligner.modele");
  });

  it("capacité absente : rien ne part vers le conteneur", async () => {
    const { alignement, soumettre } = await monter({ unifie: true, capacite: "non-fait" });
    await expect(alignement.soumettre(demande())).rejects.toThrow("ne sait pas encore");
    expect(soumettre).not.toHaveBeenCalled();
  });
});
