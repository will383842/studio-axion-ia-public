/** X-19b : le carnet de remarques, partie pure. Textes inventés. */
import { describe, expect, it } from "vitest";
import { consignesDesRemarques, manquantes, placerRemarque, REMARQUES, texteDeRemarque, type RemarqueFacecam } from "@/domaine/remarques-facecam";
import { entreesFacecamVides } from "@/domaine/facecam";
import { reglagesMonteurVides, type EtatMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";

const remarque = (plus: Partial<RemarqueFacecam> = {}): RemarqueFacecam => ({ id: "rem-1", versionId: "ver-1", dansPriseSec: 40, dansMontageSec: 40, texte: "Plus de lumière ici", etat: "a_envoyer", creeLe: "2026-10-01T10:00:00.000Z", ...plus });
const etat = (coupes: [number, number][] = []): EtatMonteur => ({
  facecam: { ...entreesFacecamVides(), coupes: { auto: coupes.map(([debutSec, finSec], i) => ({ id: `c${i}`, type: "silence" as const, debutSec, finSec })), retablies: [] } },
  reglages: reglagesMonteurVides(),
});

describe("X-19b · la place d'une remarque", () => {
  it("5 s coupées avant elle : 35 s ; rétablies : 40 s", () => {
    expect(placerRemarque(remarque(), etat([[10, 15]]))).toEqual({ sec: 35 });
    expect(placerRemarque(remarque(), etat())).toEqual({ sec: 40 });
  });
  it("passage retiré depuis : dit, sans effacer", () => {
    expect(placerRemarque(remarque(), etat([[38, 42]]))).toEqual({ retire: true });
  });
  it("une remarque = une consigne, triées par instant, à l'état « comprise »", () => {
    const c = consignesDesRemarques([remarque({ id: "b", dansPriseSec: 50 }), remarque({ id: "a", dansPriseSec: 5 })]);
    expect(c.map((x) => [x.id, x.dansPriseSec, x.etat, x.origine])).toEqual([["a", 5, "comprise", "ecrite"], ["b", 50, "comprise", "ecrite"]]);
  });
  it("30 remarques de 300 signes : 30 consignes, textes entiers", () => {
    const toutes = Array.from({ length: 30 }, (_, i) => remarque({ id: `r${i}`, texte: "x".repeat(300) }));
    const c = consignesDesRemarques(toutes);
    expect(c).toHaveLength(30);
    expect(c.every((x) => x.texte.length === 300)).toBe(true);
  });
  it("celle que la réponse oublie est rendue", () => {
    const trois = ["a", "b", "c"].map((id) => remarque({ id }));
    expect(manquantes(trois, [{ consigneId: "a" }, { consigneId: "b" }]).map((r) => r.id)).toEqual(["c"]);
  });
  it("le texte : espaces resserrés ; vide ou trop long : refus avec le compte, jamais coupé", () => {
    expect(texteDeRemarque("  plus   de\n lumière ")).toEqual({ texte: "plus de lumière" });
    expect(texteDeRemarque("   ")).toHaveProperty("erreur");
    expect(texteDeRemarque("y".repeat(REMARQUES.texteMax + 1))).toEqual({ erreur: "301 signes : 300 au plus." });
  });
});
