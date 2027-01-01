/** C-07 : formes pures de la planche « avant / après ». La planche et le service viennent ensuite. */
import { describe, expect, it } from "vitest";
import { cleTravailPlanche, PHRASES_PLANCHE } from "@/domaine/planche-visage";

const base = { videoId: "video-1", versionId: "version-1", empreinte: "a".repeat(64) };

describe("cleTravailPlanche", () => {
  it("mêmes vidéo, version et réglages : la même clé (deux touchers, un seul calcul)", () => {
    expect(cleTravailPlanche(base)).toBe(cleTravailPlanche({ ...base }));
  });

  it("une autre vidéo, version ou empreinte : une autre clé", () => {
    const cles = [base, { ...base, videoId: "video-2" }, { ...base, versionId: "version-2" }, { ...base, empreinte: "b".repeat(64) }].map(cleTravailPlanche);
    expect(new Set(cles).size).toBe(4);
  });

  it("les tirets des identifiants ne confondent pas deux couples", () => {
    expect(cleTravailPlanche({ ...base, videoId: "a-b", versionId: "c" })).not.toBe(cleTravailPlanche({ ...base, videoId: "a", versionId: "b-c" }));
  });

  it("acceptée par le serveur de montage", () => {
    expect(cleTravailPlanche(base)).toMatch(/^[A-Za-z0-9_-]{1,200}$/);
  });

  it("un identifiant qui sortirait de cette forme est refusé", () => {
    for (const mauvais of ["../x", "a b", "", "a_b"]) expect(() => cleTravailPlanche({ ...base, videoId: mauvais })).toThrow();
    expect(() => cleTravailPlanche({ ...base, empreinte: "e".repeat(200) })).toThrow();
  });
});

describe("PHRASES_PLANCHE", () => {
  it("sans visage : la phrase dit que la vidéo est faite sans retouche", () => {
    expect(PHRASES_PLANCHE["sans-visage"]).toBe("Pas de visage net sur cette prise, la vidéo est faite sans retouche.");
  });

  it("un échec dit que la vidéo n'est pas touchée", () => {
    for (const raison of ["echec", "trop-long"] as const) expect(PHRASES_PLANCHE[raison]).toContain("Votre vidéo n'est pas touchée.");
  });

  it("ancien serveur de montage : pas encore possible", () => {
    expect(PHRASES_PLANCHE["ancien-conteneur"]).toContain("pas encore possible");
  });
});
