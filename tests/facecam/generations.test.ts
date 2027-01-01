/** Fiche C-16 : la chaîne d'encodage de la face caméra, figée, et l'outil qui mesure la perte à chaque étape. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DIMENSIONS_FACECAM } from "@/briques/formats-facecam/ratios";
import type { ParametresCouleurs, ParametresExport, ProprietesImageComposition } from "@/briques/composition/scene";
import { argumentsImageFfmpeg } from "../../studio-rendu/src/composition/image-ffmpeg";
import { reglagesVideo } from "../../studio-rendu/src/composition/ffmpeg";
import { compterEncodages, etapes, noter, refuserDansLeDepot, verdict } from "../../outils/mesures-facecam/generations.mjs";
import { passerCommande, scenarioComplet } from "./aide-chaine";

const SOURCE = readFileSync(join(process.cwd(), "studio-aligneur/aligneur/image.py"), "utf8");
const FFMPEG = spawnSync("ffmpeg", ["-hide_banner", "-version"]).status === 0;
const apres = (args: string[], option: string) => args[args.indexOf(option) + 1];
const liste = etapes({ cadrage: { largeur: 1080, hauteur: 1920, x: 0, y: 0 }, cadence: 25, sortie: { largeur: 1080, hauteur: 1920 } });

describe("C-16 · le chemin pris par la face caméra", () => {
  it("les quatre formats : 10 bits CRF 8 avant le texte, aq-mode=3 à l'export", async () => {
    let demandes: [string, { parametres?: { image?: ProprietesImageComposition; export?: ParametresExport; couleurs?: ParametresCouleurs } }][] = [];
    await passerCommande(() => {
      const m = scenarioComplet();
      m.commande.entrees = { ...m.commande.entrees, facecamFormats: { version: 1, ratios: ["4:5", "1:1", "16:9"] } };
      demandes = m.demandes as typeof demandes;
      return m;
    });
    const compositions = demandes.filter((d) => d[0] === "rendu").map((d) => d[1].parametres!).filter((p) => p?.image && p.export);
    const tailles = new Set(compositions.map((p) => `${p.image!.largeur}x${p.image!.hauteur}`));
    expect([...tailles].sort()).toEqual(Object.values(DIMENSIONS_FACECAM).map((d) => `${d.largeur}x${d.hauteur}`).sort());
    for (const p of compositions) {
      expect([p.image!.source10bits, p.export!.source10bits]).toEqual([true, true]);
      const cadrage = { valeur: "large" as const, zoom: 1, zoomFin: 1, pointX: 0.5, pointY: 0.38 };
      const image = { ...p.image!, images: 25, doubles: { principal: { type: "video", url: "m.mov", transparent: false } }, illustrations: {}, plans: [{ debutSec: 0, finSec: 1, type: "double", angle: "principal", cadrage }], raccords: undefined, planScenes: undefined, fondFlouCartes: undefined, fonduFinSec: undefined } as ProprietesImageComposition;
      const master = argumentsImageFfmpeg(image, { grainPct: 2, grainTaillePx: 2, vignettePct: 0 }, { doubles: { principal: { fichier: "m.mov", video: true } }, illustrations: {}, luts: [], son: "s.wav", cartes: {} }, 1, "master.mov");
      expect([apres(master, "-pix_fmt"), apres(master, "-crf")]).toEqual(["yuv420p10le", "8"]);
      expect(apres(reglagesVideo(p.export!), "-x264-params")).toContain("aq-mode=3");
    }
  });
});

describe("C-16 · les étapes de l'outil", () => {
  it("4 encodages, un seul à forte perte", () => {
    expect(liste.map((e) => e.nom)).toEqual(["passe", "cadrage", "habillage", "export"]);
    expect(compterEncodages(liste)).toEqual({ total: 4, avecPerte: 1 });
  });
  it.each([
    ["passe", "def commande_encodeur"],
    ["cadrage", "def executer_cadrage"],
  ])("%s : mêmes réglages d'encodage qu'image.py", (nom, fonction) => {
    const args = liste.find((e) => e.nom === nom)!.args;
    const code = SOURCE.slice(SOURCE.indexOf(fonction));
    const bloc = code.slice(code.indexOf('"-c:v", "libx264"'), code.indexOf('"-g",'));
    const attendus = [...bloc.matchAll(/"([^"]*)"|str\(CRF_INTERMEDIAIRE\)/g)].map((m) => m[1] ?? /^CRF_INTERMEDIAIRE = (\d+)/m.exec(SOURCE)![1]);
    const debut = args.indexOf("-c:v");
    expect(args.slice(debut, debut + attendus.length)).toEqual(attendus);
    expect(args.join(" ")).toContain("format=yuv420p10le");
  });
  it("le cadrage reprend le filtre d'image.py", () => {
    expect(apres(liste[1].args, "-vf")).toContain("crop=1080:1920:0:0,scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p10le,setparams=");
  });
  it("verdict : sous 0,5 point de VMAF on garde, au-delà on ouvre une fiche", () => {
    expect(verdict({ passe: { vmaf: 97 }, cadrage: { vmaf: 96.6 } })).toEqual({ perteCadrage: 0.4, suite: "garder" });
    expect(verdict({ passe: { vmaf: 97 }, cadrage: { vmaf: 96 } })).toEqual({ perteCadrage: 1, suite: "ouvrir-une-fiche" });
    expect(verdict({ passe: { psnr: 50 }, cadrage: { psnr: 40 } })).toEqual({ perteCadrage: null, suite: "garder" });
  });
  it("une prise privée dans le dépôt est refusée, sans dire son chemin", () => {
    expect(() => refuserDansLeDepot(join(process.cwd(), "docs"))).toThrow(/hors du dépôt/);
    expect(() => refuserDansLeDepot(join(process.cwd(), "docs"))).not.toThrow(new RegExp(process.cwd()));
    expect(() => refuserDansLeDepot(tmpdir())).not.toThrow();
  });
});

describe.skipIf(!FFMPEG)("C-16 · comparer des images alignées (FFmpeg réel)", () => {
  it("même fichier, une image de retard : détecté, aucune note", () => {
    const dossier = mkdtempSync(join(tmpdir(), "generations-"));
    try {
      const ecrire = (nom: string, filtre: string) => {
        const r = spawnSync("ffmpeg", ["-v", "error", "-nostdin", "-y", "-f", "lavfi", "-i", "testsrc2=s=160x284:r=25:d=1", "-vf", filtre, "-c:v", "libx264", "-qp", "0", join(dossier, nom)]);
        expect(r.status).toBe(0);
        return join(dossier, nom);
      };
      const reference = ecrire("reference.mp4", "format=yuv420p");
      const retard = ecrire("retard.mp4", "trim=start_frame=1,setpts=PTS-STARTPTS,format=yuv420p");
      expect(noter(reference, reference, { cadence: 25 }).psnr).toBeGreaterThan(80);
      expect(() => noter(reference, retard, { cadence: 25 })).toThrow(/décalées/);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  }, 120_000);
});
