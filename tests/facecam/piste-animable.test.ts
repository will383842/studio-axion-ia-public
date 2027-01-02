/** A-12 : une prise non reconnue ou une piste à la mauvaise taille ne s'anime pas ; dans le doute, on anime. Tout simulé. */
import { describe, expect, it } from "vitest";
import { PHRASES_PISTE, pisteAnimable, sourceDeLaPasse, type SourceDeLaPrise } from "@/moteurs/montage-facecam/piste-animable";

const source = (x: Partial<SourceDeLaPrise> = {}): SourceDeLaPrise => ({ conversion: "", dolbyVision: 0, rotation: 0, ...x });
const juger = (s: SourceDeLaPrise | null, piste: { largeur?: number; hauteur?: number } = { largeur: 1080, hauteur: 1920 }) =>
  pisteAnimable({ source: s, piste, ratio: "9:16" });

describe("A-12 · source dite par l'aligneur", () => {
  it("lue telle quelle, sans se servir de `hdr`", () => {
    expect(sourceDeLaPasse({ hdr: true, source: { conversion: "hlg", dolbyVision: 8, rotation: 90 } })).toEqual({ conversion: "hlg", dolbyVision: 8, rotation: 90 });
    expect(sourceDeLaPasse({ hdr: true })).toBeNull();
  });

  it("ancien aligneur ou réponse mal formée : on ne sait pas", () => {
    const mauvais = [undefined, null, "texte", 5, {}, { source: null }, { source: "hlg" }, { source: 5 }, { source: {} }, { source: { conversion: "autre", dolbyVision: 5, rotation: 0 } }, { source: { conversion: "", dolbyVision: "5", rotation: 0 } }];
    for (const x of mauvais) {
      expect(sourceDeLaPasse(x), JSON.stringify(x)).toBeNull();
      expect(juger(sourceDeLaPasse(x)), JSON.stringify(x)).toEqual({ ok: true });
    }
  });
});

describe("A-12 · piste animable", () => {
  it("prise HLG, PQ, BT.2020 ou SDR : animable", () => {
    for (const conversion of ["hlg", "pq", "bt2020", ""] as const) expect(juger(source({ conversion })), conversion).toEqual({ ok: true });
  });

  it("Dolby Vision 8.4 (base HLG) : animable", () => {
    expect(juger(source({ conversion: "hlg", dolbyVision: 8 }))).toEqual({ ok: true });
  });

  it("Dolby Vision 5 sans conversion : couleurs inconnues", () => {
    expect(juger(source({ dolbyVision: 5 }))).toEqual({ ok: false, raison: "couleurs-inconnues" });
  });

  it("piste couchée en 9:16 : sens ; taille absente : animable", () => {
    expect(juger(source(), { largeur: 1920, hauteur: 1080 })).toEqual({ ok: false, raison: "sens" });
    expect(juger(null, { largeur: 1920, hauteur: 1080 })).toEqual({ ok: false, raison: "sens" });
    for (const piste of [{}, { largeur: 1920 }, { hauteur: 1080 }]) expect(juger(source(), piste)).toEqual({ ok: true });
  });

  it("la taille attendue est celle du format", () => {
    expect(pisteAnimable({ source: null, piste: { largeur: 1920, hauteur: 1080 }, ratio: "16:9" })).toEqual({ ok: true });
    expect(pisteAnimable({ source: null, piste: { largeur: 1080, hauteur: 1920 }, ratio: "1:1" })).toEqual({ ok: false, raison: "sens" });
  });

  it("chaque raison a sa phrase, qui dit que la vidéo sort sans animation", () => {
    for (const phrase of Object.values(PHRASES_PISTE)) expect(phrase).toMatch(/: votre vidéo sort sans animation\.$/);
  });
});
