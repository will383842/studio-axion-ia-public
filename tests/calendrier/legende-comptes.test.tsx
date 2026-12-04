/** D3 : la légende liste les comptes, lus dans les canaux (jamais codés en dur). */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LegendeCalendrier } from "@/components/calendrier/LegendeCalendrier";

const canaux = [
  { id: "x:li:page", nom: "Axion IA", service: "linkedin" },
  { id: "x:fb:2", nom: "Page de Prénom Test", service: "facebook" },
  { id: "ig-1", nom: "Compte Instagram", service: "instagram" },
];
describe("LegendeCalendrier · comptes", () => {
  it("un bloc « Comptes » avec une pastille par compte LinkedIn ou Facebook, noms lus dans les canaux", () => {
    const html = renderToStaticMarkup(<LegendeCalendrier canaux={canaux} />);
    expect(html).toContain("data-legende-comptes");
    expect(html).toContain("Axion IA");
    expect(html).toContain("Page de Prénom Test");
    expect(html).toContain('data-compte-famille="marque"');
    expect(html).toContain('data-compte-famille="personne"');
    expect(html).not.toContain("Compte Instagram");
  });
  it("sans canaux : pas de bloc, légende inchangée", () => {
    const html = renderToStaticMarkup(<LegendeCalendrier />);
    expect(html).not.toContain("data-legende-comptes");
    expect(html).toContain("data-legende-reseaux");
  });
});
