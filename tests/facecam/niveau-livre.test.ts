/** A-13, étape 7 : le son du fichier livré, baissé une seule fois, sans toucher à l'image. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parametresComposition } from "@/briques/composition/parametres";
import type { OutilsMontage } from "@/briques/composition/montage";
import { commandeEssai, passerCommande, scenarioComplet } from "./aide-chaine";
import { habillageFacecam, outilsAvecSonLivre, RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { capacitesRendu, VERSION } from "../../studio-rendu/src/capacites";
import { argumentsNiveau, gainLivre, livrerSon } from "../../studio-rendu/src/son/niveau-livre";

const CIBLE = { lufs: -14, toleranceLufs: 0.5, creteMaxDbtp: -1 };
const export_ = { audioKbps: 256, audioHz: 48000, sonLivre: CIBLE };

describe("gainLivre", () => {
  it("dans les bornes : rien", () => {
    expect(gainLivre({ lufs: -13.5, creteVraieDbtp: -1 }, CIBLE)).toBe(0);
  });
  it("trop fort ou crête trop haute : baissé du plus exigeant, jamais monté", () => {
    expect(gainLivre({ lufs: -11, creteVraieDbtp: -3 }, CIBLE)).toBeCloseTo(-3);
    expect(gainLivre({ lufs: -14, creteVraieDbtp: 0.5 }, CIBLE)).toBeCloseTo(-1.5);
    expect(gainLivre({ lufs: -30, creteVraieDbtp: -12 }, CIBLE)).toBe(0);
    expect(gainLivre({ lufs: -20, creteVraieDbtp: 0 }, CIBLE)).toBeCloseTo(-1);
  });
  it("mesure absente ou non finie : rien", () => {
    expect(gainLivre({}, CIBLE)).toBe(0);
    expect(gainLivre({ lufs: Number.NaN, creteVraieDbtp: -3 }, CIBLE)).toBe(0);
  });
});

describe("livrerSon", () => {
  const appels: string[][] = [];
  const outils = { executer: async (a: string[]) => void appels.push(a), mesurer: async () => ({ lufs: -14, creteVraieDbtp: -4 }) };
  const mesures = { lufs: -11, creteVraieDbtp: -1, vmaf: 95 };

  it("sans cible, ou dans les bornes : même fichier, mêmes mesures, aucun ffmpeg", async () => {
    appels.length = 0;
    expect(await livrerSon("v.mp4", mesures, { audioKbps: 256, audioHz: 48000 }, "s.mp4", outils)).toEqual({ video: "v.mp4", mesures });
    expect(await livrerSon("v.mp4", { lufs: -14, creteVraieDbtp: -2 }, export_, "s.mp4", outils)).toMatchObject({ video: "v.mp4" });
    expect(appels).toEqual([]);
  });
  it("trop fort : un seul passage, image recopiée, mesures fusionnées", async () => {
    appels.length = 0;
    const r = await livrerSon("v.mp4", mesures, export_, "s.mp4", outils);
    expect(r).toEqual({ video: "s.mp4", mesures: { lufs: -14, creteVraieDbtp: -4, vmaf: 95, sonReencode: 1 } });
    expect(appels).toEqual([argumentsNiveau("v.mp4", "s.mp4", -3, export_)]);
    expect(appels[0].join(" ")).toContain("-c:v copy");
    expect(appels[0].join(" ")).toContain("volume=-3.00dB");
    expect(appels[0].join(" ")).toContain("+faststart");
  });
  it("passage en panne : le fichier d'avant est livré", async () => {
    const panne = { ...outils, executer: async () => { throw new Error("ffmpeg"); } };
    expect(await livrerSon("v.mp4", mesures, export_, "s.mp4", panne)).toEqual({ video: "v.mp4", mesures });
  });
  it("vrai ffmpeg : le niveau baisse et l'image est recopiée à l'octet près", async (t) => {
    try {
      execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    } catch {
      return t.skip();
    }
    const d = mkdtempSync(join(tmpdir(), "niveau-"));
    try {
      const [v, s] = [join(d, "v.mp4"), join(d, "s.mp4")];
      execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=25:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", v]);
      execFileSync("ffmpeg", argumentsNiveau(v, s, -6, export_), { stdio: "ignore" });
      const image = (f: string) => execFileSync("ffmpeg", ["-v", "error", "-i", f, "-map", "0:v", "-c", "copy", "-f", "md5", "-"]).toString();
      const volume = (f: string) => Number(/mean_volume: (-?[\d.]+)/.exec(execFileSync("sh", ["-c", 'ffmpeg -nostats -i "$1" -af volumedetect -f null - 2>&1', "sh", f]).toString())![1]);
      expect(image(s)).toBe(image(v));
      expect(volume(v) - volume(s)).toBeGreaterThan(5);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });
});

describe("la cible part avec la recette, seulement allumé", () => {
  const outils = { recette: RECETTE_COMPOSITION_FACECAM } as unknown as OutilsMontage;
  const c = commandeEssai();
  const entree = habillageFacecam({ pisteMonteeCle: "m.mov", dureeSec: 2, mots: [], prefixeCartes: "c" }).entree;

  it("éteint : les mêmes outils, et des paramètres sans la clé", () => {
    expect(outilsAvecSonLivre(outils, false)).toBe(outils);
    expect(parametresComposition(c, entree, outils.recette).export).not.toHaveProperty("sonLivre");
  });
  it("allumé : la recette porte la cible, les paramètres aussi", () => {
    const allume = outilsAvecSonLivre(outils, true);
    expect(parametresComposition(c, entree, allume.recette).export.sonLivre).toEqual(CIBLE);
  });
  it("le rendu annonce la capacité, sous une version augmentée", () => {
    expect(capacitesRendu(["composition"])).toEqual(["carte.capture-telephone", "carte.ecran-en-grand", "carte.jauge-chiffre", "composition", "composition.apercu", "composition.fin-facecam", "composition.son-livre"]);
    expect(capacitesRendu(["mixage"])).toEqual(["mixage"]);
    expect(VERSION).toBe("10");
  });
});

describe("la chaîne passe le son visé au rendu (étape 7)", () => {
  const sons = async (allume: boolean | undefined) => {
    const m = scenarioComplet();
    const deps = { ...m.deps, ...(allume === undefined ? {} : { controleCommun: async () => allume }) };
    await passerCommande(() => ({ ...m, deps }));
    return (m.demandes as [string, { parametres?: { mode?: string; export?: { sonLivre?: unknown } } }][])
      .filter(([sorte, d]) => sorte === "rendu" && d.parametres?.mode === "complet")
      .map(([, d]) => d.parametres!.export!.sonLivre);
  };

  it("allumé : le 9:16 et les autres formats ; éteint : rien de plus", async () => {
    const allume = await sons(true);
    expect(allume.length).toBeGreaterThan(1);
    for (const s of allume) expect(s).toEqual(CIBLE);
    for (const eteint of [await sons(false), await sons(undefined)]) expect(eteint.every((s) => s === undefined)).toBe(true);
  });
});
