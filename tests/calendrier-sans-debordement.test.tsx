/** Calendrier : les protections contre le débordement sont dans le rendu (extrait limité, pastilles souples, vignette qui s'empile). Rendu serveur, aucun réseau. */
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CarteEntreeCalendrier, type EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const MOT_GEANT = "Supercalifragilisticexpialidocious".repeat(4);
const reprise: EntreeCarte = { cle: "p1", jour: "2026-12-04", reseau: "linkedin", type: "image", etat: "programme_diffuseur", heure: "09:20", titre: `${MOT_GEANT} Ce qu'un apporteur d'affaires reçoit`, chezDiffuseur: true, vignette: "/miniature.jpg", compte: "Compte-au-nom-vraiment-tres-long-sans-espace" };

describe("carte du calendrier : rien ne sort du cadre", () => {
  const h = renderToStaticMarkup(<CarteEntreeCalendrier entree={reprise} avecNomReseau={false} />);

  it("l'extrait est limité à 3 lignes, coupe les mots géants et garde le texte complet en infobulle", () => {
    expect(h).toContain("line-clamp-3");
    expect(h).toContain("break-words");
    expect(h).toContain(`title="${MOT_GEANT} Ce qu&#x27;un apporteur d&#x27;affaires reçoit"`);
  });

  it("la carte peut rétrécir (min-w-0) et sert de repère de taille à la vignette", () => {
    expect(h).toContain("@container/carte");
    expect(h).toContain("min-w-0");
    expect(h).toContain("flex-col");
    expect(h).toContain("@[170px]/carte:flex-row");
  });

  it("le nom du compte se tronque avec une infobulle", () => {
    const compte = h.match(/<span data-compte[^>]*>/)?.[0] ?? "";
    expect(compte).toContain('title="Compte-au-nom-vraiment-tres-long-sans-espace"');
    expect(compte).toContain("truncate");
  });
});

describe("page calendrier : pleine largeur par une option, pas pour les autres pages", () => {
  it("la page pose data-pleine-largeur et le gabarit la lit", () => {
    expect(readFileSync("src/app/(studio)/calendrier/page.tsx", "utf8").match(/<div data-pleine-largeur>/g)?.length).toBe(3);
    const coquille = readFileSync("src/components/coquille/Coquille.tsx", "utf8");
    expect(coquille).toContain("has-[[data-pleine-largeur]]:max-w-[2000px]");
    expect(coquille).toContain("max-w-[1200px]");
  });
});
