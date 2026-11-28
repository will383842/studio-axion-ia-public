/**
 * NIVEAU SONORE — cible et deux passes `loudnorm` : une seule source (`studio-rendu/src/operations/niveau-sonore.ts`).
 *
 * Les chaînes attendues sont RECOPIÉES de l'ancien code de `facecam-v4.ts` (littérales, pas recalculées) : la
 * refactorisation doit être pure, octet pour octet, y compris avec des marges de crête différentes. Le dernier cas
 * lit `studio-aligneur/aligneur/son.py` : la cible et la crête y sont les mêmes valeurs que dans le module.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CIBLE_LUFS, CRETE_DBTP, MARGES_PIC_AAC_DB, PLAGE_LRA, filtreLoudnormFinal, filtreLoudnormMesure, type MesureLoudnorm } from "../../studio-rendu/src/operations/niveau-sonore";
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
  // Marges non entières : l'attendu fige l'arrondi `toFixed(2)` de `CRETE_DBTP - marge` (-1.5 - 0.14 = -1.64,
  // -1.5 - 0.333 = -1.833 → -1.83). Ces chaînes sont littérales, pas recalculées par le code testé.
  {
    marge: 0.14,
    mesure: "loudnorm=I=-14:TP=-1.64:LRA=11:print_format=json",
    final: "loudnorm=I=-14:TP=-1.64:LRA=11:measured_I=-27.40:measured_TP=-12.90:measured_LRA=6.10:measured_thresh=-38.00:offset=0.30:linear=true,aresample=48000",
  },
  {
    marge: 0.333,
    mesure: "loudnorm=I=-14:TP=-1.83:LRA=11:print_format=json",
    final: "loudnorm=I=-14:TP=-1.83:LRA=11:measured_I=-27.40:measured_TP=-12.90:measured_LRA=6.10:measured_thresh=-38.00:offset=0.30:linear=true,aresample=48000",
  },
];

/** Remplace les commentaires par des espaces (les sauts de ligne restent) : le test ne lit que le code. */
function codeSansCommentaires(source: string): string {
  let sortie = "";
  let etat: "code" | "ligne" | "bloc" | "chaine" | "gabarit" = "code";
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    const suivant = source[i + 1];
    if (etat === "ligne") {
      if (c === "\n") {
        etat = "code";
        sortie += c;
      }
    } else if (etat === "bloc") {
      if (c === "*" && suivant === "/") {
        etat = "code";
        i++;
      } else if (c === "\n") sortie += c;
    } else if (etat === "chaine" || etat === "gabarit") {
      sortie += c;
      if (c === "\\") {
        sortie += suivant ?? "";
        i++;
      } else if ((etat === "chaine" && (c === '"' || c === "'")) || (etat === "gabarit" && c === "`")) {
        etat = "code";
      }
    } else if (c === "/" && suivant === "/") {
      etat = "ligne";
      i++;
    } else if (c === "/" && suivant === "*") {
      etat = "bloc";
      i++;
    } else {
      sortie += c;
      if (c === '"' || c === "'") etat = "chaine";
      else if (c === "`") etat = "gabarit";
    }
  }
  return sortie;
}

function fichiersSource(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    return e.isDirectory() ? fichiersSource(chemin) : /\.(ts|tsx)$/.test(e.name) ? [chemin] : [];
  });
}

/** Un littéral de cible : `-14`/`-14.0` (LUFS) ou `-1.5`/`-1.50` (dBTP) en nombre autonome, pas `1e-14` ni `-1.55`. */
const CIBLE_EN_DUR = /(^|[^\w.])(?:-14(?:\.0+)?|-1\.50?)(?![.\d])/;

describe("niveau sonore · constantes", () => {
  it("cible -14 LUFS, crête -1,5 dBTP, plage de sonie 11 LU", () => {
    expect(CIBLE_LUFS).toBe(-14);
    expect(CRETE_DBTP).toBe(-1.5);
    expect(PLAGE_LRA).toBe(11);
  });

  it("marges AAC figées : 1, 2, 3, 4 et 5 dB, dans cet ordre", () => {
    expect(MARGES_PIC_AAC_DB).toEqual([1, 2, 3, 4, 5]);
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

describe("niveau sonore · une seule source", () => {
  it("la cible sonore n'est écrite en dur nulle part ailleurs dans studio-rendu/src", () => {
    const racine = join(__dirname, "..", "..", "studio-rendu", "src");
    const moduleCible = join(racine, "operations", "niveau-sonore.ts");
    // Seule exception : le harnais de contrôle ffmpeg TRANSMET la cible à `preparerSon` (paramètres de diagnostic) ;
    // il ne la définit pas. Il est hors des fichiers de cette fiche et devra importer les constantes à son tour.
    const autorises = new Map([[join(racine, "controle-ffmpeg.ts"), "harnais de contrôle : transmet la cible, ne la définit pas"]]);
    const fautifs: string[] = [];
    for (const fichier of fichiersSource(racine)) {
      if (fichier === moduleCible || autorises.has(fichier)) continue;
      const lignes = codeSansCommentaires(readFileSync(fichier, "utf8")).split("\n");
      lignes.forEach((ligne, i) => {
        if (CIBLE_EN_DUR.test(ligne)) fautifs.push(`${fichier}:${i + 1} → ${ligne.trim()}`);
      });
    }
    expect(fautifs).toEqual([]);
  });
});
