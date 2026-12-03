/**
 * Y10 · états d'un créneau (brouillon, à valider, programmé, envoyé = publié, échec = à corriger) :
 * le bon libellé, la bonne phrase et les bons boutons, sur la fiche réelle. Rendu serveur, aucune donnée réelle.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FicheEntree, phraseEtat, type EntreeFiche } from "@/components/calendrier/FicheEntree";
import { PastilleStatutPlan } from "@/components/calendrier/PastilleStatutPlan";
import { boutonsTiroir, etatDepuisStatut, libelleStatut } from "@/domaine/plan-editorial/statuts";

const AUJ = "2026-12-03";
const DEMAIN = "2026-12-04";
const HIER = "2026-12-02";
const sansApostrophe = (h: string) => h.replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

const entree = (etat: string, p: Partial<EntreeFiche> = {}): EntreeFiche => ({
  cle: "creneau:c1|linkedin", jour: DEMAIN, reseau: "linkedin", type: "carrousel", etat, heure: "12:30", texte: "Un texte d'exemple", ...p,
}) as EntreeFiche;

const rendre = (e: EntreeFiche, extra: Record<string, unknown> = {}) =>
  sansApostrophe(renderToStaticMarkup(createElement(FicheEntree, { entree: e, aujourdhui: AUJ, selonStatut: true, action: () => undefined, surPrincipal: () => undefined, envoiAllume: true, ...extra })));

/** [état affiché, statut interne, libellé de pastille, bouton principal attendu (null : aucun), phrase d'état] */
const ETATS: [string, string, string, string | null, RegExp][] = [
  ["brouillon", "valide", "Brouillon", "Compléter le texte", /Ne partira pas tant que vous n'avez pas validé/],
  ["a_valider", "a_valider", "À valider", "Valider et programmer", /Ne partira pas tant que vous n'avez pas validé/],
  ["programme", "programme", "Programmé", "Modifier le texte", /Partira seule/],
  ["publie", "publie", "Publié", null, /Déjà publiée/],
  ["a_corriger", "echec", "À corriger", "Corriger et renvoyer", /refusée|pas arrivé/],
];

describe("Y10 · libellé de chaque état", () => {
  it.each(ETATS)("%s : pastille « %s » dite en français", (etat, interne, libelle) => {
    expect(libelleStatut(interne).libelle).toBe(libelle);
    expect(etatDepuisStatut(interne)).toBe(etat);
    expect(renderToStaticMarkup(createElement(PastilleStatutPlan, { etat }))).toContain(libelle);
  });
  it("un état inconnu se dit « État à vérifier », jamais Brouillon", () => {
    const h = renderToStaticMarkup(createElement(PastilleStatutPlan, { etat: "zorglub" }));
    expect(h).toContain("État à vérifier");
    expect(h).not.toContain("Brouillon");
  });
});

describe("Y10 · boutons du tiroir selon l'état (jour à venir)", () => {
  it.each(ETATS)("%s", (etat, _interne, _lib, principal) => {
    const b = boutonsTiroir(etat, DEMAIN, AUJ);
    expect(b.principal).toBe(principal);
    expect(b.verrouille).toBe(principal === null);
    if (principal !== null) expect(b.secondaires).toContain("Retirer du calendrier");
  });
  it("un jour passé verrouille chaque état : aucun bouton principal", () => {
    for (const [etat] of ETATS) expect(boutonsTiroir(etat, HIER, AUJ).principal).toBeNull();
  });
});

describe("Y10 · fiche rendue : libellé, phrase et boutons", () => {
  it.each(ETATS)("%s", (etat, _interne, libelle, principal, phrase) => {
    const h = rendre(entree(etat));
    expect(h).toContain(libelle);
    expect(h).toMatch(phrase);
    expect(h).toContain(`data-etat="${etat}"`);
    if (principal === null) {
      expect(h).not.toContain('data-geste="principal"');
      expect(h).not.toContain('type="submit"');
    } else if (etat === "brouillon") {
      expect(h).toContain("Compléter le texte");
      expect(h).toContain('type="submit"');
    } else {
      expect(h).toContain('data-geste="principal"');
      expect(h).toContain(principal);
      // Programmé : texte verrouillé, donc seul le geste de l'hôte ; à valider / à corriger : texte modifiable, donc aussi « Enregistrer ».
      if (etat === "programme") expect(h).not.toContain("Enregistrer le texte");
      else expect(h).toContain("Enregistrer le texte");
    }
  });

  it("à valider : le bouton principal est un geste de l'hôte (type=button), il n'enregistre rien", () => {
    const h = rendre(entree("a_valider"));
    expect(h).toMatch(/<button[^>]*type="button"[^>]*data-geste="principal"[^>]*>Valider et programmer/);
  });
  it("sans geste fourni par l'hôte, pas de bouton mort « Valider et programmer »", () => {
    expect(rendre(entree("a_valider"), { surPrincipal: undefined })).not.toContain("Valider et programmer");
  });
  it("programmé : envoi éteint, la fiche le dit au lieu de « Partira seule »", () => {
    const h = rendre(entree("programme"), { envoiAllume: false });
    expect(h).toContain("envoi éteint");
    expect(h).not.toContain("Partira seule");
  });
  it("programmé dont l'heure est passée depuis plus de 5 min : jamais « Partira seule »", () => {
    const maintenant = Date.parse("2026-12-03T15:00:00Z");
    const e = entree("programme", { jour: AUJ, heure: "12:30" });
    expect(phraseEtat(e, { envoiAllume: true, maintenant })).toMatch(/Heure passée/);
  });
  it("programmé : texte verrouillé tant que l'hôte ne sait pas le retirer puis le faire revalider", () => {
    const h = rendre(entree("programme"));
    expect(h).toContain("déjà programmée");
    expect(h).toContain('readOnly=""');
    expect(rendre(entree("programme"), { texteProgrammeModifiable: true })).toContain("rien ne part avant votre clic sur Valider");
  });
  it("publié : texte en lecture seule, aucun bouton d'enregistrement", () => {
    const h = rendre(entree("publie"));
    expect(h).toContain('readOnly=""');
    expect(h).toContain("Déjà publiée");
  });
  it("à corriger : dit si l'envoi n'est jamais arrivé ou si le réseau a refusé, et que rien n'est parti", () => {
    expect(rendre(entree("a_corriger", { envoiAbsent: true }))).toContain("L'envoi n'est pas arrivé jusqu'au diffuseur. Rien n'est parti.");
    expect(rendre(entree("a_corriger"))).toContain("Le réseau l'a refusée. Rien n'est parti.");
    expect(rendre(entree("a_corriger", { message: "Légende trop longue" }))).toContain("Légende trop longue");
  });
  it("brouillon et à valider sans texte : « Il manque le texte. »", () => {
    for (const etat of ["brouillon", "a_valider"]) expect(rendre(entree(etat, { texte: "" }))).toContain("Il manque le texte.");
  });
  it("chaque état se rend sans « undefined » ni « [object Object] »", () => {
    for (const [etat] of ETATS) expect(rendre(entree(etat))).not.toMatch(/undefined|\[object Object\]/);
  });
});
