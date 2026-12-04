// S-14-c3c : bouton facultatif « Corriger à cet instant » dans le chat (joint l'instant du lecteur à la demande).
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatRetouche } from "@/components/retouche-chat/ChatRetouche";

const SOURCE = readFileSync("src/components/retouche-chat/ChatRetouche.tsx", "utf8");

/** Témoin figé de `coller-operations.test.ts`, relu depuis sa source : « éteint = identique » sans recopie. */
const TEMOIN_SOURCE = readFileSync("tests/retouche-chat/coller-operations.test.ts", "utf8");
const TEMOIN_LITTERAL = TEMOIN_SOURCE.match(/const TEMOIN_CHAT = ("(?:[^"\\]|\\.)*");/)?.[1];
if (!TEMOIN_LITTERAL) throw new Error("Témoin TEMOIN_CHAT introuvable dans coller-operations.test.ts");
const TEMOIN_CHAT = JSON.parse(TEMOIN_LITTERAL) as string;

describe("S-14-c3c chat · « Corriger à cet instant »", () => {
  it("(a) sans la propriété : rendu identique au témoin, aucun bouton", () => {
    // La fiche décrit le cas avocat sans `generateur` ; les deux rendus restent le témoin figé d'avant R1-09.
    expect(renderToStaticMarkup(createElement(ChatRetouche, { videoId: "v" }))).toBe(TEMOIN_CHAT);
    const html = renderToStaticMarkup(createElement(ChatRetouche, { videoId: "v", generateur: "avocat" }));
    expect(html).toBe(TEMOIN_CHAT);
    expect(html).not.toContain("Corriger à cet instant");
  });

  it("(b) avec `corrigerALInstant: true` : le bouton apparaît juste avant « Envoyer »", () => {
    const html = renderToStaticMarkup(createElement(ChatRetouche, { videoId: "v", generateur: "avocat", corrigerALInstant: true }));
    // Libellé exact : un texte en plus après « instant » ne passerait pas.
    expect(html).toContain(">Corriger à cet instant</button>");
    expect(html).toContain('type="button"');
    // Le bouton est placé avant le bouton d'envoi du formulaire.
    expect(html.indexOf("Corriger à cet instant")).toBeLessThan(html.indexOf(">Envoyer</button>"));
  });

  it("(c) source : instant joint puis consommé, saisie préfixée, aucun import de service", () => {
    expect(SOURCE).toContain("...(instantMs !== null ? { instantMs } : {})");
    // Clic : arrondi en millisecondes (pas de troncature)…
    expect(SOURCE).toContain("setInstantMs(Math.round(temps * 1000));");
    // …et préfixe unique : le préfixe « À m:ss : » précédent est remplacé, jamais empilé.
    expect(SOURCE).toContain(String.raw`setSaisie((s) => prefixeInstant(temps) + s.replace(/^À \d+:\d\d : /, ""));`);
    // L'instant est consommé après l'envoi de l'aperçu (une seule demande le porte).
    expect(SOURCE).toContain("setInstantMs(null);");
    expect(SOURCE).not.toContain('from "@/services');
  });
});
