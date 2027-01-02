/** X-22c : l'export d'un aperçu (540 × 960, CRF 28) et la mention ; sans lui, arguments FFmpeg inchangés. */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ParametresExport, ProprietesTexteComposition } from "@/briques/composition/scene";
import { exportApercu } from "@/moteurs/montage-facecam/qualite-rendu";
import { capacitesRendu, VERSION } from "../../studio-rendu/src/capacites";
import { argumentsExport } from "../../studio-rendu/src/composition/ffmpeg";
import { echelleTexte, noterEtRelancer } from "../../studio-rendu/src/operations/composition";

const image = vi.hoisted(() => ({ n: 0 }));
// Remotion n'est pas installé à la racine : doublure sous les deux noms (comme `jauge-chiffre`).
const faux = () => ({
  AbsoluteFill: ({ children }: { children?: unknown }) => createElement("div", null, children as never),
  Img: () => null,
  useCurrentFrame: () => image.n,
  useVideoConfig: () => ({ fps: 25, width: 1080, height: 1920, durationInFrames: 100 }),
});
vi.mock("remotion", () => faux());
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());
vi.mock("../../studio-rendu/compositions/sous-titres", () => ({ CalqueSousTitres: () => null }));
vi.mock("../../studio-rendu/compositions/commune/PlanSousTexte", () => ({ PlanSousTexte: () => null }));
vi.mock("../../studio-rendu/compositions/commune/polices", () => ({ chargerPoliceTitre: () => {}, FAMILLE_TITRE: "Titre" }));
// Chemin tenu dans une variable : `tsc` à la racine ne suit pas le rendu, qui a ses propres dépendances (`remotion`).
const CHEMIN = "../../studio-rendu/compositions/commune/TexteCompose";
const { TexteCompose } = (await import(/* @vite-ignore */ CHEMIN)) as { TexteCompose: ComponentType<ProprietesTexteComposition> };

const EXPORT: ParametresExport = { fps: 25, debitKbps: 14_000, debitMaxKbps: 16_000, audioKbps: 256, audioHz: 48_000, mode: "crf", crf: 17, source10bits: true };
const FINI: ParametresExport = { ...EXPORT, finPropre: { dureeSec: 1, tenueSec: 0.4, fonduSec: 0.4, couleur: "black" } };

describe("X-22c · export", () => {
  it("sans aperçu : arguments FFmpeg inchangés, à l'octet", () => {
    const a = [argumentsExport("m.mov", "liste.txt", EXPORT, "passe", "v.mp4", 4), argumentsExport("m.mov", "liste.txt", FINI, "passe", "v.mp4")];
    // Empreinte relevée sur le code d'avant X-22c.
    expect(createHash("sha256").update(JSON.stringify(a)).digest("hex")).toBe("37294ea48560eab80dc8426bc40171c53cfcd81319c0238644e674ea8c95b8e3");
  });

  it("aperçu : le texte réduit est remis à 1080, la sortie est réduite en dernier, CRF 28, préréglage rapide", () => {
    for (const e of [EXPORT, FINI]) {
      const a = argumentsExport("m.mov", "liste.txt", exportApercu(e), "passe", "v.mp4").passe2;
      const graphe = a[a.indexOf("-filter_complex") + 1];
      expect(graphe).toContain("[1:v]scale=1080:1920");
      expect(graphe).toMatch(/scale=540:960[^;]*\[ap\]$/);
      expect(a[a.indexOf("-map") + 1]).toBe("[ap]");
      expect(a[a.indexOf("-crf") + 1]).toBe("28");
      expect(a[a.indexOf("-preset") + 1]).toBe("veryfast");
    }
  });

  it("calques texte rendus à demi-taille en aperçu seulement", () => {
    expect(echelleTexte(EXPORT)).toBe(1);
    expect(echelleTexte(exportApercu(EXPORT))).toBe(0.5);
  });

  it("aperçu : ni note de qualité, ni second export", async () => {
    const mesures = { largeur: 540 };
    expect(await noterEtRelancer("absent.mp4", "absent.mov", "absent", exportApercu(EXPORT), "/nulle-part", [], mesures)).toEqual({ video: "absent.mp4", mesures });
  });

  it("FFmpeg réel : 540 × 960 exact, durée gardée", () => {
    if (spawnSync("ffmpeg", ["-version"]).status !== 0) return console.warn("non exécuté : FFmpeg absent");
    const d = mkdtempSync(join(tmpdir(), "apercu-"));
    try {
      const ff = (args: string[]) => execFileSync("ffmpeg", args, { cwd: d, stdio: "pipe" });
      ff(["-y", "-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=25:duration=1", "-f", "lavfi", "-i", "sine=duration=1", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "pcm_s16le", "m.mov"]);
      ff(["-y", "-f", "lavfi", "-i", "color=c=black@0:size=540x960,format=rgba", "-frames:v", "1", "t.png"]);
      writeFileSync(join(d, "liste.txt"), "ffconcat version 1.0\nfile 't.png'\nduration 1\nfile 't.png'\n");
      ff(argumentsExport("m.mov", "liste.txt", exportApercu({ ...EXPORT, source10bits: false }), "passe", "v.mp4").passe2);
      const sonde = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", "v.mp4"], { cwd: d, encoding: "utf8" })) as { streams: { width?: number; height?: number }[]; format: { duration: string } };
      expect(sonde.streams[0]).toMatchObject({ width: 540, height: 960 });
      expect(Number(sonde.format.duration)).toBeCloseTo(1, 1);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  }, 60_000);

  it("capacité annoncée avec la composition, version augmentée", () => {
    expect(capacitesRendu(["composition"])).toContain("composition.apercu");
    expect(capacitesRendu(["mixage"])).not.toContain("composition.apercu");
    expect(VERSION).toBe("9");
  });
});

describe("X-22c · mention « APERÇU »", () => {
  const props = (mention?: string): ProprietesTexteComposition => ({ largeur: 1080, hauteur: 1920, fps: 25, images: 100, incrustations: [], ...(mention ? { mention } : {}) }) as unknown as ProprietesTexteComposition;
  const rendre = (n: number, mention?: string) => {
    image.n = n;
    return renderToStaticMarkup(createElement(TexteCompose, props(mention)));
  };

  it("présente sur la première, la centième et la dernière image, en haut à droite sous 14 % de la hauteur", () => {
    for (const n of [0, 99, 2_000]) {
      const html = rendre(n, "APERÇU");
      expect(html).toContain("APERÇU");
      expect(html).toContain("right:40px");
      expect(html).toContain("font-size:34px");
      const haut = Number(/top:([\d.]+)px/.exec(html)![1]);
      expect(haut).toBeGreaterThanOrEqual(0.14 * 1920);
      expect(haut).toBeLessThan(0.2 * 1920);
    }
  });

  it("sans mention : rien de plus", () => {
    expect(rendre(0)).toBe("<div></div>");
  });
});
