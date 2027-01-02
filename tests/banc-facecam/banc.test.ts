/** Banc d'essai face caméra : liste des prises, commandes de fabrication et calculs de mesure. Sans ffmpeg. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commandeFabriquer, couleurDansLeSignal } from "../../outils/banc-facecam/fabriquer.mjs";
import { compterCoupes, debutsBlancs, debutsClaquements, decalagesMs, lireNiveauLufs, octetsDossier } from "../../outils/banc-facecam/mesurer.mjs";
import { CLAQUEMENTS_SEC, PRISES } from "../../outils/banc-facecam/prises.mjs";

const prise = (id: string) => PRISES.find((p) => p.id === id)!;
const commande = (id: string) => commandeFabriquer(prise(id), "/dossier").join(" ");

describe("les 9 prises", () => {
  it("neuf identifiants uniques", () => {
    expect(PRISES.map((p) => p.id).sort()).toEqual(
      ["cadence-variable", "hdr-vertical-tourne", "hlg", "horizontale", "longue-cadence-variable", "sombre", "tournee-90", "trente-images", "verticale"],
    );
  });

  it("les mots sont croissants et tiennent dans la durée ; durées attendues", () => {
    for (const p of PRISES) {
      expect(p.mots.length, p.id).toBeGreaterThan(5);
      let fin = 0;
      for (const m of p.mots) {
        expect(m.debut, `${p.id} ${m.texte}`).toBeGreaterThanOrEqual(fin);
        expect(m.fin).toBeGreaterThan(m.debut);
        fin = m.fin;
      }
      expect(fin, p.id).toBeLessThanOrEqual(p.dureeSec);
      if (p.id === "longue-cadence-variable") expect(p.dureeSec).toBe(180);
      else {
        expect(p.dureeSec).toBeGreaterThanOrEqual(8);
        expect(p.dureeSec).toBeLessThanOrEqual(12);
      }
    }
  });

  it("chaque claquement tombe pendant un mot (les coupes le gardent) et sur une image de la source", () => {
    const { mots } = prise("longue-cadence-variable");
    for (const t of CLAQUEMENTS_SEC) {
      expect(Number.isInteger(t)).toBe(true);
      expect(mots.some((m) => m.debut <= t && m.fin >= t + 0.1), `claquement ${t}`).toBe(true);
    }
  });

  it("la commande porte la bonne rotation", () => {
    for (const p of PRISES) {
      const c = commande(p.id);
      if (p.rotation === 90) expect(c, p.id).toContain("-display_rotation:v:0 90");
      else expect(c, p.id).not.toContain("display_rotation");
    }
    expect(PRISES.filter((p) => p.rotation === 90).map((p) => p.id).sort()).toEqual(["hdr-vertical-tourne", "tournee-90"]);
  });

  it("la commande porte la bonne cadence", () => {
    expect(commande("verticale")).toContain("r=25");
    expect(commande("trente-images")).toContain("r=30");
    for (const id of ["cadence-variable", "longue-cadence-variable"]) {
      expect(prise(id).cadence).toBe("variable");
      expect(commande(id)).toContain("settb=1/600,setpts=");
      expect(commande(id)).toContain("-fps_mode passthrough");
    }
  });

  it("la commande porte le bon transfert", () => {
    expect(commande("hlg")).toContain("-color_trc arib-std-b67");
    expect(commande("hdr-vertical-tourne")).toContain("-color_trc smpte2084");
    for (const p of PRISES.filter((x) => x.couleurs === "sdr")) expect(commande(p.id), p.id).toContain("-color_trc bt709");
    for (const id of ["hlg", "hdr-vertical-tourne"]) expect(commande(id)).toContain("yuv420p10le");
  });

  it("les couleurs des prises HDR sont écrites en HLG et en PQ", () => {
    expect(couleurDansLeSignal("0xffffff", "sdr")).toBe("0xffffff");
    // Blanc SDR (203 cd/m²) : 75 % du signal HLG, 58 % du signal PQ.
    expect(couleurDansLeSignal("0xffffff", "hlg")).toBe("0xbfbfbf");
    expect(couleurDansLeSignal("0xffffff", "hdr")).toBe("0x949494");
  });

  it("le fichier est écrit dans le dossier reçu", () => {
    for (const p of PRISES) expect(commandeFabriquer(p, "/dossier").at(-1)).toBe(join("/dossier", `${p.id}.mp4`));
  });
});

describe("calculs des mesures, sur des relevés écrits à la main", () => {
  it("passages retirés : avant, entre (plus de 0,04 s) et après", () => {
    expect(compterCoupes([{ debutSec: 0, finSec: 10 }], 10)).toBe(0);
    expect(compterCoupes([{ debutSec: 1, finSec: 4 }, { debutSec: 4.04, finSec: 6 }, { debutSec: 7, finSec: 9 }], 10)).toBe(3);
    expect(compterCoupes([], 10)).toBe(1);
  });

  it("images blanches : le début de chaque groupe, à la cadence donnée", () => {
    expect(debutsBlancs([10, 10, 255, 255, 10, 10, 250, 10], 25)).toEqual([0.08, 0.24]);
    expect(debutsBlancs([10, 20, 30], 25)).toEqual([]);
  });

  it("claquements : le premier échantillon fort de chaque rafale", () => {
    const son = new Float32Array(4000);
    son.fill(0.8, 1000, 1080);
    son.fill(0.7, 3000, 3080);
    son[2000] = 0.1;
    expect(debutsClaquements(son, 1000)).toEqual([1, 3]);
    expect(debutsClaquements(new Float32Array(100), 1000)).toEqual([]);
  });

  it("décalage son − image, seulement avec deux images blanches", () => {
    expect(decalagesMs([1, 9], [1.02, 8.99])).toEqual({ decalageDebutMs: 20, decalageFinMs: -10 });
    expect(decalagesMs([1], [1])).toEqual({ decalageDebutMs: null, decalageFinMs: null });
    expect(decalagesMs([1, 9], [1])).toEqual({ decalageDebutMs: null, decalageFinMs: null });
  });

  it("niveau sonore : la valeur du résumé, pas les valeurs courantes", () => {
    expect(lireNiveauLufs("t: 1 I: -70.0 LUFS\nSummary:\n  Integrated loudness:\n    I:         -14.2 LUFS\n")).toBe(-14.2);
    expect(() => lireNiveauLufs("rien")).toThrow();
  });

  it("place : tous les fichiers du dossier de travail, sous-dossiers compris", async () => {
    const d = mkdtempSync(join(tmpdir(), "banc-place-"));
    mkdirSync(join(d, "sous"));
    writeFileSync(join(d, "a"), "12345");
    writeFileSync(join(d, "sous", "b"), "123");
    expect(await octetsDossier(d)).toBe(8);
    await rm(d, { recursive: true });
  });
});

describe("le son d'essai tient dans les limites de FFmpeg", () => {
  /** Plus grand nombre de « + » au même niveau de parenthèses : FFmpeg les empile en profondeur, et la version 8 refuse. */
  const chaineMax = (expression: string) => {
    const niveaux = [0];
    let max = 0;
    for (const c of expression) {
      if (c === "(") niveaux.push(0);
      else if (c === ")") niveaux.pop();
      else if (c === "+") max = Math.max(max, ++niveaux[niveaux.length - 1]!);
    }
    return max;
  };

  it("aucune longue chaîne de sommes, même avec des centaines de mots", () => {
    const mots = Array.from({ length: 400 }, (_, i) => ({ texte: "mot", debut: i * 0.45, fin: i * 0.45 + 0.3 }));
    const args = commandeFabriquer({ ...prise("longue-cadence-variable"), mots }, "/dossier");
    const expressions = args.filter((a) => a.includes("between("));
    expect(expressions).toHaveLength(2);
    for (const e of expressions) expect(chaineMax(e)).toBeLessThanOrEqual(2);
    expect(expressions.join("").match(/between\(t,/g)!.length).toBeGreaterThanOrEqual(400);
  });
});
