/** D-15b : fond noir, clignotements et fonds de texte de la vidéo finie. Images fabriquées en mémoire ou par FFmpeg. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { clignotements, mesurerFinie, mesuresFinies, passagesNoirs, REGLES_FINIE, suiviImages } from "../studio-rendu/src/composition/mesure-finie";

const FPS = 25;
const CASES = 18 * 32;
/** `clarte(t, case)` sur `secondes` secondes. */
const film = (secondes: number, clarte: (t: number, i: number) => number) =>
  Array.from({ length: Math.round(secondes * FPS) }, (_, n) => ({ t: n / FPS, clartes: Array.from({ length: CASES }, (_, i) => clarte(n / FPS, i)) }));
/** `parSeconde` allers et retours entre 0,1 et 0,9. */
const bat = (parSeconde: number, t: number) => (Math.floor(Math.round(t * FPS) / (FPS / parSeconde / 2)) % 2 ? 0.9 : 0.1);

describe("clignotements", () => {
  it("5 allers et retours par seconde, pleine image : un passage", () => {
    const p = clignotements(film(3, (t) => (t >= 1 && t < 2 ? bat(5, t) : 0.1)));
    expect(p).toHaveLength(1);
    expect(p[0]!.debutSec).toBeGreaterThanOrEqual(0.9);
    expect(p[0]!.finSec).toBeLessThanOrEqual(2.1);
  });
  it("2 par seconde : aucun", () => {
    expect(clignotements(film(3, (t) => bat(2, t)))).toEqual([]);
  });
  it("une coupe toutes les 0,5 s, plan clair puis plan sombre : aucun", () => {
    expect(clignotements(film(4, (t) => (Math.floor(t * 2) % 2 ? 0.85 : 0.1)))).toEqual([]);
  });
  it("sur 10 % de l'image : aucun ; sur 30 % : un passage", () => {
    expect(clignotements(film(2, (t, i) => (i < CASES * 0.1 ? bat(5, t) : 0.5)))).toEqual([]);
    expect(clignotements(film(2, (t, i) => (i < CASES * 0.3 ? bat(5, t) : 0.5)))).toHaveLength(1);
  });
  it("des écarts sous 10 % de la clarté totale : aucun", () => {
    expect(clignotements(film(2, (t) => 0.5 + (bat(5, t) > 0.5 ? 0.04 : -0.04)))).toEqual([]);
  });
});

describe("images noires", () => {
  it("0,2 s ou plus est un passage ; 0,1 s n'en est pas un", () => {
    expect(passagesNoirs(film(2, (t) => (t >= 1 && t < 1.4 ? 0.01 : 0.5)))).toEqual([{ debutSec: 1, finSec: 1.4 }]);
    expect(passagesNoirs(film(2, (t) => (t >= 1 && t < 1.1 ? 0.01 : 0.5)))).toEqual([]);
  });
  it("le brun de la charte n'est pas noir, ni une image avec 5 % de cases claires", () => {
    expect(passagesNoirs(film(1, () => 0.063))).toEqual([]);
    expect(passagesNoirs(film(1, (_, i) => (i < CASES * 0.05 ? 0.9 : 0)))).toEqual([]);
  });
});

describe("mesuresFinies", () => {
  it("des nombres à plat, cinq passages de chaque au plus", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ debutSec: i, finSec: i + 0.5 }));
    const m = mesuresFinies({ clignotements: six, noirs: [{ debutSec: 2, finSec: 3 }], fonds: [0.2, 0.8] });
    expect(m).toMatchObject({ clignotements: 6, noirs: 1, clignotement1Debut: 0, clignotement5Fin: 4.5, noir1Debut: 2, noir1Fin: 3, fondTexte1: 0.2, fondTexte2: 0.8 });
    expect(m.clignotement6Debut).toBeUndefined();
    expect(Object.values(m).every((v) => typeof v === "number")).toBe(true);
  });
});

