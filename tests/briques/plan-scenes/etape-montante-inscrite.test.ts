/**
 * C11-C2-b — l'effet « Étape N qui monte » (chantier 11) est inscrit au catalogue du plan de scènes, PORTE FERMÉE.
 * a) catalogue, rendu, toile et garde ; b) registre des objets ; c) porte fermée : consigne, repli, validateur ;
 * d) aucun profil ne le permet (et la liaison capacité → objet existe) ; e) rendu statique de l'effet ; f) gardes statiques.
 * Aucun appel réel, aucun euro.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ID } from "@/briques/bibliotheque-video/noms";
import { PROFILS_DU_CODE, profilNeutre } from "@/briques/bibliotheque-video/profils";
import type { EntreeBibliotheque, ProfilVideo } from "@/briques/bibliotheque-video/types";
import { VERSION_BIBLIOTHEQUE } from "@/briques/bibliotheque-video/version";
import { verifierDefinition } from "@/briques/motion/petits-objets/contrat";
import { OBJET_ETAPE_QUI_MONTE, TOILE_ETAPE_QUI_MONTE } from "@/briques/motion/titres-couverture/etape-qui-monte";
import { CATALOGUE_BRIQUES, pieceLaPlusProche } from "@/briques/plan-scenes/catalogue";
import { RENDUS_BRIQUES } from "@/briques/plan-scenes/briques";
import { BRIQUES_ETAPE_MONTANTE, RENDUS_ETAPE_MONTANTE } from "@/briques/plan-scenes/briques/etape-montante-inscrite";
import { PLAN_DEMO } from "@/briques/plan-scenes/demo";
import { consignePlan } from "@/briques/plan-scenes/generateur";
import { estGardee, PIECES_GARDEES } from "@/briques/plan-scenes/pieces-gardees";
import { TOILES } from "@/briques/plan-scenes/toiles";
import { validerPlan } from "@/briques/plan-scenes/validateur";
import { definitionObjet, REGISTRE_OBJETS } from "@/briques/plan-scenes-objets/registre";
import { piecesPermisesDesEntrees } from "@/briques/plan-scenes-objets/pieces-permises";

const PIECE = "objet-etape-qui-monte";
const FPS = 25;
const EXEMPLE = BRIQUES_ETAPE_MONTANTE[PIECE].exemple;
const MOTS = "J'ai gagné 42 heures cette semaine".split(" ").map((texte, i) => ({ texte, debutMs: i * 400, finMs: i * 400 + 350 }));
const FORMAT = { largeur: 1080, hauteur: 1920, fps: FPS as 25 };
const contexte = { mots: MOTS, format: FORMAT, facecam: false };
const planAvec = (piece: string, parametres: unknown) => {
  const p = structuredClone(PLAN_DEMO) as unknown as { scenes: Record<string, unknown>[] };
  p.scenes = [{ id: "o", version: 1, mots: { premier: 0, dernier: MOTS.length - 1 }, debutMs: 0, finMs: 4000, niveau: 1, position: "centre", transition: { entree: "fondu", sortie: "fondu", dureeMs: 400 }, piece, parametres }];
  return p;
};
const entree = (profil: ProfilVideo): EntreeBibliotheque => ({ version: VERSION_BIBLIOTHEQUE, profil, recents: [], graine: "G", figeeLe: "2026-11-20" });
const rendre = (image: number, dureeImages = 75, parametres: unknown = EXEMPLE) =>
  renderToStaticMarkup(createElement(RENDUS_BRIQUES[PIECE] as never, { image, fps: FPS, dureeImages, fond: "ivoire", parametres }));
const nombre = (html: string, prop: string): number => {
  const m = html.match(new RegExp(`${prop}:(-?[\\d.]+)`));
  if (!m) throw new Error(`${prop} absent`);
  return Number(m[1]);
};

describe("a) catalogue, rendu, toile et garde", () => {
  it("la pièce est au catalogue, de famille objet, avec un rendu et la toile de sa définition", () => {
    const d = CATALOGUE_BRIQUES[PIECE];
    expect(d.id).toBe(PIECE);
    expect(d.famille).toBe("objet");
    expect(d.nom.length).toBeGreaterThan(2);
    expect(d.alias.length).toBeGreaterThan(0);
    expect(RENDUS_BRIQUES[PIECE]).toBeTypeOf("function");
    expect(RENDUS_ETAPE_MONTANTE[PIECE]).toBe(RENDUS_BRIQUES[PIECE]);
    expect(TOILES[PIECE]).toEqual(TOILE_ETAPE_QUI_MONTE);
    expect(d.toile).toEqual(TOILE_ETAPE_QUI_MONTE);
    expect(d.schema.safeParse(EXEMPLE).success).toBe(true);
    expect(d.schema.safeParse({ numero: 10, libelle: "trop" }).success).toBe(false);
  });
  it("gardée par la porte C9-33 (famille objet), sans être dans la liste des pièces gardées", () => {
    expect(estGardee(CATALOGUE_BRIQUES[PIECE])).toBe(true);
    expect(PIECES_GARDEES).not.toContain(PIECE);
  });
});

describe("b) registre des objets", () => {
  it("la définition est inscrite, identique, et passe verifierDefinition", () => {
    expect(REGISTRE_OBJETS[PIECE]).toBe(OBJET_ETAPE_QUI_MONTE);
    expect(definitionObjet(PIECE)?.id).toBe(PIECE);
    expect(definitionObjet(PIECE)?.capacite).toBe("objet.etiquette");
    expect(verifierDefinition(OBJET_ETAPE_QUI_MONTE)).toBe("ok");
  });
  it("valider ne lève jamais et refuse ce que l'effet refuse", () => {
    for (const mauvais of [undefined, null, 42, "texte", {}, { numero: 0, libelle: "ok" }, { numero: 3, libelle: "un deux trois quatre cinq six" }, { numero: 2.5, libelle: "ok" }]) {
      expect(() => OBJET_ETAPE_QUI_MONTE.valider(mauvais)).not.toThrow();
      expect(OBJET_ETAPE_QUI_MONTE.valider(mauvais)).toBeNull();
    }
    expect(OBJET_ETAPE_QUI_MONTE.valider({ numero: 3, libelle: "  Le bon   réflexe " })).toEqual({ numero: 3, libelle: "Le bon réflexe" });
  });
});

describe("c) porte fermée : rien ne change sans permission", () => {
  it("la consigne ne cite jamais la pièce sans permission, la cite avec", () => {
    expect(consignePlan()).not.toContain(PIECE);
    expect(consignePlan([])).not.toContain(PIECE);
    expect(consignePlan([PIECE])).toContain(`- ${PIECE} (`);
  });
  it("sans permission : repli sur une autre pièce, remarque OBJET_NON_PERMIS, aucun objet- dans le plan", () => {
    const r = validerPlan(planAvec(PIECE, EXEMPLE), contexte);
    expect(r.plan.scenes.some((s) => s.piece === PIECE)).toBe(false);
    expect(r.remarques.some((x) => x.code === "OBJET_NON_PERMIS")).toBe(true);
    expect(JSON.stringify(r.plan)).not.toContain(PIECE);
  });
  it("permise : la scène est gardée telle quelle, et le même plan se revalide à l'identique", () => {
    const r1 = validerPlan(planAvec(PIECE, EXEMPLE), { ...contexte, objetsPermis: [PIECE] });
    expect(r1.plan.scenes.some((s) => s.piece === PIECE)).toBe(true);
    expect(validerPlan(r1.plan, { ...contexte, objetsPermis: [PIECE] }).plan).toEqual(r1.plan);
  });
  it("le repli d'un nom approché ne rend jamais la pièce", () => {
    for (const nom of [PIECE, "Étape qui monte", "étape qui monte"]) expect(pieceLaPlusProche(nom)).not.toBe(PIECE);
  });
});

describe("d) aucun profil du code ne la permet", () => {
  const FORMATS = [...Object.keys(PROFILS_DU_CODE), "podcast", "inconnu"];
  it("chaque format du code : la porte ne rend pas la pièce", () => {
    for (const f of FORMATS) {
      const profil = PROFILS_DU_CODE[f] ?? profilNeutre(f);
      expect(profil.capacites[ID.objetEtiquette]?.permis ?? false, f).toBe(false);
      expect(piecesPermisesDesEntrees({ bibliothequeVideo: entree(profil) }), f).not.toContain(PIECE);
    }
  });
  it("la liaison capacité → objet existe : `objet.etiquette` permis rend la pièce", () => {
    const base = profilNeutre("format-essai");
    const profil: ProfilVideo = { ...base, capacites: { ...base.capacites, [ID.objetEtiquette]: { permis: true } } };
    expect(piecesPermisesDesEntrees({ bibliothequeVideo: entree(profil) })).toContain(PIECE);
  });
});

describe("e) rendu statique de l'effet", () => {
  it("l'étape monte : le haut décroît, l'opacité croît pendant l'entrée", () => {
    const hauts = [2, 4, 6, 8].map((i) => nombre(rendre(i), "top"));
    for (let i = 1; i < hauts.length; i++) expect(hauts[i]).toBeLessThan(hauts[i - 1]);
    const opacites = [2, 4, 6, 8].map((i) => nombre(rendre(i), "opacity"));
    for (let i = 1; i < opacites.length; i++) expect(opacites[i]).toBeGreaterThan(opacites[i - 1]);
    expect(nombre(rendre(0), "opacity")).toBe(0);
  });
  it("le bandeau porte « Étape 1 » et le libellé, une seule fois, même image = même balisage", () => {
    const html = rendre(30);
    expect(html).toContain("Étape 1");
    expect(html).toContain("Le bon réflexe");
    expect(html.match(/Étape 1/g)).toHaveLength(1);
    expect(html).toBe(rendre(30));
  });
  it("scène trop courte pour l'effet, ou paramètres invalides : rien n'est dessiné", () => {
    expect(rendre(2, 6)).toBe("");
    expect(rendre(2, 75, { numero: 10, libelle: "trop" })).toBe("");
    expect(rendre(2, 75, null)).toBe("");
  });
});

describe("f) gardes statiques", () => {
  const lire = (chemin: string) => readFileSync(new URL(`../../../${chemin}`, import.meta.url), "utf8");
  it("l'inscription n'importe pas plan-scenes-objets (AM-18)", () => {
    expect(lire("src/briques/plan-scenes/briques/etape-montante-inscrite.ts")).not.toMatch(/from\s+["'][^"']*plan-scenes-objets/);
  });
  it("la définition est éteinte et pure : aucun service, aucun Remotion, aucun fond flouté", () => {
    const src = lire("src/briques/motion/titres-couverture/etape-qui-monte.tsx");
    expect(src).not.toMatch(/@\/services|@\/fournisseurs|remotion|from\s+["'][^"']*fond-etape/);
    expect(src).toMatch(/objet\.etiquette/);
  });
  it("aucune règle fixe ne propose la pièce, et la densité ne la juge pas", () => {
    expect(lire("src/briques/plan-scenes-objets/regles.ts")).not.toContain(PIECE);
    expect(lire("src/briques/plan-scenes/controles.ts")).not.toContain(PIECE);
  });
});
