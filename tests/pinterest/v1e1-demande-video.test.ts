/**
 * V1e1 : une vidéo peut partir vers Pinterest seulement (un seul fichier, format validé par Will le 29/11).
 * Aucun envoi, aucun mock : la demande reste un brouillon inerte.
 */
import { describe, expect, it } from "vitest";
import { construireDemandeVisuel, type FichierVisuel } from "@/services/demande-publication-visuel";

const video = (alt = "Vidéo fictive"): FichierVisuel => ({ type: "video", cle: "visuels/fictif/clip.mp4", alt });
const image = (i = 1, alt = `Schéma numéro ${i}`): FichierVisuel => ({ type: "image", cle: `visuels/fictif/p${i}.png`, alt });

describe("V1e1 · vidéo vers Pinterest", () => {
  it("une vidéo seule est acceptée", () => {
    const r = construireDemandeVisuel({ reseau: "pinterest", fichiers: [video()] });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.demande.reseau).toBe("pinterest");
      expect(r.demande.medias).toEqual([{ cle: "visuels/fictif/clip.mp4", alt: "Vidéo fictive" }]);
      expect(r.demande.envoiAutorise).toBe(false);
    }
  });
});

describe("V1e1 · vidéo refusée hors Pinterest", () => {
  it.each(["linkedin", "instagram", "facebook"] as const)("vidéo vers %s : format-refuse", (reseau) => {
    const r = construireDemandeVisuel({ reseau, fichiers: [video()] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs).toContain("format-refuse");
  });
});

describe("V1e1 · vidéo mêlée à autre chose", () => {
  it("vidéo + image vers Pinterest : refusée", () => {
    const r = construireDemandeVisuel({ reseau: "pinterest", fichiers: [video(), image()] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs).toContain("format-refuse");
  });

  it("deux vidéos vers Pinterest : refusées (un seul fichier au plus)", () => {
    const r = construireDemandeVisuel({ reseau: "pinterest", fichiers: [video(), video()] });
    expect(r.ok).toBe(false);
  });
});

describe("V1e1 · demandes image inchangées", () => {
  it("une image vers Pinterest reste acceptée", () => {
    expect(construireDemandeVisuel({ reseau: "pinterest", fichiers: [image()] }).ok).toBe(true);
  });

  it("des images vers Instagram restent acceptées", () => {
    const r = construireDemandeVisuel({ reseau: "instagram", fichiers: [image(1), image(2)] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.demande.medias).toHaveLength(2);
  });

  it("un PDF vers LinkedIn reste accepté", () => {
    const r = construireDemandeVisuel({
      reseau: "linkedin",
      fichiers: [{ type: "pdf", cle: "visuels/fictif/doc.pdf", alt: "Document fictif" }],
    });
    expect(r.ok).toBe(true);
  });

  it("une vidéo ne change pas le refus d'une image vers LinkedIn", () => {
    const r = construireDemandeVisuel({ reseau: "linkedin", fichiers: [image()] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs).toContain("format-refuse");
  });
});
