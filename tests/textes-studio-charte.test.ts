/**
 * X-45 : les textes que le studio produit ou donne au rédacteur. Public (TPE, PME, associations, fédérations), aucun
 * délai promis, cas inventé annoncé comme tel, marque écrite « Axion-IA.com ».
 */
import { describe, expect, it } from "vitest";
import { TEXTES_FIXES, TEXTES_FIXES_L9 } from "@/briques/visuels/textes-fixes";
import { noterCarrousel } from "@/domaine/controles-visuel/note";
import { controlerCarrousel } from "@/domaine/controles-visuel/porte";
import { TAILLES_USINE } from "@/domaine/usine";
import { CADRE_AXION } from "@/donnees/generateur/domaine-axion";
import { REGLES_WILL } from "@/donnees/generateur/regles-will";
import { SIGNATURE_DOCUMENT } from "@/formats/cas-concret/document";
import { REGLES_COMMUNES } from "@/formats/communs";
import { EVALUATIONS_PUBLICATION } from "@/generateur/roles/publication";
import { cibleEquipe } from "@/generateur/roles/equipe-commun";

const PUBLIC_ECARTE = /\bETI\b|grands? groupes?|grandes? entreprises?/i;
const MARQUE_SANS_COM = /Axion-IA(?!\.com)/;

describe("X-45 : public visé", () => {
  it("l'écran des idées n'offre que TPE et PME", () => {
    expect(TAILLES_USINE.map((t) => t.id)).toEqual(["TPE", "PME"]);
  });

  it("la règle de cible donnée au rédacteur ne nomme ni ETI ni grand groupe, et nomme associations et fédérations", () => {
    expect(REGLES_WILL).not.toMatch(PUBLIC_ECARTE);
    expect(REGLES_WILL).toMatch(/TPE, PME, association, fédération/);
  });

  it("un ancien sujet ETI ou grand groupe reste reconnu, mais le rédacteur écrit pour une PME", () => {
    for (const [brief, taille] of [["DRH d'ETI", "ETI"], ["DRH de GE", "GE"]] as const) {
      const c = cibleEquipe(brief);
      expect(c.taille).toBe(taille);
      expect(c.texte).not.toMatch(PUBLIC_ECARTE);
      expect(c.texte).toMatch(/^PME /);
    }
  });

  it("le cadre commun nomme TPE, PME, associations et fédérations", () => {
    expect(CADRE_AXION).toMatch(/TPE et les PME/);
    expect(CADRE_AXION).toMatch(/associations et les fédérations/);
    expect(CADRE_AXION).not.toMatch(PUBLIC_ECARTE);
  });
});

describe("X-45 : délais et exemples inventés", () => {
  it("aucun délai promis dans le cadre commun", () => {
    expect(CADRE_AXION).not.toMatch(/en (quelques )?(jours|semaines)/i);
    expect(CADRE_AXION).toMatch(/Aucun délai/);
  });

  it("un cas inventé est annoncé « exemple type, non tiré d'un client réel »", () => {
    expect(CADRE_AXION).toContain("« Exemple type, non tiré d'un client réel. »");
    expect(TEXTES_FIXES_L9.t26Etiquette).toBe("Exemple type, non tiré d’un client réel");
  });
});

