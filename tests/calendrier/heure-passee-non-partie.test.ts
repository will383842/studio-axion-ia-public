import { describe, expect, it } from "vitest";
import { heurePasseeNonPartie, phraseEtat } from "@/components/calendrier/FicheEntree";

const entree = { etat: "programme", jour: "2026-11-30", heure: "17:30", envoiAbsent: false } as const;
// 17:30 à Paris, le 30/11/2026 (hiver) = 16:30 UTC
const T = Date.parse("2026-11-30T16:30:00Z");

describe("heure passée non partie", () => {
  it("avant l'heure : partira seule", () => {
    expect(phraseEtat(entree as never, { envoiAllume: true, maintenant: T - 60_000 })).toMatch(/Partira seule/);
  });
  it("6 minutes après l'heure : jamais « partira seule »", () => {
    const p = phraseEtat(entree as never, { envoiAllume: true, maintenant: T + 6 * 60_000 });
    expect(p).toMatch(/Heure passée/);
    expect(p).not.toMatch(/Partira seule/);
    expect(p).toMatch(/peut-être déjà partie/);
  });
  it("sans horloge ou sans heure : pas d'alerte", () => {
    expect(heurePasseeNonPartie(entree as never)).toBe(false);
    expect(heurePasseeNonPartie({ jour: "2026-11-30", heure: "" } as never, T)).toBe(false);
  });
});
