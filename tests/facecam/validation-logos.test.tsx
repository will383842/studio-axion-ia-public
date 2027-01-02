/** D-12b : l'écran des logos. Rendu serveur (jsdom n'est pas installé). Logos inventés. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MENTION_MARQUES } from "@/briques/motion/logos-outils/manifeste";
import { ValidationLogos } from "@/components/facecam/parcours/ValidationLogos";
import type { EtatLogo, VueLogo } from "@/services/logos-outils";

const logo = (etat: EtatLogo, plus: Partial<VueLogo> = {}): VueLogo => ({
  outil: "outil",
  nom: "Outil",
  dessin: { vue: [0, 0, 24, 24], noeuds: [["path", { d: "M1 1h22v22z", fill: "#0000ff" }]] },
  empreinte: "e",
  etat,
  ...plus,
});
const rendre = (logos: VueLogo[]) =>
  renderToStaticMarkup(createElement(ValidationLogos, { logos, decider: async () => ({ ok: true as const, donnees: logos }) })).replace(/&#x27;/g, "'");
const boutons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

describe("ValidationLogos", () => {
  it.each<[EtatLogo, string, string[]]>([
    ["deja-accepte", "Déjà accepté", ["Retirer le logo de Outil"]],
    ["accepte", "Accepté le 2 janvier", ["Retirer le logo de Outil"]],
    ["refuse", "Refusé", ["Accepter le logo de Outil"]],
    ["a-valider", "À valider", ["Accepter le logo de Outil", "Refuser le logo de Outil"]],
    ["conditions-inconnues", "Conditions pas encore vérifiées", ["Refuser le logo de Outil"]],
    ["interdit", "La marque ne le permet pas", []],
    ["dessin-change", "Le dessin a changé depuis votre accord", ["Accepter le logo de Outil", "Refuser le logo de Outil"]],
  ])("%s : « %s » et les bons boutons", (etat, phrase, attendus) => {
    const html = rendre([logo(etat, etat === "accepte" ? { le: "2027-01-02T10:00:00.000Z" } : {})]);
    expect(html).toContain(phrase);
    expect(boutons(html)).toEqual(attendus);
  });

  it("un « non » déjà donné sans conditions : dit, et le bouton disparaît", () => {
    const html = rendre([logo("conditions-inconnues", { le: "2027-01-02T10:00:00.000Z" })]);
    expect(html).toContain("refusé le 2 janvier");
    expect(boutons(html)).toEqual([]);
  });

  it("le dessin garde ses couleurs, le lien et les conditions sont là, la mention en bas", () => {
    const html = rendre([logo("a-valider", { page: "https://marque.exemple/charte", conditions: "Citation permise." })]);
    expect(html).toContain('fill="#0000ff"');
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toContain('href="https://marque.exemple/charte"');
    expect(html).toContain("Citation permise.");
    expect(html).toContain(MENTION_MARQUES.replace(/&#x27;/g, "'"));
    expect(html).toContain("reste dans les vidéos déjà faites");
    expect(html).toContain("min-h-11");
  });

  it("vide : « Aucun logo à valider »", () => {
    expect(rendre([])).toContain("Aucun logo à valider");
  });

  it("n'importe aucune action et n'écrit aucune couleur de logo", () => {
    const source = readFileSync("src/components/facecam/parcours/ValidationLogos.tsx", "utf8");
    expect(source).not.toMatch(/from "@\/app\/|actions-facecam/);
    expect(source.toLowerCase()).not.toContain("#0000ff");
  });
});
