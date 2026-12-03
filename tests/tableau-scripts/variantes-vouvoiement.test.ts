/**
 * Variantes par réseau et vouvoiement : le texte principal est au « vous », une variante pose problème.
 * Le détecteur ne confond plus « ton » (le NOM : « un ton posé ») avec le tutoiement ; une vraie variante au « tu »
 * reste refusée, avec la phrase fautive citée ; elle ne fait pas perdre le script principal ; l'écran la montre.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VariantesACorriger } from "@/components/formats/tableau-anime/VariantesACorriger";
import { controlerEcriture, controlerMotsInterdits, controlerVariante, ecarterVariantesFautives } from "@/domaine/scripts-tableau-controles";
import type { EcritureScript } from "@/domaine/scripts-tableau";
import { DEMANDE_MODELE, ecritureModele } from "./modele-valide";

const messagesElim = (e: EcritureScript) => controlerEcriture(e, DEMANDE_MODELE).filter((d) => d.eliminatoire).map((d) => d.message);

function avecVariante(texteDit: string, reseau: "linkedin" | "youtube" | "courts" = "linkedin"): EcritureScript {
  const e = ecritureModele();
  e.variantes = [{ reseau, changements: "Accroche posée", texteDit }];
  return e;
}

describe("détecteur du tutoiement", () => {
  it("« ton » nom (« un ton posé », « votre ton ») n'est pas du tutoiement", () => {
    for (const t of ["Gardez un ton posé.", "Le ton de votre accroche change.", "Votre ton reste simple.", "Sur un ton calme, dites-le."]) {
      expect(controlerMotsInterdits(t)).toEqual([]);
    }
  });

  it("« de ton », « sans ton », « aucun ton », « chaque ton », « tout ton », « le même ton » sont des noms", () => {
    for (const t of ["Changez de ton.", "Parlez sans ton agressif.", "Aucun ton ne convient.", "Chaque ton compte.", "Tout ton change ici.", "Gardez le même ton.", "Gardez un bon ton.", "On parle d’un ton calme."]) {
      expect(controlerMotsInterdits(t), t).toEqual([]);
    }
    expect(controlerMotsInterdits("Votre ton direct rassure.")).toEqual([]);
  });

  it("« Même ton site » et « Bon ton fichier » (possessif) sont refusés", () => {
    for (const t of ["Même ton site change.", "Bon ton fichier est prêt.", "Haut ton écran ici."]) {
      expect(controlerMotsInterdits(t).map((d) => d.message).join(" "), t).toMatch(/le tutoiement/);
    }
  });

  it("« ta » dans « table » est accepté, « t’ » typographique est refusé", () => {
    expect(controlerMotsInterdits("La table est prête, la tablette aussi.")).toEqual([]);
    expect(controlerMotsInterdits("Je t’envoie le guide.").map((d) => d.message).join(" ")).toMatch(/le tutoiement/);
  });

  it("l'impératif de 2e personne en début de phrase est refusé ; « Ouvre-boîte » et le vouvoiement non", () => {
    for (const t of ["Ouvre le fichier.", "Vous gagnez du temps. Vérifie vos chiffres.", "Regarde le résultat."]) {
      expect(controlerMotsInterdits(t).map((d) => d.message).join(" "), t).toMatch(/le tutoiement/);
    }
    for (const t of ["Ouvre-boîte : un outil simple.", "Vous ouvrez le fichier.", "Ouvrez le fichier.", "La liste des clients change."]) {
      expect(controlerMotsInterdits(t), t).toEqual([]);
    }
  });

  it("« ton » possessif et les autres formes du tu restent refusés", () => {
    for (const t of ["Ouvre ton site.", "Tu peux le faire.", "Je t'envoie le guide.", "Ça te coûte du temps.", "Fais-le toi-même, toi aussi.", "Tes clients attendent."]) {
      expect(controlerMotsInterdits(t).map((d) => d.message).join(" ")).toMatch(/le tutoiement/);
    }
  });
});

describe("variante qui déclenche le refus alors que le texte principal est au vous", () => {
  it("une variante qui parle d'un ton posé ne fait plus refuser le script", () => {
    const e = avecVariante("Vous perdez du temps chaque semaine. Gardez un ton posé et écrivez ROUGE en commentaire.");
    expect(messagesElim(e).filter((m) => /tutoiement/.test(m))).toEqual([]);
  });

  it("une vraie variante au tu reste refusée, avec la variante et la phrase fautive citées", () => {
    const e = avecVariante("Vous perdez du temps chaque semaine. Ouvre ton fichier et vérifie tes chiffres. Écrivez ROUGE en commentaire.", "youtube");
    const m = messagesElim(e).find((x) => /tutoiement/.test(x));
    expect(m).toBeDefined();
    expect(m).toContain("La variante YouTube classique");
    expect(m).toContain("« Ouvre ton fichier et vérifie tes chiffres. »");
    expect(m).not.toContain("Vous perdez du temps");
  });

  it("le texte principal au tu cite aussi sa phrase", () => {
    const [d] = controlerMotsInterdits("Vous gagnez du temps. Tu peux commencer.");
    expect(d.message).toContain("« Tu peux commencer. »");
  });

  it("une variante au tu est écartée seule : le script principal et les variantes saines restent, et le tu n'est jamais livré", () => {
    const e = ecritureModele();
    e.variantes = [
      { reseau: "linkedin", changements: "", texteDit: "Ouvre ton fichier. Écrivez ROUGE en commentaire." },
      { reseau: "youtube", changements: "", texteDit: "Vous gardez un ton posé. Écrivez ROUGE en commentaire." },
    ];
    expect(messagesElim(e).some((m) => /tutoiement/.test(m))).toBe(true);
    const r = ecarterVariantesFautives(e);
    expect(r.ecriture.variantes.map((v) => v.reseau)).toEqual(["youtube"]);
    expect(r.variantesEcartees).toHaveLength(1);
    expect(r.variantesEcartees[0]).toMatchObject({ reseau: "linkedin", texteDit: "Ouvre ton fichier. Écrivez ROUGE en commentaire.", phrase: "Ouvre ton fichier." });
    expect(r.variantesEcartees[0].defauts[0]).toContain("tutoiement");
    expect(r.ecartees[0]).toMatch(/La variante LinkedIn contient le tutoiement : « Ouvre ton fichier\. »/);
    expect(messagesElim(r.ecriture).filter((m) => /tutoiement/.test(m))).toEqual([]);
  });

  it("les mêmes contrôles servent à l'enregistrement d'une variante corrigée", () => {
    expect(controlerVariante("Tu peux écrire ROUGE.", "linkedin", [], []).some((d) => d.eliminatoire && /tutoiement/.test(d.message))).toBe(true);
    expect(controlerVariante("Vous pouvez écrire ROUGE.", "linkedin", [], []).some((d) => /tutoiement/.test(d.message))).toBe(false);
  });
});

describe("l'écran « Corriger à la main » montre les variantes", () => {
  it("affiche chaque variante, modifiable, avec la phrase qui pose problème", () => {
    const e = avecVariante("Ouvre ton fichier. Écrivez ROUGE en commentaire.", "youtube");
    const html = renderToStaticMarkup(createElement(VariantesACorriger, { variantes: e.variantes, sources: e.sources, affirmations: e.affirmations, onEnregistrer: () => {} }));
    expect(html).toContain("Les variantes par réseau");
    expect(html).toContain("YouTube classique");
    expect(html).toContain("<textarea");
    expect(html).toContain("Ouvre ton fichier. Écrivez ROUGE en commentaire.");
    expect(html).toContain("Enregistrer les variantes");
    expect(html).toContain("contient le tutoiement");
    expect(html).toContain("« Ouvre ton fichier. »");
  });

  it("sans variante, rien n'est affiché", () => {
    expect(renderToStaticMarkup(createElement(VariantesACorriger, { variantes: [], onEnregistrer: () => {} }))).toBe("");
  });
});
