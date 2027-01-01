/** B-04 : choix du modèle de calage de la face caméra, et garde contre un conteneur qui ne sait pas le lire. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { demandeAlignement } from "@/briques/calage/alignement";
import type { CommandeFabrication } from "@/domaine/types";
import type { DemandeAlignement, FournisseurAlignement } from "@/fournisseurs/types";
import { aligneurAvecModele, alignementFacecam, modeleDemande } from "@/moteurs/montage-facecam/alignement-modele";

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

describe("les autres générateurs ne changent pas", () => {
  it.each(["src/briques/voix-maitre/machine.ts", "src/moteurs/montage-avocat/index.ts", "src/moteurs/montage-demo-facecam/chaine.ts"])("%s ne choisit aucun modèle", (chemin) => {
    expect(readFileSync(chemin, "utf-8")).not.toMatch(/alignement-modele|modele: "(actuel|libre|sans)"/);
  });

  it("la demande commune ne porte pas la clé modele", () => {
    expect("modele" in demande()).toBe(false);
  });
});
