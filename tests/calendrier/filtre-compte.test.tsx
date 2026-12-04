/** D4 (= ST-2) : filtre « Compte » du calendrier. Lecture de l'adresse, puces, filtrage, liens qui gardent les autres paramètres. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => undefined }) }));

const { lireComptes, nomsDesComptes } = await import("@/components/calendrier/lire-comptes");
const { suiteFiltres } = await import("@/components/calendrier/filtres-suite");
const { adresseAvecFiltres, FiltresCalendrier } = await import("@/components/calendrier/FiltresCalendrier");
const { GroupeCompte } = await import("@/components/calendrier/BarreFiltres");
const { filtrerEntrees } = await import("@/domaine/calendrier/regroupement");

const CANAUX = [
  { id: "a:li:page", nom: "Axion IA", service: "linkedin", genre: "page" },
  { id: "p:li:profil", nom: "Prénom Test", service: "linkedin", genre: "profile" },
];

describe("lireComptes (?comptes=)", () => {
  it("lit marque et personne, ignore les valeurs inconnues, garde l'ordre marque puis personne", () => {
    expect(lireComptes("personne,marque")).toEqual(["marque", "personne"]);
    expect(lireComptes("marque,bidon,a-choisir")).toEqual(["marque"]);
    expect(lireComptes(["personne", "marque"])).toEqual(["marque", "personne"]);
    expect(lireComptes(undefined)).toEqual([]);
    expect(lireComptes("")).toEqual([]);
  });
});

describe("nomsDesComptes", () => {
  it("tire les noms des canaux enregistrés (marque, personne) et rien d'autre", () => {
    expect(nomsDesComptes(CANAUX)).toEqual({ marque: "Axion IA", personne: "Prénom Test" });
    expect(nomsDesComptes([CANAUX[0]])).toEqual({ marque: "Axion IA" });
    expect(nomsDesComptes([])).toEqual({});
  });
});

describe("suiteFiltres et adresse", () => {
  it("ajoute &comptes= seulement s'il y en a, et garde vue, date et réseaux de la base", () => {
    expect(suiteFiltres({ types: [], etats: [] })).toBe("");
    expect(suiteFiltres({ types: [], etats: [], comptes: ["marque"] })).toBe("&comptes=marque");
    const base = "/calendrier?vue=semaine&date=2026-12-07&reseaux=linkedin,facebook";
    expect(adresseAvecFiltres(base, { types: [], etats: [], comptes: ["marque"] })).toBe(`${base}&comptes=marque`);
  });
});

describe("puces « Compte »", () => {
  const base = "/calendrier?vue=semaine&date=2026-12-07&reseaux=linkedin";
  const html = renderToStaticMarkup(<GroupeCompte noms={{ marque: "Axion IA", personne: "Prénom Test" }} actifs={["marque"]} lien={(f) => adresseAvecFiltres(base, { types: [], etats: [], comptes: f ? [f] : [] })} />);
  it("Tous · Axion IA · Prénom Test ; la puce active porte aria-pressed=true", () => {
    expect(html).toContain("Tous");
    expect(html).toContain("Axion IA");
    expect(html).toContain("Prénom Test");
    expect(html).toMatch(/data-compte-puce="marque"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-compte-puce="marque"/);
    expect(html).toMatch(/data-compte-puce="personne"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*data-compte-puce="personne"/);
  });
  it("le lien d'une puce garde vue, date et réseaux", () => {
    expect(html).toContain("vue=semaine");
    expect(html).toContain("date=2026-12-07");
    expect(html).toContain("reseaux=linkedin");
    expect(html).toContain("comptes=personne");
  });
  it("jamais de bleu dans les puces", () => {
    expect(html).not.toMatch(/blue|bleu|#00[0-9a-f]{2}ff/i);
  });
  it("le panneau « Filtrer » montre le groupe quand les noms sont connus, et pas sinon", () => {
    const avec = renderToStaticMarkup(<FiltresCalendrier criteres={{ types: [], etats: [], comptes: ["marque"] }} base={base} noms={{ marque: "Axion IA", personne: "Prénom Test" }} />);
    expect(avec).toContain("data-compte-puce");
    const sans = renderToStaticMarkup(<FiltresCalendrier criteres={{ types: [], etats: [] }} base={base} />);
    expect(sans).not.toContain("data-compte-puce");
  });
});

describe("filtrage par compte (via filtrerEntrees)", () => {
  const e = (reseau: string, compteFamille?: "marque" | "personne" | "a-choisir") => ({ reseau, type: "publication", etat: "programme", titre: "t", compteFamille }) as never;
  const lot = [e("linkedin", "marque"), e("linkedin", "personne"), e("facebook", "a-choisir"), e("instagram")];
  it("Axion IA ne laisse que les cartes marque de LinkedIn et Facebook ; Instagram et « à choisir » restent", () => {
    const r = filtrerEntrees(lot, { types: [], etats: [], comptes: ["marque"] });
    expect(r).toHaveLength(3);
    expect(r.some((x: { compteFamille?: string }) => x.compteFamille === "personne")).toBe(false);
  });
});
