/** La phrase du coût d'une vidéo, pure : un cas par ligne de la règle. */
import { describe, expect, it } from "vitest";
import { phraseCout } from "@/domaine/phrase-cout";

const phrase = (coutCentimes: number | null, plus: Partial<Parameters<typeof phraseCout>[0]> = {}) => phraseCout({ finie: true, complet: true, plusieursVersions: false, coutCentimes, ...plus });

describe("phraseCout", () => {
  it("pas finie : rien à l'écran", () => {
    expect(phrase(8, { finie: false })).toBeNull();
    expect(phrase(null, { finie: false, complet: false })).toBeNull();
  });

  it.each([
    [0, "Cette vidéo n'a rien coûté."],
    [1, "Cette vidéo a coûté environ 1 centime."],
    [8, "Cette vidéo a coûté environ 8 centimes."],
    [99, "Cette vidéo a coûté environ 99 centimes."],
    [100, "Cette vidéo a coûté environ 1,00 €."],
    [120, "Cette vidéo a coûté environ 1,20 €."],
  ])("%i centime(s), complet", (cout, attendu) => {
    expect(phrase(cout)).toBe(attendu);
  });

  it("incomplet avec un montant connu : « au moins »", () => {
    expect(phrase(8, { complet: false })).toBe("Coût non connu en entier : au moins 8 centimes.");
    expect(phrase(1, { complet: false })).toBe("Coût non connu en entier : au moins 1 centime.");
    expect(phrase(120, { complet: false })).toBe("Coût non connu en entier : au moins 1,20 €.");
  });

  it("rien de connu", () => {
    expect(phrase(null, { complet: false })).toBe("Coût non connu.");
    expect(phrase(0, { complet: false })).toBe("Coût non connu.");
    expect(phrase(null)).toBe("Coût non connu.");
  });

  it("plusieurs versions finies : dit seulement quand un montant est dit", () => {
    expect(phrase(8, { plusieursVersions: true })).toBe("Cette vidéo a coûté environ 8 centimes, toutes versions comprises.");
    expect(phrase(120, { plusieursVersions: true, complet: false })).toBe("Coût non connu en entier : au moins 1,20 €, toutes versions comprises.");
    expect(phrase(0, { plusieursVersions: true })).toBe("Cette vidéo n'a rien coûté.");
    expect(phrase(null, { plusieursVersions: true, complet: false })).toBe("Coût non connu.");
  });
});
