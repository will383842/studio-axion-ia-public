/** Lot M (08/11, Williams) : « Mes vidéos », classer par réseau et par étape, dans l'adresse. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compterParReseau, filtrerCartes, lienFiltres, lireFiltres } from "@/domaine/filtres-mes-videos";
import { FiltresMesVideos } from "@/components/videos/FiltresMesVideos";
import type { IdReseau } from "@/domaine/types";
import type { FamilleCompte } from "@/domaine/plan-editorial/types";

const c = (id: string, reseaux: IdReseau[], etapeEditoriale?: "a_relire" | "validee" | "programmee" | "publiee", format = "facecam") => ({ id, reseaux, etapeEditoriale, format: { id: format } });
const CARTES = [
  c("a", ["linkedin"], "validee"),
  c("b", ["linkedin", "instagram"], "a_relire"),
  c("c", ["instagram"], "validee", "avocat"),
  c("d", ["tiktok"], undefined),
];

describe("lireFiltres", () => {
  it("lit réseau, étape et format ; ignore les valeurs inconnues", () => {
    expect(lireFiltres({ reseau: "linkedin", etape: "validee", format: "avocat" })).toEqual({ reseau: "linkedin", etape: "validee", format: "avocat" });
    expect(lireFiltres({ reseau: "myspace", etape: "nimporte" })).toEqual({});
    expect(lireFiltres({ reseau: ["linkedin", "tiktok"] })).toEqual({ reseau: "linkedin" });
    expect(lireFiltres({})).toEqual({});
  });
});

describe("filtrerCartes", () => {
  it("réseau et étape se cumulent", () => {
    expect(filtrerCartes(CARTES, { reseau: "linkedin", etape: "validee" }).map((x) => x.id)).toEqual(["a"]);
    expect(filtrerCartes(CARTES, { reseau: "instagram" }).map((x) => x.id)).toEqual(["b", "c"]);
    expect(filtrerCartes(CARTES, { etape: "a_relire" }).map((x) => x.id)).toEqual(["b"]);
    expect(filtrerCartes(CARTES, { format: "avocat" }).map((x) => x.id)).toEqual(["c"]);
  });
  it("sans filtre tout passe ; une carte sans réseau ne passe pas un filtre réseau", () => {
    expect(filtrerCartes(CARTES, {})).toHaveLength(4);
    expect(filtrerCartes([{ id: "x", format: { id: "f" } }], { reseau: "linkedin" })).toEqual([]);
  });
});

describe("compterParReseau", () => {
  it("seulement les réseaux présents, dans l'ordre du registre, avec leur nombre", () => {
    expect(compterParReseau(CARTES)).toEqual([
      { reseau: "linkedin", nombre: 2 },
      { reseau: "instagram", nombre: 2 },
      { reseau: "tiktok", nombre: 1 },
    ]);
    expect(compterParReseau([])).toEqual([]);
  });
});

describe("lienFiltres", () => {
  it("garde les autres paramètres ; « Tous » retire le paramètre", () => {
    expect(lienFiltres("/videos", { vue: "brouillons", etape: "validee" }, { reseau: "linkedin" })).toBe("/videos?vue=brouillons&etape=validee&reseau=linkedin");
    expect(lienFiltres("/videos", { reseau: "linkedin", etape: "validee" }, { reseau: undefined })).toBe("/videos?etape=validee");
    expect(lienFiltres("/videos", { reseau: "linkedin" }, { reseau: undefined })).toBe("/videos");
    expect(lienFiltres("/formats/avocat", { etape: "a_relire" }, { reseau: "tiktok" })).toBe("/formats/avocat?etape=a_relire&reseau=tiktok");
  });
});

describe("FiltresMesVideos", () => {
  const rendu = (filtres: Parameters<typeof FiltresMesVideos>[0]["filtres"], params = {}) =>
    renderToStaticMarkup(createElement(FiltresMesVideos, { base: "/videos", params, filtres, reseaux: compterParReseau(CARTES) }));

  it("deux rangées de liens, puce active marquée, réseaux présents seulement", () => {
    const h = rendu({ reseau: "linkedin", etape: "validee" }, { reseau: "linkedin", etape: "validee" });
    for (const t of ["Réseau", "Étape", "Toutes", "À relire", "Validées", "Programmées", "Publiées", "LinkedIn", "Instagram"]) expect(h).toContain(t);
    expect(h).not.toContain("Facebook");
    expect((h.match(/aria-current="true"/g) ?? []).length).toBe(2);
    expect(h).toContain('href="/videos?etape=validee"');
    expect(h).toContain('href="/videos?reseau=linkedin&amp;etape=a_relire"');
  });

  it("sans filtre, « Tous » et « Toutes » sont actives", () => {
    expect((rendu({}).match(/aria-current="true"/g) ?? []).length).toBe(2);
  });

  it("défilement horizontal sans barre sur mobile", () => {
    expect(rendu({})).toContain("overflow-x-auto");
    expect(rendu({})).toContain("sans-barre");
  });
});

/* D15 : filtre « Compte » (marque / personne), lu dans l'adresse. */
const cc = (id: string, comptes?: FamilleCompte[]) => ({ id, reseaux: ["linkedin"] as IdReseau[], format: { id: "facecam" }, ...(comptes ? { comptes } : {}) });
const CARTES_COMPTE = [cc("m", ["marque"]), cc("p", ["personne"]), cc("mp", ["marque", "personne"]), cc("x", ["a-choisir"]), cc("n")];

