/**
 * Code à scanner fait chez nous : correction d'erreur, repères, information de format et contenu relu module par
 * module. Aucune bibliothèque, aucun réseau.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { codeAScanner, correctionReedSolomon } from "@/lib/code-a-scanner";

type Code = NonNullable<ReturnType<typeof codeAScanner>>;

/** Information de format relue près du coin haut gauche : niveau (bits 14-13) et masque (bits 12-10). */
function format(c: Code) {
  const places: [number, number][] = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const lu = places.reduce((s, [x, y], i) => s | (Number(c.noir(x, y)) << i), 0);
  const n = c.taille;
  let second = 0;
  for (let i = 0; i < 8; i++) second |= Number(c.noir(n - 1 - i, 8)) << i;
  for (let i = 8; i < 15; i++) second |= Number(c.noir(8, n - 15 + i)) << i;
  expect(second).toBe(lu);
  const clair = lu ^ 0x5412;
  let reste = clair >> 10;
  for (let i = 0; i < 10; i++) reste = (reste << 1) ^ ((reste >> 9) * 0x537);
  expect(clair & 0x3ff).toBe(reste & 0x3ff);
  return { niveau: clair >> 13, masque: (clair >> 10) & 7 };
}

describe("code à scanner · correction d'erreur", () => {
  it("le cas connu de la version 1, correction M", () => {
    const donnees = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(correctionReedSolomon(donnees, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });
});

describe("code à scanner · dessin", () => {
  const c = codeAScanner("https://studio.exemple/ecrire/sujets/sm-essai/lire/var-essai")!;

  it("trois repères aux coins, aucun au quatrième", () => {
    const repere = (x0: number, y0: number) => {
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 7; x++) if (c.noir(x0 + x, y0 + y) !== (Math.max(Math.abs(x - 3), Math.abs(y - 3)) !== 2)) return false;
      }
      return true;
    };
    expect([repere(0, 0), repere(c.taille - 7, 0), repere(0, c.taille - 7), repere(c.taille - 7, c.taille - 7)]).toEqual([true, true, true, false]);
  });

  it("information de format : niveau M, masque valide, deux exemplaires pareils", () => {
    const f = format(c);
    expect(f.niveau).toBe(0);
    expect(f.masque).toBeGreaterThanOrEqual(0);
    expect(f.masque).toBeLessThanOrEqual(7);
  });

  it("dessin entier inchangé : empreinte d'un code vérifié hors du dépôt avec un lecteur indépendant", () => {
    let dessin = "";
    for (let y = 0; y < c.taille; y++) for (let x = 0; x < c.taille; x++) dessin += c.noir(x, y) ? "1" : "0";
    expect(createHash("sha256").update(dessin).digest("hex")).toBe("69c824d8e69dd725e4001d3ddd1e0a6334a7b1ebc66d602b33cad00378523c24");
  });

  it("la taille suit la longueur : versions 1 à 10, 213 octets au plus, au-delà rien", () => {
    expect(codeAScanner("a".repeat(14))!.taille).toBe(21);
    expect(codeAScanner("a".repeat(15))!.taille).toBe(25);
    expect(codeAScanner("a".repeat(213))!.taille).toBe(57);
    expect(codeAScanner("a".repeat(214))).toBeNull();
    expect(codeAScanner("é".repeat(107))).toBeNull();
  });
});
