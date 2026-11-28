/**
 * NIVEAU SONORE — cible et deux passes `loudnorm` : une seule source (`studio-rendu/src/operations/niveau-sonore.ts`).
 *
 * Les chaînes attendues sont RECOPIÉES de l'ancien code de `facecam-v4.ts` (littérales, pas recalculées) : la
 * refactorisation doit être pure, octet pour octet, y compris avec des marges de crête différentes. Le dernier cas
 * lit `studio-aligneur/aligneur/son.py` : la cible et la crête y sont les mêmes valeurs que dans le module.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CIBLE_LUFS, CRETE_DBTP, PLAGE_LRA, filtreLoudnormFinal, filtreLoudnormMesure, type MesureLoudnorm } from "../../studio-rendu/src/operations/niveau-sonore";
import { filtreLoudnormFinal as filtreLoudnormFinalV4, filtreLoudnormMesure as filtreLoudnormMesureV4 } from "../../studio-rendu/src/operations/facecam-v4";

const MESURE: MesureLoudnorm = {
  input_i: "-27.40",
  input_tp: "-12.90",
  input_lra: "6.10",
  input_thresh: "-38.00",
  target_offset: "0.30",
};

/** Chaînes de l'ancien code, recopiées telles quelles. */
const CAS: { marge: number; mesure: string; final: string }[] = [
  {
    marge: 1,
    mesure: "loudnorm=I=-14:TP=-2.5:LRA=11:print_format=json",
    final: "loudnorm=I=-14:TP=-2.5:LRA=11:measured_I=-27.40:measured_TP=-12.90:measured_LRA=6.10:measured_thresh=-38.00:offset=0.30:linear=true,aresample=48000",
  },
  {
    marge: 2,
    mesure: "loudnorm=I=-14:TP=-3.5:LRA=11:print_format=json",
    final: "loudnorm=I=-14:TP=-3.5:LRA=11:measured_I=-27.40:measured_TP=-12.90:measured_LRA=6.10:measured_thresh=-38.00:offset=0.30:linear=true,aresample=48000",
  },
  {
    marge: 4.5,
    mesure: "loudnorm=I=-14:TP=-6:LRA=11:print_format=json",
    final: "loudnorm=I=-14:TP=-6:LRA=11:measured_I=-27.40:measured_TP=-12.90:measured_LRA=6.10:measured_thresh=-38.00:offset=0.30:linear=true,aresample=48000",
  },
  {
    marge: 0.25,
    mesure: "loudnorm=I=-14:TP=-1.75:LRA=11:print_format=json",
    final: "loudnorm=I=-14:TP=-1.75:LRA=11:measured_I=-27.40:measured_TP=-12.90:measured_LRA=6.10:measured_thresh=-38.00:offset=0.30:linear=true,aresample=48000",
  },
  {
    marge: 5,
    mesure: "loudnorm=I=-14:TP=-6.5:LRA=11:print_format=json",
    final: "loudnorm=I=-14:TP=-6.5:LRA=11:measured_I=-27.40:measured_TP=-12.90:measured_LRA=6.10:measured_thresh=-38.00:offset=0.30:linear=true,aresample=48000",
  },
];

describe("niveau sonore · constantes", () => {
  it("cible -14 LUFS, crête -1,5 dBTP, plage de sonie 11 LU", () => {
    expect(CIBLE_LUFS).toBe(-14);
    expect(CRETE_DBTP).toBe(-1.5);
    expect(PLAGE_LRA).toBe(11);
  });
});

describe("niveau sonore · deux passes loudnorm, chaînes identiques à l'ancien code", () => {
  it("sans marge explicite, la première marge de la liste s'applique", () => {
    expect(filtreLoudnormMesure()).toBe(CAS[0].mesure);
    expect(filtreLoudnormFinal(MESURE)).toBe(CAS[0].final);
  });

  it.each(CAS)("marge $marge dB : passe 1 (mesure) et passe 2 (gain), octet pour octet", ({ marge, mesure, final }) => {
    expect(filtreLoudnormMesure(marge)).toBe(mesure);
    expect(filtreLoudnormFinal(MESURE, marge)).toBe(final);
  });
});

describe("facecam-v4 · le site v4 garde exactement les mêmes passes", () => {
  it("marge par défaut et marge explicite : mêmes chaînes que le module", () => {
    expect(filtreLoudnormMesureV4()).toBe(CAS[0].mesure);
    expect(filtreLoudnormFinalV4(MESURE)).toBe(CAS[0].final);
    expect(filtreLoudnormMesureV4(5)).toBe(CAS[4].mesure);
    expect(filtreLoudnormFinalV4(MESURE, 5)).toBe(CAS[4].final);
  });
});

describe("niveau sonore · cohérence avec l'aligneur Python", () => {
  it("son.py vise la même cible et la même crête que le module", () => {
    const source = readFileSync(join(__dirname, "..", "..", "studio-aligneur", "aligneur", "son.py"), "utf8");
    const cible = /^CIBLE_LUFS\s*=\s*(-?[\d.]+)/m.exec(source);
    const crete = /^CRETE_DBTP\s*=\s*(-?[\d.]+)/m.exec(source);
    expect(cible).not.toBeNull();
    expect(crete).not.toBeNull();
    expect(Number(cible![1])).toBe(CIBLE_LUFS);
    expect(Number(crete![1])).toBe(CRETE_DBTP);
  });
});
