/** V1-A · refus visible à la souris : une carte fixe dit sa raison, une carte glissable n'en dit pas. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrilleSemaine } from "@/components/calendrier/GrilleSemaine";
import { raisonAuGeste } from "@/components/calendrier/useGlisse";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const AUJ = "2026-11-11";
const carte = (cle: string, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle, jour: "2026-11-13", reseau: "linkedin", type: "video", etat: "brouillon", heure: "09:00", titre: "T", ...o });

describe("V1-A · raisonAuGeste", () => {
  it("publiée : « Déjà publiée »", () => expect(raisonAuGeste(carte("p", { etat: "publie" }), AUJ)).toContain("Déjà publiée"));
  it("jour passé : « Jour passé »", () => expect(raisonAuGeste(carte("q", { jour: "2026-11-10" }), AUJ)).toContain("Jour passé"));
  it("reprise de Zernio : chez Zernio", () => expect(raisonAuGeste({ ...carte("r"), chezDiffuseur: true } as unknown as EntreeCarte, AUJ)).toContain("Zernio"));
  it("carte glissable : aucune raison", () => expect(raisonAuGeste(carte("s", { replanifiable: true }), AUJ)).toBeNull());
});

describe("V1-A · rendu", () => {
  const html = renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={[carte("a", { replanifiable: true }), carte("p", { etat: "publie", titre: "Fixe" })]} onDeplacer={() => undefined} />);
  it("la carte fixe porte le curseur interdit", () => expect(html).toContain("cursor-not-allowed"));
  it("l'aide au glisser est visible (pas seulement pour les lecteurs d'écran)", () => expect(html).toMatch(/<p class="(?!sr-only)[^"]*">Pour déplacer une publication/));
  it("l'enveloppe glissable existe", () => expect(html).toContain('data-glissable="a"'));
});
