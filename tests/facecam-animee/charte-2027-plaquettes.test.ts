/**
 * X-47b : en mode « un seul mouvement », les plaquettes passent à la charte 2027 (couleurs et police Manrope).
 * Éteint, rien ne change. HTML statique, aucun rendu vidéo.
 * Les essais de dessin sautent sans les dépendances de `studio-rendu` ; la lecture du source, elle, tourne toujours.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { CHARTE_2027 } from "@/briques/charte/charte-2027";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";

const AVEC_RENDU = existsSync("studio-rendu/node_modules/remotion/dist/esm/index.mjs");
if (!AVEC_RENDU) console.warn("X-47b : studio-rendu/node_modules absent, dessins NON vérifiés");
const etat = vi.hoisted(() => ({ image: 0, uni: false }));
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", async (origine) => {
  const vrai = await origine<Record<string, unknown>>();
  // @ts-expect-error le react de studio-rendu n'a pas de types ici
  const { createElement: element, Fragment } = (await import("../../studio-rendu/node_modules/react/index.js")) as typeof import("react");
  return { ...vrai, Sequence: (p: { children?: React.ReactNode }) => element(Fragment, null, p.children), Audio: () => null, OffthreadVideo: () => null, staticFile: (c: string) => c, getInputProps: () => (etat.uni ? { mouvementUni: true } : {}), useCurrentFrame: () => etat.image, useVideoConfig: () => ({ fps: 30, width: 1080, height: 1920, durationInFrames: 90 }) };
});

// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { createElement } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react/index.js")) as typeof import("react")) : ({} as typeof import("react"));
// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { renderToStaticMarkup } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react-dom/server.js")) as typeof import("react-dom/server")) : ({} as typeof import("react-dom/server"));
const { RENDUS_V4 } = AVEC_RENDU ? await import("../../studio-rendu/compositions/interface-claire/motion-v4/registre-v4") : { RENDUS_V4: {} as Record<string, never> };

const DUREE = 90;
const TOUTES = Array.from({ length: DUREE }, (_, i) => i);
const dessin = (e: ElementV4Plan, image: number): string => {
  etat.image = image;
  const rendu = RENDUS_V4[e.id] as (e: ElementV4Plan, c: { rang: number }, d: number) => React.ReactNode;
  return renderToStaticMarkup(createElement("div", null, rendu(e, { rang: 0 }, DUREE)));
};
const decoder = (t: string) => t.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const noeuds = (html: string) => [...html.matchAll(/>([^<]+)</g)].map((m) => decoder(m[1]));

const INVENTES = ["ZAZA", "ZOZO", "ZIZI", "ZUZU", "ZEZE", "ZYZY"];
const LIGNES = ["KAKA", "KOKO", "KIKI"];
const plan = (id: string, x: Partial<ElementV4Plan> = {}): ElementV4Plan => ({
  id, debut: 0, fin: DUREE / 30, mots: [...INVENTES], lignes: LIGNES.map((texte, k) => ({ texte, a: 0.3 + 0.5 * k })), instants: [0.3, 0.9, 1.5, 1.8, 2.1], nombre: 42, ...x,
});
/** Plaquettes qui exigent une vidéo d'illustration : leur dessin s'arrête sans elle. */
const AVEC_VIDEO = new Set(["AvantApres", "MosaiqueVideos", "duel-video"]);
const IDS = Object.keys(RENDUS_V4).filter((id) => !AVEC_VIDEO.has(id));

const { COULEURS } = AVEC_RENDU ? await import("../../studio-rendu/compositions/interface-claire/motion-v4/communs/briques-v4") : ({} as { COULEURS: Record<string, string> });

const { encre, ivoire, texteClair, contour, orangeBrique, corail } = CHARTE_2027.couleurs;
const ANCIENNES = ["#141413", "#FAF9F5", "#FFFFFF", "#D97757", "#5E5D59"];
const pages = () => IDS.map((id) => ({ id, html: [20, 45, 80].map((i) => dessin(plan(id), i)).join("") }));

/** Une couleur recopiée au chargement du module : le mode n'est pas encore connu, elle resterait celle d'avant. */
const COPIE_AU_CHARGEMENT = /^(?:export )?const (?:\{[^}]*\}|\w+) = COULEURS\b/m;
const MOTION = "studio-rendu/compositions/interface-claire/motion-v4";

describe("X-47b · lecture du source, sans Remotion", () => {
  const sources = (readdirSync(MOTION, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx"));

  it("aucune plaquette ne recopie une couleur au chargement", () => {
    expect(sources.length).toBeGreaterThan(20);
    expect(sources.filter((f) => COPIE_AU_CHARGEMENT.test(readFileSync(`${MOTION}/${f}`, "utf8")))).toEqual([]);
    // La lecture voit bien une recopie.
    expect(COPIE_AU_CHARGEMENT.test("const { ENCRE, BLANC } = COULEURS;")).toBe(true);
  });

  it("les couleurs recopiées dans le rendu sont celles de la charte 2027", () => {
    const copie = /export const COULEURS_2027 = \{([^}]*)\}/.exec(readFileSync(`${MOTION}/communs/mouvement.ts`, "utf8"))![1];
    const lues = Object.fromEntries([...copie.matchAll(/(\w+): "(#[0-9A-Fa-f]{6})"/g)].map((m) => [m[1], m[2].toUpperCase()]));
    expect(lues).toEqual(Object.fromEntries(Object.keys(lues).map((k) => [k, (CHARTE_2027.couleurs as Record<string, string>)[k]?.toUpperCase()])));
    expect(Object.keys(lues)).toHaveLength(6);
  });
});

describe.skipIf(!AVEC_RENDU)("X-47b · les couleurs, lues à l'appel", () => {
  it("éteint : les valeurs d'avant", () => {
    etat.uni = false;
    expect({ ...COULEURS }).toEqual({ ENCRE: "#141413", IVOIRE: "#FAF9F5", IVOIRE_CLAIR: "#FAF9F5", BLANC: "#FFFFFF", GRIS: "#B0AEA5", TEXTE_SECONDAIRE: "#5E5D59", ORANGE_MARQUE: "#B23F16", ORANGE_VIF: "#D97757" });
  });

  it("allumé : la charte 2027 ; le gris, sans équivalent, reste (à trancher sur planche)", () => {
    etat.uni = true;
    expect({ ...COULEURS }).toEqual({ ENCRE: encre, IVOIRE: ivoire, IVOIRE_CLAIR: ivoire, BLANC: texteClair, GRIS: "#B0AEA5", TEXTE_SECONDAIRE: contour, ORANGE_MARQUE: orangeBrique, ORANGE_VIF: corail });
  });
});

describe.skipIf(!AVEC_RENDU)("X-47b · toutes les plaquettes", () => {
  it("allumé : ni Montserrat, ni couleur d'avant", () => {
    etat.uni = true;
    const restes = pages().flatMap(({ id, html }) => [...(html.includes("Montserrat") ? ["Montserrat"] : []), ...ANCIENNES.filter((c) => html.toUpperCase().includes(c))].map((x) => `${id} : ${x}`));
    expect(restes).toEqual([]);
    expect(pages().some((p) => p.html.includes("Axion Manrope"))).toBe(true);
  });

  it("éteint : aucune trace de Manrope ni de l'encre 2027", () => {
    etat.uni = false;
    for (const { id, html } of pages()) {
      expect(html, id).not.toContain("Manrope");
      expect(html.toUpperCase(), id).not.toContain(encre);
    }
  });
});
