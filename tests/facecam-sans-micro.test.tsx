/**
 * D-17 : le fil du monteur n'a plus de micro (la voix partait au service de reconnaissance du navigateur).
 * Rendu serveur seulement (jsdom n'est pas installé) : l'absence de bouton et de tout appel à la dictée le prouve.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ecrireParametre } from "@/services/_commun";
import { lireReglageFacecam } from "@/services/reglages-facecam";
import type { EchangeMonteur } from "@/services/monteur-facecam";

const { useDictee, reconnaissance } = vi.hoisted(() => ({ useDictee: vi.fn(), reconnaissance: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/components/matieres/Dictee", async (original) => {
  const vrai = await original<typeof import("@/components/matieres/Dictee")>();
  useDictee.mockImplementation(vrai.useDictee);
  return { ...vrai, useDictee };
});

const { FilMonteur } = await import("@/components/facecam/FilMonteur");

const FIL: EchangeMonteur[] = [
  { id: "a", le: "2026-01-01T10:00:00.000Z", de: "will", texte: "Message dicté autrefois", dicte: true },
  { id: "b", le: "2026-01-01T10:01:00.000Z", de: "will", texte: "Message écrit" },
];
const rendre = (possible = true) => renderToStaticMarkup(createElement(FilMonteur, { videoId: "v", fil: FIL, exemples: ["plus chaud"], possible }));
const bulle = (html: string, texte: string) => html.match(new RegExp(`<li[^>]*>(?:(?!</li>)[\\s\\S])*${texte}</li>`))?.[0] ?? "";

beforeEach(() => {
  useDictee.mockClear();
  reconnaissance.mockClear();
  vi.stubGlobal("window", { SpeechRecognition: reconnaissance, webkitSpeechRecognition: reconnaissance, location: { pathname: "/videos/v" } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([true, false])("fil du monteur sans micro (facecam.ecranUnique = %s)", (allume) => {
  beforeEach(async () => {
    await ecrireParametre("facecam.ecranUnique", allume);
    expect(await lireReglageFacecam("facecam.ecranUnique")).toBe(allume);
  });

  it("n'a pas de bouton micro, et garde le champ et l'envoi", () => {
    const html = rendre();
    expect(html).not.toMatch(/aria-label="(Dicter|Arrêter la dictée)"/);
    expect(html).not.toContain("aria-pressed");
    expect(html).toContain("<textarea");
    expect(html).toContain("Envoyer au monteur");
  });

  it("n'appelle ni la dictée ni la reconnaissance vocale", () => {
    rendre();
    rendre(false);
    expect(useDictee).not.toHaveBeenCalled();
    expect(reconnaissance).not.toHaveBeenCalled();
    const source = readFileSync("src/components/facecam/FilMonteur.tsx", "utf8");
    expect(source).not.toMatch(/matieres\/Dictee|useDictee|BoutonMicro|SpeechRecognition/);
  });

  it("affiche toujours les anciens messages dictés avec leur icône", () => {
    const html = rendre();
    expect(bulle(html, "Message dicté autrefois")).toContain('aria-label="Dicté"');
    expect(bulle(html, "Message écrit")).not.toContain("<svg");
  });
});
