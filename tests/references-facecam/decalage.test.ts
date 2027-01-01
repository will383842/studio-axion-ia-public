/** X-41 : 80 ms de décalage entre le son et l'image, introduites exprès, doivent se voir. Vidéos fabriquées ici. */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparer } from "../../outils/references-facecam/comparer.mjs";
import { releverDossier } from "../../outils/references-facecam/relever.mjs";

const MANQUANTS = ["ffmpeg", "ffprobe"].filter((p) => spawnSync(p, ["-version"]).status !== 0);
if (MANQUANTS.length) process.stderr.write(`[références face caméra] décalage SAUTÉ : ${MANQUANTS.join(", ")} absent.\n`);

const ffmpeg = (args: string[]) => void execFileSync("ffmpeg", ["-v", "error", "-nostdin", "-y", ...args]);

// Sans ffmpeg : la règle qui juge le décalage tourne partout, même quand l'essai vidéo est sauté.
describe("décalage son et image, sur des relevés écrits", () => {
  const releve = (debut: number | null, fin: number | null) => ({
    version: 1,
    ffmpeg: "6.1.1",
    prises: { essai: { cadence: 25, dureeSec: 4, coupes: [[0, 4]], niveauLufs: -14, creteDbtp: -1, peauLab: [60, 15, 20], decalageDebutMs: debut, decalageFinMs: fin } },
    sousTitres: {},
  });
  const vus = (debut: number | null, fin: number | null) => comparer(releve(0, 0), releve(debut, fin)).map((e) => e.mesure);

  it("80 ms se voient au début et à la fin, 40 ms restent tolérées", () => {
    expect(vus(0, 0)).toEqual([]);
    expect(vus(40, -40)).toEqual([]);
    expect(vus(80, 80)).toEqual(["decalageDebutMs", "decalageFinMs"]);
    expect(vus(0, -80)).toEqual(["decalageFinMs"]);
  });

  it("une mesure disparue est un écart", () => {
    expect(vus(null, 0)).toEqual(["decalageDebutMs"]);
  });
});

describe.skipIf(MANQUANTS.length > 0)(`décalage son et image${MANQUANTS.length ? ` (SAUTÉ : ${MANQUANTS.join(", ")} absent)` : ""}`, () => {
  let racine = "";
  const dossier = (nom: string) => join(racine, nom);

  beforeAll(() => {
    racine = mkdtempSync(join(tmpdir(), "decalage-facecam-"));
    for (const nom of ["juste", "decale"]) {
      mkdirSync(join(dossier(nom), "prises"), { recursive: true });
      writeFileSync(join(dossier(nom), "essai-commande.json"), JSON.stringify({ gardes: [{ debutSec: 0, finSec: 4 }] }));
    }
    const juste = join(dossier("juste"), "essai-montee.mp4");
    // 4 s : une image blanche et un son aigu à 1 s, puis à 3 s.
    ffmpeg([
      "-f", "lavfi", "-i", "color=c=0x604030:s=1080x1920:r=25:d=4",
      "-f", "lavfi", "-i", "aevalsrc='0.5*sin(2*PI*3000*t)*(between(t,1,1.1)+between(t,3,3.1))':s=48000:d=4",
      "-vf", "drawbox=c=white:t=fill:enable='between(t,0.99,1.03)+between(t,2.99,3.03)'",
      "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", juste,
    ]);
    ffmpeg(["-i", juste, "-c:v", "copy", "-af", "adelay=80:all=1", "-c:a", "aac", "-b:a", "128k", join(dossier("decale"), "essai-montee.mp4")]);
    for (const nom of ["juste", "decale"]) ffmpeg(["-i", join(dossier(nom), "essai-montee.mp4"), "-c", "copy", join(dossier(nom), "prises", "essai.mp4")]);
  }, 120_000);

  afterAll(() => rm(racine, { recursive: true }));

  it("la même vidéo relevée deux fois : aucun écart ; 80 ms ajoutées : rouge", async () => {
    const un = await releverDossier(dossier("juste"), ["essai"]);
    const deux = await releverDossier(dossier("juste"), ["essai"]);
    expect(comparer(un, deux)).toEqual([]);
    expect(Math.abs(un.prises.essai.decalageDebutMs!)).toBeLessThanOrEqual(5);

    const decale = await releverDossier(dossier("decale"), ["essai"]);
    const ecarts = comparer(un, decale);
    expect(ecarts.map((e) => e.mesure)).toEqual(expect.arrayContaining(["decalageDebutMs", "decalageFinMs"]));
    expect(decale.prises.essai.decalageDebutMs! - un.prises.essai.decalageDebutMs!).toBeGreaterThanOrEqual(75);
  }, 120_000);
});
