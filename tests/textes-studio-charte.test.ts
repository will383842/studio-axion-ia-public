/**
 * X-45 : les textes que le studio produit ou donne au rédacteur. Public (TPE, PME, associations, fédérations), aucun
 * délai promis, cas inventé annoncé comme tel, marque écrite « Axion-IA.com ».
 */
import { describe, expect, it } from "vitest";
import { TEXTES_FIXES, TEXTES_FIXES_L9 } from "@/briques/visuels/textes-fixes";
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
