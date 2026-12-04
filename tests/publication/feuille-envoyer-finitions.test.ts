/** V1-C : l'échec de l'enregistrement du kit se voit, « Décliner » (inactif) est masqué, le bouton de tri montre son choix. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const lire = (f: string) => readFileSync(join(__dirname, "../..", f), "utf8");

describe("V1-C · finitions", () => {
  it("KitPublication : le départ de l'éditeur ne perd plus un échec en silence", () => {
    const s = lire("src/components/publication/KitPublication.tsx");
    expect(s).not.toMatch(/void modifierTexteKitAction\([^)]*\);/);
    expect(s).toMatch(/modifierTexteKitAction\(videoId, r\.reseau, texte, mots, titre \|\| undefined\)\.then/);
    expect(s).toMatch(/auDepart[\s\S]{0,400}notifier\.erreur/);
  });

  it("EnTeteVideo : plus de ligne « Décliner » inactive", () => {
    expect(lire("src/components/videos/EnTeteVideo.tsx")).not.toMatch(/libelle: "Décliner"/);
  });

  it("GalerieVideos : le bouton de tri dit quel tri est choisi", () => {
    const s = lire("src/components/videos/GalerieVideos.tsx");
    expect(s).toMatch(/Trier : /);
  });
});