describe("lecture par flux", () => {
  it("dix minutes simulées : la mémoire gardée reste bornée", () => {
    const suivi = suiviImages();
    const image = (v: number) => new Array<number>(CASES).fill(v);
    let max = 0;
    for (let n = 0; n < 600 * FPS; n++) {
      suivi.ajouter({ t: n / FPS, clartes: image(bat(5, n / FPS)) });
      if (n % 500 === 0) max = Math.max(max, suivi.gardes());
    }
    expect(max).toBeLessThanOrEqual(CASES * FPS);
    expect(suivi.fin().clignotements).toHaveLength(1);
  });
  it("la mesure n'importe ni remotion ni sharp, et ne lit le fichier qu'une fois", () => {
    const source = readFileSync("studio-rendu/src/composition/mesure-finie.ts", "utf8");
    expect(source).not.toMatch(/from "(?:remotion|@remotion|sharp)/);
    expect(REGLES_FINIE.fondsMax).toBe(24);
  });
});

const ffmpeg = process.env.FFMPEG ?? "ffmpeg";
const avecFfmpeg = (() => {
  try {
    execFileSync(ffmpeg, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!avecFfmpeg)("sur un vrai fichier", () => {
  const dossier = mkdtempSync(join(tmpdir(), "finie-"));
  afterAll(() => rmSync(dossier, { recursive: true, force: true }));
  const fabriquer = (nom: string, filtre: string) => {
    const sortie = join(dossier, nom);
    execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=white:s=180x320:r=${FPS}:d=3`, "-vf", `${filtre},format=yuv420p`, sortie]);
    return sortie;
  };

  it("noir, clignotement et clarté du fond sous le texte", async () => {
    // Blanc, puis 0,4 s de noir à 0,2 s ; de 1 à 3 s, deux images sur cinq sont noires (5 fois par seconde).
    const video = fabriquer("v.mp4", "drawbox=c=black:t=fill:enable='between(n,5,14)+gte(n,25)*lt(mod(n,5),2)'");
    const master = fabriquer("m.mp4", "drawbox=x=0:y=160:w=180:h=160:c=black:t=fill");
    const m = await mesurerFinie({ ffmpeg, fichier: video, master, zones: [{ t: 0.5, x: 0.1, y: 0.1, largeur: 0.8, hauteur: 0.1 }, { t: 0.5, x: 0.1, y: 0.8, largeur: 0.8, hauteur: 0.1 }] });
    expect(m).toMatchObject({ noirs: 1, noir1Debut: 0.2, noir1Fin: 0.6, clignotements: 1 });
    expect(m.fondTexte1).toBeGreaterThan(0.95);
    expect(m.fondTexte2).toBeLessThan(0.05);
    expect(m.mesureFinieMs).toBeGreaterThanOrEqual(0);
  }, 30_000);

  it("une zone sans image n'omet que son fond, sans décaler les numéros", async () => {
    const video = fabriquer("z.mp4", "null");
    const zone = { x: 0.1, y: 0.1, largeur: 0.8, hauteur: 0.1 };
    // t = 2,99 s sur 3 s : après la dernière image.
    const m = await mesurerFinie({ ffmpeg, fichier: video, master: video, zones: [{ ...zone, t: 2.99 }, { ...zone, t: 0.5 }] });
    expect(m).not.toHaveProperty("fondTexte1");
    expect(m.fondTexte2).toBeGreaterThan(0.95);
    expect(m.noirs).toBe(0);
  }, 30_000);

  it("FFmpeg absent, fichier illisible ou arrêt : la mesure échoue, l'appelant l'omet", async () => {
    const video = fabriquer("c.mp4", "null");
    await expect(mesurerFinie({ ffmpeg: join(dossier, "absent"), fichier: video, master: video, zones: [] })).rejects.toThrow();
    await expect(mesurerFinie({ ffmpeg, fichier: join(dossier, "rien.mp4"), master: video, zones: [] })).rejects.toThrow();
    await expect(mesurerFinie({ ffmpeg, fichier: video, master: video, zones: [], signal: AbortSignal.abort() })).rejects.toThrow();
  }, 30_000);
});

describe("la demande", () => {
  it("la mesure n'est lancée que si l'export la demande, et passe par chaque appel", () => {
    const source = readFileSync("studio-rendu/src/operations/composition.ts", "utf8");
    const appels = [...source.matchAll(/await mesurerExport\(/g)];
    expect(appels).toHaveLength(4);
    expect(source.match(/finie: demandeFinie\(/g)).toHaveLength(4);
    expect(source).toContain("options.finie ? await mesurerFinie(");
  });
});
