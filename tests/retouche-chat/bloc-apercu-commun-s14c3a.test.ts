// S-14-c3 pièce A : bloc d'affichage de l'aperçu commun du chat. Rendu statique, aucun navigateur, aucun appel.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BlocApercuCommun, prefixeInstant, type ApercuCommunRecu } from "@/components/retouche-chat/BlocApercuCommun";

const commun: ApercuCommunRecu = {
  ceQuiChange: "Scène 2 : le mouvement change.",
  cout: { famille: "gratuite", phrases: ["Gratuit : rien n'est payé."] },
  resume: ["Voici ce que je vais faire :", "Scène 2 : le mouvement change.", "Rien ne sera fait tant que vous n'avez pas cliqué « Appliquer »."],
  instant: null,
  appliquable: true,
};

const rendre = (valeur: ApercuCommunRecu) => renderToStaticMarkup(createElement(BlocApercuCommun, { commun: valeur }));
/** renderToStaticMarkup échappe l'apostrophe en &#x27; : on la remet pour comparer les phrases au texte source. */
const lisible = (html: string) => html.replaceAll("&#x27;", "'");

const LABEL_CE_QUI_CHANGE = 'aria-label="Ce qui change"';
const LABEL_CE_QUE_CA_COUTE = 'aria-label="Ce que ça coûte"';
const LABEL_RESUME = 'aria-label="Voici ce que je vais faire"';

/** Vérifie que `texte` est présent strictement entre les positions `debut` et `fin`. */
const entre = (html: string, texte: string, debut: number, fin: number) => {
  const position = html.indexOf(texte);
  expect(position).toBeGreaterThan(debut);
  expect(position).toBeLessThan(fin);
};

describe("S-14-c3a bloc d'aperçu commun", () => {
  it("(a) trois blocs dans l'ordre", () => {
    const html = lisible(rendre(commun));
    const ceQuiChange = html.indexOf(LABEL_CE_QUI_CHANGE);
    const cout = html.indexOf(LABEL_CE_QUE_CA_COUTE);
    const resume = html.indexOf(LABEL_RESUME);
    expect(ceQuiChange).toBeGreaterThanOrEqual(0);
    expect(cout).toBeGreaterThanOrEqual(0);
    expect(resume).toBeGreaterThanOrEqual(0);
    expect(ceQuiChange).toBeLessThan(cout);
    expect(cout).toBeLessThan(resume);
    // Chaque contenu est rendu dans son bloc étiqueté, pas seulement présent quelque part.
    entre(html, commun.ceQuiChange, ceQuiChange, cout);
    for (const phrase of commun.cout.phrases) entre(html, phrase, cout, resume);
    // Les phrases du résumé peuvent répéter un texte déjà présent plus haut : on cherche dans le bloc du résumé.
    const blocResume = html.slice(resume);
    for (const phrase of commun.resume) expect(blocResume).toContain(`<p class="text-sm">${phrase}</p>`);
    // Classes exigées.
    expect(html).toContain('<div class="w-full space-y-2">');
    expect(html).toContain(`<p class="text-sm">${commun.ceQuiChange}</p>`);
    expect(html).toContain(`<p class="text-sm text-texte-doux">${commun.cout.phrases[0]!}</p>`);
  });

  it("(b) instant affiché", () => {
    const instant = "À 0:12, scène 3.";
    const html = lisible(rendre({ ...commun, instant }));
    expect(html).toContain(instant);
    expect(html).toContain(`<p class="text-sm text-texte-doux">${instant}</p>`);
    // L'instant vient après « ce qui change » et avant le bloc « ce que ça coûte ».
    const ceQuiChange = html.indexOf(LABEL_CE_QUI_CHANGE);
    const cout = html.indexOf(LABEL_CE_QUE_CA_COUTE);
    expect(html.indexOf(commun.ceQuiChange)).toBeGreaterThan(ceQuiChange);
    expect(html.indexOf(commun.ceQuiChange)).toBeLessThan(html.indexOf(instant));
    expect(html.indexOf(instant)).toBeLessThan(cout);

    const sansInstant = lisible(rendre({ ...commun, instant: null }));
    expect(sansInstant).not.toContain(instant);
    expect(sansInstant).not.toContain('<p class="text-sm text-texte-doux"></p>');
    // Aucun paragraphe doux vide : il y a exactement un paragraphe par phrase de coût.
    expect((sansInstant.match(/class="text-sm text-texte-doux"/g) ?? []).length).toBe(commun.cout.phrases.length);

    // Une chaîne vide n'est pas null : le paragraphe est quand même rendu.
    expect(rendre({ ...commun, instant: "" })).toContain('<p class="text-sm text-texte-doux"></p>');
  });

  it("(c) résumé vide", () => {
    const html = rendre({ ...commun, resume: [] });
    expect(html).not.toContain(LABEL_RESUME);
    expect(html).not.toContain("Voici ce que je vais faire");
    expect(html).toContain(LABEL_CE_QUI_CHANGE);
    expect(html).toContain(LABEL_CE_QUE_CA_COUTE);
    // Un résumé d'une seule phrase rend bien le troisième bloc.
    const une = rendre({ ...commun, resume: ["Une seule phrase."] });
    expect(une).toContain(LABEL_RESUME);
    expect(une).toContain('<p class="text-sm">Une seule phrase.</p>');
  });

  it("coût sans phrase : le bloc reste rendu", () => {
    const html = rendre({ ...commun, cout: { famille: "inconnue", phrases: [] } });
    expect(html).toContain(LABEL_CE_QUE_CA_COUTE);
  });

  it("(d) aucun montant", () => {
    const refuse: ApercuCommunRecu = { ...commun, cout: { famille: "refusee", phrases: ["Payant : refusé."] }, resume: [], appliquable: false };
    const inconnu: ApercuCommunRecu = {
      ...commun,
      cout: { famille: "inconnue", phrases: ["Ce que coûte cette retouche n'est pas connu pour ce format : rien n'est lancé."] },
      resume: [],
      appliquable: false,
    };
    for (const html of [rendre(commun), rendre(refuse), rendre(inconnu)]) expect(html).not.toMatch(/€|euro|\$|dollar/i);
  });

  it("(e) prefixeInstant", () => {
    expect(prefixeInstant(12.4)).toBe("À 0:12 : ");
    expect(prefixeInstant(12.6)).toBe("À 0:12 : ");
    expect(prefixeInstant(75)).toBe("À 1:15 : ");
    expect(prefixeInstant(90)).toBe("À 1:30 : ");
    expect(prefixeInstant(0)).toBe("À 0:00 : ");
    for (const sec of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) expect(prefixeInstant(sec)).toBe("");
  });

  it("(f) éteint : aucun appelant", () => {
    const racine = join(process.cwd(), "src");
    const extension = /\.(?:[cm]?[jt]s|[jt]sx)$/;
    const parcourir = (dossier: string): string[] =>
      readdirSync(dossier).flatMap((nom) => {
        const chemin = join(dossier, nom);
        return statSync(chemin).isDirectory() ? parcourir(chemin) : extension.test(nom) ? [chemin] : [];
      });
    const appelants = parcourir(racine)
      .filter((chemin) => !chemin.endsWith("BlocApercuCommun.tsx") && readFileSync(chemin, "utf8").includes("BlocApercuCommun"))
      .map((chemin) => relative(process.cwd(), chemin).split(sep).join("/"));
    // S-14-c3b : ChatRetouche est l'unique appelant (affiche seulement si la route renvoie commun).
    expect(appelants).toEqual(["src/components/retouche-chat/ChatRetouche.tsx"]);
  });
});
