/** D-14, partie B : de bons et de mauvais exemples dans la consigne de choix. Aucun appel, textes inventés. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nombreDemande, verifierChoix } from "@/moteurs/montage-facecam/choix-animations";
import { consigneChoix, roleChoixAnimations } from "@/moteurs/montage-facecam/choix-animations-consigne";
import { BONS_EXEMPLES, blocExemples, MAUVAIS_EXEMPLES, motsDeLExemple } from "@/moteurs/montage-facecam/choix-animations-exemples";

const juger = (e: (typeof BONS_EXEMPLES)[number]) => {
  const mots = motsDeLExemple(e.mots);
  return verifierChoix({ choix: e.choix, mots, niveau: e.niveau, dureeSec: mots.at(-1)!.finSec, occupes: [] });
};

describe("D-14 · les exemples", () => {
  it("six bons (dont un à zéro animation), chacun sans aucune faute au niveau annoncé", () => {
    expect(BONS_EXEMPLES).toHaveLength(6);
    expect(BONS_EXEMPLES.filter((e) => !e.choix.length)).toHaveLength(1);
    for (const e of BONS_EXEMPLES) {
      const v = juger(e);
      expect(v.fautes, e.mots).toEqual([]);
      expect(e.choix.length).toBeLessThanOrEqual(nombreDemande(e.niveau, motsDeLExemple(e.mots).at(-1)!.finSec).max);
    }
  });

  it("trois mauvais, chacun rend le code annoncé", () => {
    expect(MAUVAIS_EXEMPLES).toHaveLength(3);
    for (const e of MAUVAIS_EXEMPLES) expect([...new Set(juger(e).fautes.map((f) => f.code))], e.faute).toEqual([e.code]);
  });

  it("le bloc tient en 4 000 caractères, sans dessin interdit ni texte du jeu d'essai", () => {
    const bloc = blocExemples();
    expect(bloc.length).toBeLessThanOrEqual(4000);
    expect(bloc).not.toMatch(/FilEtape|FriseEtapes/);
    const jeu = readFileSync("tests/fixtures/choix-animations/textes.json", "utf8");
    for (const e of [...BONS_EXEMPLES, ...MAUVAIS_EXEMPLES]) expect(jeu).not.toContain(e.mots.slice(0, 30));
  });

  it("sans argument, la consigne est celle d'avant ; avec, le bloc s'ajoute à la fin, toujours le même", () => {
    expect(consigneChoix({ exemples: false })).toBe(consigneChoix());
    expect(consigneChoix()).not.toContain(blocExemples());
    expect(consigneChoix({ exemples: true })).toBe(`${consigneChoix()}\n\n${blocExemples()}`);
    expect(roleChoixAnimations({ exemples: true }).consigne).toBe(consigneChoix({ exemples: true }));
    expect(roleChoixAnimations().consigne).toBe(consigneChoix());
  });
});
