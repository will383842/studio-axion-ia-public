/** X-22c : la qualité d'un rendu. Tout ce qui n'est pas exactement « apercu » est une finale. */
import { describe, expect, it } from "vitest";
import type { CommandeFabrication } from "@/domaine/types";
import type { ParametresExport } from "@/briques/composition/scene";
import { APERCU, controleApercu, estCleApercu, exportApercu, qualiteDe, repriseEstFinale, sortieCadrage } from "@/moteurs/montage-facecam/qualite-rendu";
import type { RepriseChaine } from "@/moteurs/montage-facecam/retouche";

const c = (entrees: Record<string, unknown>) => ({ entrees }) as unknown as CommandeFabrication;
const EXPORT: ParametresExport = { fps: 25, debitKbps: 14_000, debitMaxKbps: 16_000, audioKbps: 256, audioHz: 48_000, mode: "crf", crf: 17 };

describe("X-22c · qualité d'un rendu", () => {
  it("qualiteDe : « apercu » exact seulement", () => {
    expect(qualiteDe(c({ facecamQualite: "apercu" }))).toBe("apercu");
    for (const v of [undefined, "finale", "APERCU", 1, null, true]) expect(qualiteDe(c({ facecamQualite: v }))).toBe("finale");
  });

  it("sortieCadrage : 1080 × 1920, ou 540 × 960", () => {
    expect(sortieCadrage("finale")).toEqual({ largeur: 1080, hauteur: 1920 });
    expect(sortieCadrage("apercu")).toEqual({ largeur: 540, hauteur: 960 });
    expect(APERCU.mention).toBe("APERÇU");
  });

  it("exportApercu : taille réduite, CRF 28, note de qualité à 0 ; l'export reçu n'est pas modifié", () => {
    expect(exportApercu(EXPORT)).toMatchObject({ apercu: { largeur: 540, hauteur: 960 }, mode: "crf", crf: 28, vmafMin: 0, fps: 25 });
    expect(EXPORT).not.toHaveProperty("apercu");
    expect(EXPORT.crf).toBe(17);
  });

  it("repriseEstFinale : absente ou marquée aperçu = non", () => {
    expect(repriseEstFinale(null)).toBe(false);
    expect(repriseEstFinale({ signature: {} } as unknown as RepriseChaine)).toBe(true);
    expect(repriseEstFinale({ signature: { qualite: "apercu" } } as unknown as RepriseChaine)).toBe(false);
  });

  it("estCleApercu : le préfixe du nom de fichier", () => {
    expect(estCleApercu("facecam/v/ver-2/apercu-montage.mov")).toBe(true);
    expect(estCleApercu("facecam/v/apercu-t-2-facecam-9x16.mp4")).toBe(true);
    expect(estCleApercu("facecam/v/ver-1/montage.mov")).toBe(false);
  });

  it("controleApercu : taille, durée, son ; sans mesure (simulation) rien à redire", () => {
    const bon = { largeur: 540, hauteur: 960, dureeSec: 20, audioCanaux: 2 };
    expect(controleApercu(bon, 20)).toBeNull();
    expect(controleApercu(undefined, 20)).toBeNull();
    // Un rendu qui ignorerait `export.apercu` sortirait en grand, sans mention : refusé.
    expect(controleApercu({ ...bon, largeur: 1080, hauteur: 1920 }, 20)).toBeTruthy();
    expect(controleApercu({ ...bon, dureeSec: 12 }, 20)).toBeTruthy();
    expect(controleApercu({ ...bon, audioCanaux: 0 }, 20)).toBeTruthy();
  });
});
