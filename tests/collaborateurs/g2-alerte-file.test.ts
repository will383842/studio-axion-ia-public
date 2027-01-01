import { describe, expect, it } from "vitest";
import { phraseAlerteFileCollaborateurs } from "@/domaine/cadence/alerte-file-collaborateurs";

describe("G2 · alerte de file des pages de collaborateurs", () => {
  it("dit la file en semaines, avec « Axion-IA.com »", () => {
    const p = phraseAlerteFileCollaborateurs({ depuisLe: "2026-01-05T08:00:00.000Z", semaines: 6 });
    expect(p).toContain("6 semaines");
    expect(p).toContain("Axion-IA.com");
  });
  it("ne dit rien sans alerte ou avec une valeur illisible", () => {
    expect(phraseAlerteFileCollaborateurs(null)).toBeNull();
    expect(phraseAlerteFileCollaborateurs(undefined)).toBeNull();
    expect(phraseAlerteFileCollaborateurs({ semaines: "x" })).toBeNull();
    expect(phraseAlerteFileCollaborateurs({ semaines: 4 })).toBeNull();
  });
});
