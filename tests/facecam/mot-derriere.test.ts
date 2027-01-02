/** X-24b, partie pure : lire la demande d'un mot derrière la personne. Aucun appelant. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lireDerriere } from "@/moteurs/montage-facecam/mot-derriere";

const lire = (mot: unknown, x: Record<string, unknown> = {}) => lireDerriere({ facecamDerriere: { mot, debutMot: 3, ...x } });

describe("X-24b · lireDerriere", () => {
  it.each(["SIMPLE", "80%", "80 %", "2 700 €", "NON"])("« %s » : un seul mot ou chiffre", (mot) => {
    expect(lire(mot)).toEqual({ mot, debutMot: 3 });
  });
  it("garde la hauteur demandée", () => {
    expect(lire("SIMPLE", { hauteur: "plus-haut" })).toEqual({ mot: "SIMPLE", debutMot: 3, hauteur: "plus-haut" });
  });
  it.each([["deux mots", "TRÈS BON"], ["un signe", "A"], ["neuf signes", "ABCDEFGHI"], ["vide", ""], ["pas un texte", 80], ["un bandeau de nom", "M. Bo"]])("%s : null", (_n, mot) => {
    expect(lire(mot)).toBeNull();
  });
  it.each([undefined, null, "texte", 3, [], {}, { facecamDerriere: null }, { facecamDerriere: "x" }])("illisible (%j) : null, sans exception", (entrees) => {
    expect(lireDerriere(entrees)).toBeNull();
  });
  it.each([-1, 1.5, "3", Number.NaN, undefined])("debutMot %s : null", (debutMot) => {
    expect(lire("SIMPLE", { debutMot })).toBeNull();
  });
  it("hauteur inconnue : null", () => {
    expect(lire("SIMPLE", { hauteur: "au-milieu" })).toBeNull();
  });

  it("rien dans src/ ne mène à ces parties : seul l'ordre du chat, lui-même sans appelant, lit la règle du mot", () => {
    const fichiers = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "src"], { encoding: "utf8" }).split("\n").filter((f) => /\.tsx?$/.test(f));
    const importeurs = (motif: RegExp) => fichiers.filter((f) => motif.test(readFileSync(f, "utf8")));
    expect(importeurs(/from "[^"]*\/mot-derriere"/)).toEqual(["src/moteurs/montage-facecam/monteur/ordres-derriere.ts"]);
    expect(importeurs(/from "[^"]*\/(place-mot-derriere|ordres-derriere)"/)).toEqual([]);
  });
});
