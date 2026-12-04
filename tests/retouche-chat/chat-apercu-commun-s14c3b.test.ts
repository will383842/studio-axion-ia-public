// S-14-c3b : le chat affiche l'aperçu commun quand la réponse en porte un, et grise « Appliquer » s'il n'est pas appliquable.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatRetouche } from "@/components/retouche-chat/ChatRetouche";

const SOURCE = readFileSync("src/components/retouche-chat/ChatRetouche.tsx", "utf8");

/**
 * Lignes de code réelles, hors commentaires : une mutation qui remplace le code exigé par un commentaire
 * (`// {apercu.commun ? ...`) ne doit pas suffire à verdir les gardes.
 */
const LIGNES_DE_CODE = SOURCE.split("\n").filter((ligne) => {
  const texte = ligne.trim();
  return texte.length > 0 && !texte.startsWith("//") && !texte.startsWith("*") && !texte.startsWith("/*");
});
const codeContient = (extrait: string) => LIGNES_DE_CODE.some((ligne) => ligne.includes(extrait));

/** Témoin figé de `coller-operations.test.ts`, relu depuis sa source : la garde « éteint = identique » reste une seule et même chaîne, jamais recopiée ici. */
const TEMOIN_SOURCE = readFileSync("tests/retouche-chat/coller-operations.test.ts", "utf8");
const TEMOIN_LITTERAL = TEMOIN_SOURCE.match(/const TEMOIN_CHAT = ("(?:[^"\\]|\\.)*");/)?.[1];
if (!TEMOIN_LITTERAL) throw new Error("Témoin TEMOIN_CHAT introuvable dans coller-operations.test.ts");
const TEMOIN_CHAT = JSON.parse(TEMOIN_LITTERAL) as string;

const rendre = () => renderToStaticMarkup(createElement(ChatRetouche, { videoId: "v", generateur: "avocat" }));

describe("S-14-c3b chat · aperçu commun", () => {
  it("(a) éteint (aucun aperçu commun) : rendu identique au témoin de coller-operations.test.ts", () => {
    expect(rendre()).toBe(TEMOIN_CHAT);
  });

  it("(b) « Appliquer » se grise quand l'aperçu commun n'est pas appliquable", () => {
    expect(SOURCE).toContain("disabled={apercu.commun?.appliquable === false}");
    expect(SOURCE).toMatch(/<Bouton[^>]*>\s*Appliquer\s*<\/Bouton>/);
    // La propriété est bien portée par le Bouton qui affiche « Appliquer », pas par un autre élément.
    expect(SOURCE).toMatch(/<Bouton[^>]*disabled=\{apercu\.commun\?\.appliquable === false\}[^>]*>\s*Appliquer\s*<\/Bouton>/);
  });

  it("(c) le bloc commun remplace l'aperçu de famille", () => {
    expect(SOURCE).toContain("!apercu.commun ? <ApercuFamille");
    expect(SOURCE).toContain("<BlocApercuCommun commun={apercu.commun} />");
    // La ligne complète : le bloc commun est affiché quand `commun` existe, et l'aperçu de famille
    // seulement quand le générateur est présent ET qu'il n'y a pas de bloc commun (`&&`, jamais `||`).
    expect(codeContient("{apercu.commun ? <BlocApercuCommun commun={apercu.commun} /> : null}")).toBe(true);
    expect(codeContient("generateur && !apercu.commun ? <ApercuFamille")).toBe(true);
  });

  it("(d) le composant reste client : aucun import de service", () => {
    expect(SOURCE).not.toContain('from "@/services');
  });

  it("(e) un aperçu commun seul (opérations et changements vides) reste visible", () => {
    expect(codeContient("a.operations?.length || a.changements?.length || a.commun ? a : null")).toBe(true);
  });

  it("(f) `appliquer()` refuse d'abord un aperçu commun non appliquable", () => {
    const debut = SOURCE.indexOf("async function appliquer() {");
    expect(debut).toBeGreaterThan(0);
    const premiereLigne = SOURCE.slice(debut).split("\n")[1]?.trim();
    expect(premiereLigne).toBe("if (apercu?.commun?.appliquable === false) return;");
  });
});
