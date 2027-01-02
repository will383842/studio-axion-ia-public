/** X-22c : la qualité d'un rendu. Tout ce qui n'est pas exactement « apercu » est une finale. */
import { describe, expect, it } from "vitest";
import type { CommandeFabrication } from "@/domaine/types";
import type { ParametresExport } from "@/briques/composition/scene";
import { APERCU, controleApercu, estCleApercu, exportApercu, qualiteDe, repriseEstFinale, sortieCadrage, plansAuRendu, temoinDe } from "@/moteurs/montage-facecam/qualite-rendu";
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

describe("X-37 · le témoin", () => {
  const plans = [{ debutSec: 0, finSec: 10, priseDebutSec: 5, priseFinSec: 15 }, { debutSec: 10, finSec: 20, priseDebutSec: 20, priseFinSec: 30 }] as never;
  it("temoinDe : seule une marque lisible compte", () => {
    for (const entrees of [undefined, {}, { facecamTemoin: true }, { facecamTemoin: "x" }]) expect(temoinDe({ entrees } as never)).toBeNull();
    expect(temoinDe({ entrees: { facecamTemoin: {} } } as never)).toEqual({ modelesEcartes: [] });
    expect(temoinDe({ entrees: { facecamTemoin: { modelesEcartes: ["a", 3] } } } as never)).toEqual({ modelesEcartes: ["a"] });
  });
  it("plansAuRendu : sans témoin les mêmes plans ; en témoin, ceux autour de l'animation, recalés", () => {
    expect(plansAuRendu({ entrees: {} } as never, plans, { debutSec: 12, finSec: 14 })).toEqual({ plans, decalageSec: 0 });
    const r = plansAuRendu({ entrees: { facecamTemoin: {} } } as never, plans, { debutSec: 12, finSec: 14 });
    expect(r.decalageSec).toBe(10);
    expect(r.plans).toEqual([{ debutSec: 0, finSec: 6, priseDebutSec: 20, priseFinSec: 26 }]);
  });
});