describe("D15 · lireFiltres : compte", () => {
  it("lit marque et personne ; ignore toute autre valeur (dont « a-choisir »)", () => {
    expect(lireFiltres({ compte: "marque" })).toEqual({ compte: "marque" });
    expect(lireFiltres({ compte: "personne", reseau: "linkedin" })).toEqual({ compte: "personne", reseau: "linkedin" });
    expect(lireFiltres({ compte: "a-choisir" })).toEqual({});
    expect(lireFiltres({ compte: "nimporte" })).toEqual({});
    expect(lireFiltres({ compte: ["marque", "personne"] })).toEqual({ compte: "marque" });
  });
});

describe("D15 · filtrerCartes : compte", () => {
  it("garde une vidéo qui a au moins une publication sur ce compte", () => {
    expect(filtrerCartes(CARTES_COMPTE, { compte: "marque" }).map((x) => x.id)).toEqual(["m", "mp"]);
    expect(filtrerCartes(CARTES_COMPTE, { compte: "personne" }).map((x) => x.id)).toEqual(["p", "mp"]);
  });
  it("une vidéo sans publication connue ne passe pas le filtre ; sans filtre, tout passe", () => {
    expect(filtrerCartes(CARTES_COMPTE, { compte: "marque" }).map((x) => x.id)).not.toContain("n");
    expect(filtrerCartes(CARTES_COMPTE, {})).toHaveLength(5);
  });
  it("se cumule avec réseau et étape", () => {
    const l = [{ ...cc("a", ["marque"]), etapeEditoriale: "validee" as const }, { ...cc("b", ["marque"]), etapeEditoriale: "publiee" as const }];
    expect(filtrerCartes(l, { compte: "marque", etape: "validee" }).map((x) => x.id)).toEqual(["a"]);
    expect(filtrerCartes(l, { compte: "marque", reseau: "instagram" })).toEqual([]);
  });
});

describe("D15 · lienFiltres : compte", () => {
  it("garde reseau et etape ; « Tous » retire compte", () => {
    expect(lienFiltres("/videos", { reseau: "linkedin", etape: "validee" }, { compte: "marque" })).toBe("/videos?reseau=linkedin&etape=validee&compte=marque");
    expect(lienFiltres("/videos", { compte: "marque", reseau: "linkedin", etape: "validee" }, { compte: undefined })).toBe("/videos?reseau=linkedin&etape=validee");
    expect(lienFiltres("/videos", { compte: "marque" }, { reseau: "tiktok" })).toBe("/videos?compte=marque&reseau=tiktok");
  });
});

describe("D15 · FiltresMesVideos : rangée Compte", () => {
  const noms = { marque: "Axion IA", personne: "Prénom Test" };
  const rendu = (filtres: Parameters<typeof FiltresMesVideos>[0]["filtres"], disposition?: "panneau") =>
    renderToStaticMarkup(createElement(FiltresMesVideos, { base: "/videos", params: {}, filtres, reseaux: [], comptes: noms, ...(disposition ? { disposition } : {}) }));

  it.each([undefined, "panneau" as const])("puces Tous · Axion IA · Prénom Test (disposition %s)", (d) => {
    const h = rendu({}, d);
    for (const t of ["Compte", "Tous", "Axion IA", "Prénom Test"]) expect(h).toContain(t);
    expect(h).toContain('href="/videos?compte=marque"');
    expect(h).toContain('href="/videos?compte=personne"');
  });
  it("la puce du compte choisi est marquée ; « Tous » la retire", () => {
    const h = rendu({ compte: "marque" });
    expect(h).toMatch(/aria-current="true"[^>]*>[^<]*(<[^>]+>)*[^<]*Axion IA/);
  });
  it("sans noms connus : pas de rangée Compte", () => {
    const h = renderToStaticMarkup(createElement(FiltresMesVideos, { base: "/videos", params: {}, filtres: {}, reseaux: [] }));
    expect(h).not.toContain("Compte");
  });
  it("teinte : terracotta pour la marque, moka pour la personne, jamais de bleu", () => {
    const h = rendu({});
    expect(h).toContain("var(--orange)");
    expect(h).toContain("#2a2520");
    expect(h).not.toMatch(/blue|bleu|#0[0-9a-f]{2}[0-9a-f]{3}[f]/i);
  });
});