describe("X-45 : la marque", () => {
  it("les signatures écrivent « Axion-IA.com »", () => {
    expect(TEXTES_FIXES.signature).toBe("Axion-IA.com");
    expect(SIGNATURE_DOCUMENT).toBe("Axion-IA.com · partout en France");
  });

  it("les consignes demandent « Axion-IA.com » à l'écrit, sans faire dire l'adresse à la voix", () => {
    const regle = REGLES_COMMUNES.find((r) => r.includes("avec le tiret")) ?? "";
    for (const texte of [regle, CADRE_AXION]) {
      expect(texte).toContain("« Axion-IA.com »");
      expect(texte).toMatch(/la voix ne dit pas l'adresse/);
    }
    expect(CADRE_AXION.split("\n")[0]).toMatch(/^Axion-IA\.com /);
    expect(CADRE_AXION).toMatch(/L'appel renvoie vers Axion-IA\.com\./);
    expect(CADRE_AXION.replaceAll("« Axion-IA »", "")).not.toMatch(MARQUE_SANS_COM);
  });

  it("la marque écrite dans une publication n'est pas prise pour un lien ajouté ; un autre domaine reste refusé", () => {
    const controle = EVALUATIONS_PUBLICATION.find((e) => e.id === "PUB-07")!;
    const donnees = { titre: "Les relances", texteValide: "Vos relances partent à l'heure." } as Parameters<typeof controle.verifier>[1];
    const sortie = (texte: string) => ({ premiereLigne: "", texte, motsDiese: [] }) as unknown as Parameters<typeof controle.verifier>[0];
    expect(controle.verifier(sortie("Axion-IA.com transforme les TPE et les PME."), donnees)).toEqual([]);
    expect(controle.verifier(sortie("Voir exemple.com"), donnees)).not.toEqual([]);
    expect(controle.verifier(sortie("Voir Axion-IA.com.exemple.fr"), donnees)).not.toEqual([]);
  });
});

describe("X-45 : la marque seule, jamais à l'intérieur d'une adresse", () => {
  const controle = EVALUATIONS_PUBLICATION.find((e) => e.id === "PUB-07")!;
  const verifier = (texte: string, texteValide = "Vos relances partent à l'heure.") =>
    controle.verifier({ premiereLigne: "", texte, motsDiese: [] } as unknown as Parameters<typeof controle.verifier>[0], { titre: "Les relances", texteValide } as Parameters<typeof controle.verifier>[1]);
  const PIEGES = ["evil.Axion-IA.com", "faux-Axion-IA.com", "éAxion-IA.com", "contact@Axion-IA.com", "Axion-IA.com?x=1", "Axion-IA.com:8080", "Axion-IA.com#a", "Axion-IA.com.evil.xyz", "Axion-IA.com-evil.xyz", "Axion-IA.com@evil.xyz", "Axion-IA.com..evil.xyz", "Axion-IA.com.-evil.xyz", "Axion-IA.com:@evil.xyz", "Axion-IA.com#@evil.xyz", "Axion-IA.com?.evil.xyz", "Axion-IA.com??x"];

  it.each(PIEGES)("refuse « %s » quand la vidéo ne le contient pas", (adresse) => {
    expect(verifier(`Voir ${adresse} ici.`)).not.toEqual([]);
  });

  it.each(PIEGES)("refuse « %s » même quand la vidéo dit la marque", (adresse) => {
    expect(verifier(`Voir ${adresse} ici.`, "Rendez-vous sur Axion-IA.com.")).not.toEqual([]);
  });

  it.each(["Axion-IA.com", "C'est Axion-IA.com.", "Notre équipe (Axion-IA.com) vous répond.", "Axion-IA.com : les relances à l'heure.", "Qui ? Axion-IA.com ?", "Axion-IA.com, à votre écoute.", "Écrivez « Axion-IA.com » et voyez."])("accepte la marque seule : « %s »", (texte) => {
    expect(verifier(texte)).toEqual([]);
  });

  it("reste rapide sur un très long texte sans espace", () => {
    const debut = performance.now();
    expect(verifier("a".repeat(60_000))).toEqual([]);
    expect(performance.now() - debut).toBeLessThan(1_500);
  });

  it("accepte une adresse que la vidéo donne vraiment", () => {
    expect(verifier("Écrire à contact@Axion-IA.com.", "Écrivez à contact@Axion-IA.com.")).toEqual([]);
  });
});

describe("X-45 : les contrôles du carrousel reprennent l'étiquette du cas inventé", () => {
  const couv = { type: "T01C", titre: "Les relances" };
  const fin = { type: "T21" };
  const page = (titre: string) => ({ type: "T06", titre, points: [{ texte: "Un point" }, { texte: "Un autre" }, { texte: "Le dernier" }] });
  const carrousel = (...pages: object[]) => ({ version: "carrousel/1", alt: "Un carrousel", pages: [couv, ...pages, fin] });

  it("la note nomme la nouvelle étiquette pour un cas concret qui ne la porte pas, et l'accepte quand elle est écrite", () => {
    const raison = (titre: string) => noterCarrousel(carrousel(page(titre))).criteres[0].raison;
    expect(raison("Un cas concret")).toContain(`sans l'étiquette « ${TEXTES_FIXES_L9.t26Etiquette} »`);
    expect(raison("Un cas concret : exemple type, non tiré d'un client réel")).not.toContain("sans l'étiquette");
  });

  it("la note accepte aussi l'ancienne étiquette « Scénario type » des carrousels déjà écrits", () => {
    expect(noterCarrousel(carrousel(page("Un cas concret : scénario type"))).criteres[0].raison).not.toContain("sans l'étiquette");
  });

  it("le contrôle de série compte les titres et nomme la nouvelle étiquette", () => {
    const serie = controlerCarrousel(carrousel(...["la relance", "le devis", "le stock", "la facture"].map((t) => page(`Exemple type : ${t}`))), { faitsDisponibles: false, interditsDans: () => [] }).rapport.controles.find((c) => c.code === "SERIE");
    expect(serie?.phrase).toContain(`4 pages « ${TEXTES_FIXES_L9.t26Etiquette} »`);
  });
});
