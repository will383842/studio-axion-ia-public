/** V1-E (audit L8, point 2) : la carte montre le réseau en toutes lettres et le NOM du compte (jamais un identifiant brut). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteATraiter } from "@/components/a-traiter/CarteATraiter";
import { EcranATraiter } from "@/components/a-traiter/EcranATraiter";

const carte = (o: object = {}) => ({ idEvenement: "ev-1", reseau: "linkedin" as const, post: "p", lienPost: null, mot: null, motif: "mot_manuel" as const, extrait: "Bonjour", creeLe: "2026-12-01T10:00:00.000Z", statut: "a_traiter" as const, kit: null, ...o }) as never;

describe("V1-E · nom du compte sur la carte", () => {
  it("réseau en toutes lettres (pas « linkedin » brut) et nom du compte", () => {
    const h = renderToStaticMarkup(createElement(CarteATraiter, { carte: carte(), nomCompte: "Compte exemple" }));
    expect(h).toContain("LinkedIn");
    expect(h).toContain("Compte exemple");
    expect(h).not.toMatch(/>linkedin</);
  });

  it("sans nom connu : seulement le réseau, jamais l'identifiant", () => {
    const h = renderToStaticMarkup(createElement(CarteATraiter, { carte: carte({ idCompte: "abc123" }) }));
    expect(h).toContain("LinkedIn");
    expect(h).not.toContain("abc123");
  });

  it("l'écran traduit l'identifiant du compte en nom", () => {
    const vue = { etat: "normal" as const, cartes: [carte({ idCompte: "abc123" })], compteur: 1 };
    const h = renderToStaticMarkup(createElement(EcranATraiter, { vue, services: {} as never, compte: "", nomsComptes: { abc123: "Compte exemple" } }));
    expect(h).toContain("Compte exemple");
    expect(h).not.toContain("abc123");
  });
});
