/**
 * FICHE 07 — interrupteur `rythmeVideo.<générateur>` (plan des effets V4).
 *
 * Tests directs, à attente exacte : un interrupteur par générateur (`rythmeVideo.facecam`, …) ; le lecteur reçoit
 * cette clé et le défaut `false` ; `true` EXACT et `{ actif: true }` ALLUMENT ; `false`, `null`, `"true"` (chaîne),
 * nombre, liste, objet sans `actif: true` et lecture en échec ÉTEIGNENT (`null`) ; `{ actif: true, niveau }` allume
 * avec son niveau. Jamais d'exception.
 *
 * L'interrupteur ne regarde NI le format de la vidéo (1080×1920 comme 1920×1080) NI sa durée : il ne lit qu'une valeur
 * en base, donc les quatre cas du plan (9:16 et 16:9, courte et longue) rendent la même réponse — la fonction ne prend
 * que le lecteur et l'id du générateur.
 *
 * Pureté de la brique : aucun réseau, aucune horloge, aucun hasard, aucun import. Le service, lui, est le seul à
 * ouvrir la clé en base : il la demande à la brique et lui laisse la décision (défaut éteint). Le service est aussi
 * éprouvé par les dépôts mémoire : rien en base = éteint, `true` écrit allume, `{ actif: true, niveau }` porte le niveau.
 */
import { readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  PREFIXE_CLE_RYTHME,
  cleReglageRythme,
  reglageRythme,
  type LireReglage,
  type ReglageRythme,
} from "@/briques/rythme-video/reglage";

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const { lireReglageRythme } = await import("@/services/rythme-video");

/** Les neuf générateurs du plan des effets V4 (mêmes ids que `effets/par-generateur.ts`). */
const GENERATEURS = [
  "facecam",
  "facecam-animee",
  "demo-facecam",
  "avocat",
  "cas-concret",
  "tableau-anime",
  "image-video",
  "tutoriel-outil",
  "neutre",
] as const;

/** Les quatre cas du plan : 1080×1920 (9:16) et 1920×1080 (16:9), durée courte (≤ 2 s) et longue. */
const CAS_PLAN = [
  { nom: "1080×1920 · courte", ratio: "9:16", dureeMs: 2000 },
  { nom: "1080×1920 · longue", ratio: "9:16", dureeMs: 2001 },
  { nom: "1920×1080 · courte", ratio: "16:9", dureeMs: 2000 },
  { nom: "1920×1080 · longue", ratio: "16:9", dureeMs: 2001 },
] as const;

/** Appel de lecture noté : la clé et le défaut demandés à la base. */
type Appel = { cle: string; defaut: unknown };

/** Lecteur en mémoire : rend toujours `valeur` (sans base, sans réseau) et note ce qu'on lui a demandé. */
function lecteur(valeur: unknown, appels: Appel[] = []): LireReglage {
  return async (cle, defaut) => {
    appels.push({ cle, defaut });
    return valeur;
  };
}

describe("clé du réglage : `rythmeVideo.<générateur>`", () => {
  it("le préfixe est `rythmeVideo`", () => {
    expect(PREFIXE_CLE_RYTHME).toBe("rythmeVideo");
  });

  it("un interrupteur par générateur, nommé `rythmeVideo.<générateur>`", () => {
    for (const generateur of GENERATEURS) expect(cleReglageRythme(generateur)).toBe(`rythmeVideo.${generateur}`);
    expect(cleReglageRythme("facecam")).toBe("rythmeVideo.facecam");
    expect(cleReglageRythme("cas-concret")).toBe("rythmeVideo.cas-concret");
  });

  it("deux générateurs, deux clés ; l'id est repris tel quel (aucun contrôle, aucune transformation)", () => {
    const cles = GENERATEURS.map((g) => cleReglageRythme(g));
    expect(new Set(cles).size).toBe(GENERATEURS.length);
    for (const cle of cles) expect(cle.startsWith(`${PREFIXE_CLE_RYTHME}.`)).toBe(true);
    expect(cleReglageRythme("")).toBe("rythmeVideo.");
    expect(cleReglageRythme("facecam.v2")).toBe("rythmeVideo.facecam.v2");
  });
});

describe("allumé : `true` exact ou `{ actif: true }`", () => {
  it("`true` allume, sans niveau", async () => {
    for (const generateur of GENERATEURS) {
      const appels: Appel[] = [];
      await expect(reglageRythme(lecteur(true, appels), generateur)).resolves.toEqual({});
      expect(appels).toEqual([{ cle: `rythmeVideo.${generateur}`, defaut: false }]);
    }
  });

  it("`{ actif: true }` allume, sans niveau", async () => {
    await expect(reglageRythme(lecteur({ actif: true }), "facecam")).resolves.toEqual({});
  });

  it("`{ actif: true, niveau }` allume avec le niveau lu", async () => {
    await expect(reglageRythme(lecteur({ actif: true, niveau: "dynamique" }), "facecam")).resolves.toEqual({ niveau: "dynamique" });
    await expect(reglageRythme(lecteur({ actif: true, niveau: "sobre" }), "cas-concret")).resolves.toEqual({ niveau: "sobre" });
    await expect(reglageRythme(lecteur({ actif: true, niveau: "standard" }), "neutre")).resolves.toEqual({ niveau: "standard" });
  });

  it("le réglage rendu ne porte que `niveau` : ni `actif`, ni les autres champs lus", async () => {
    const rendu = await reglageRythme(lecteur({ actif: true, niveau: "standard", graine: "x", dureeMs: 2000 }), "facecam");
    expect(rendu).toEqual({ niveau: "standard" });
    expect(Object.keys(rendu ?? {})).toEqual(["niveau"]);
  });

  it("un niveau qui n'est pas une chaîne n'empêche pas d'allumer : le réglage reste allumé, sans niveau", async () => {
    await expect(reglageRythme(lecteur({ actif: true, niveau: 3 }), "facecam")).resolves.toEqual({});
    await expect(reglageRythme(lecteur({ actif: true, niveau: null }), "facecam")).resolves.toEqual({});
    await expect(reglageRythme(lecteur({ actif: true, niveau: { nom: "dynamique" } }), "facecam")).resolves.toEqual({});
  });
});

describe("éteint : tout le reste rend `null`", () => {
  it("`false`, `null` et absent éteignent", async () => {
    for (const valeur of [false, null, undefined]) {
      const appels: Appel[] = [];
      await expect(reglageRythme(lecteur(valeur, appels), "facecam")).resolves.toBeNull();
      expect(appels).toEqual([{ cle: "rythmeVideo.facecam", defaut: false }]);
    }
  });

  it("`\"true\"` (chaîne), `\"false\"`, un nombre ou un texte n'allument pas", async () => {
    for (const valeur of ["true", "false", "actif", "dynamique", 1, 0, -1, 1.5, Number.NaN, ""]) {
      await expect(reglageRythme(lecteur(valeur), "facecam"), JSON.stringify(valeur)).resolves.toBeNull();
    }
  });

  it("une liste n'allume pas, même pleine de `true`", async () => {
    for (const valeur of [[], [true], [{ actif: true }], ["true"]]) {
      await expect(reglageRythme(lecteur(valeur), "facecam")).resolves.toBeNull();
    }
  });

  it("un objet n'allume que par `actif: true` : `{}`, `{ actif: false }`, `{ actif: \"true\" }` et `{ niveau }` éteignent", async () => {
    for (const valeur of [{}, { actif: false }, { actif: "true" }, { actif: 1 }, { actif: null }, { niveau: "dynamique" }, { niveau: "dynamique", allume: true }]) {
      await expect(reglageRythme(lecteur(valeur), "facecam"), JSON.stringify(valeur)).resolves.toBeNull();
    }
  });
});

describe("lecture en échec : éteint, jamais d'exception", () => {
  it("une promesse rejetée rend `null`", async () => {
    const quiRejette: LireReglage = async () => {
      throw new Error("base injoignable");
    };
    await expect(reglageRythme(quiRejette, "facecam")).resolves.toBeNull();
  });

  it("une erreur jetée avant la promesse rend `null` aussi", async () => {
    const quiLeve: LireReglage = () => {
      throw new Error("boum");
    };
    await expect(reglageRythme(quiLeve, "facecam")).resolves.toBeNull();
  });

  it("un rejet sans `Error` (texte, `null`) rend `null`", async () => {
    const rejetteTexte: LireReglage = () => Promise.reject("panne");
    const rejetteRien: LireReglage = () => Promise.reject(null);
    await expect(reglageRythme(rejetteTexte, "facecam")).resolves.toBeNull();
    await expect(reglageRythme(rejetteRien, "facecam")).resolves.toBeNull();
  });

  it("la clé demandée reste `rythmeVideo.<générateur>` : l'échec ne change pas la clé lue", async () => {
    const vues: string[] = [];
    const quiRejette: LireReglage = async (cle) => {
      vues.push(cle);
      throw new Error("base injoignable");
    };
    await reglageRythme(quiRejette, "tableau-anime");
    expect(vues).toEqual(["rythmeVideo.tableau-anime"]);
  });
});

describe("ni le format, ni la durée : la même valeur rend la même réponse", () => {
  it("les quatre cas du plan sont bien 9:16 et 16:9, courte (≤ 2 s) et longue", () => {
    expect(CAS_PLAN.map((cas) => cas.ratio)).toEqual(["9:16", "9:16", "16:9", "16:9"]);
    expect(CAS_PLAN.map((cas) => cas.dureeMs)).toEqual([2000, 2001, 2000, 2001]);
  });

  it("les quatre cas du plan rendent la même décision", async () => {
    const attendus: [valeur: unknown, rendu: ReglageRythme | null][] = [
      [true, {}],
      [{ actif: true, niveau: "dynamique" }, { niveau: "dynamique" }],
      [false, null],
      ["true", null],
    ];
    for (const [valeur, rendu] of attendus) {
      for (const cas of CAS_PLAN) {
        await expect(reglageRythme(lecteur(valeur), "facecam"), cas.nom).resolves.toEqual(rendu);
      }
    }
  });

  it("la fonction ne prend que le lecteur et l'id du générateur (aucun ratio, aucune durée)", () => {
    expect(reglageRythme).toHaveLength(2);
    expectTypeOf(reglageRythme(lecteur(true), "facecam")).toEqualTypeOf<Promise<ReglageRythme | null>>();
    expectTypeOf<ReglageRythme>().toEqualTypeOf<{ niveau?: string }>();
    expectTypeOf<LireReglage>().toEqualTypeOf<(cle: string, defaut: unknown) => Promise<unknown>>();
  });

  it("la décision ne dépend pas du générateur : la même valeur rend la même réponse pour les neuf", async () => {
    for (const generateur of GENERATEURS) {
      await expect(reglageRythme(lecteur({ actif: true, niveau: "sobre" }), generateur)).resolves.toEqual({ niveau: "sobre" });
      await expect(reglageRythme(lecteur(false), generateur)).resolves.toBeNull();
    }
  });
});

describe("reglage.ts — pureté", () => {
  const source = readFileSync(new URL("../../../src/briques/rythme-video/reglage.ts", import.meta.url), "utf8");

  it("aucun réseau, aucune horloge, aucun hasard", () => {
    expect(source).not.toMatch(/Math\.random\s*\(|Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(|\bfetch\s*\(|["']node:/);
  });

  it("aucun import : ni service, ni base, ni fichier système", () => {
    expect(source).not.toMatch(/@\/services|@\/donnees|["']server-only["']/);
    expect(source.match(/^import /gm) ?? []).toEqual([]);
  });

  it("aucune lecture en base : la lecture est injectée", () => {
    expect(source).not.toMatch(/lireParametre|depots\s*\(/);
  });
});

describe("services/rythme-video.ts — le service lit la clé de la brique, allumé par défaut", () => {
  const service = readFileSync(new URL("../../../src/services/rythme-video.ts", import.meta.url), "utf8");

  it("ouvre le gabarit `rythmeVideo.<générateur>` avec le défaut `true`", () => {
    expect(service).toMatch(/lireParametre<unknown>\(`rythmeVideo\.\$\{generateur\}`, true\)/);
  });

  it("ce gabarit rend EXACTEMENT la clé de `cleReglageRythme`, pour les neuf générateurs", () => {
    const gabarit = service.match(/lireParametre<unknown>\(`([^`]+)`, true\)/)?.[1];
    expect(gabarit).toBe("rythmeVideo.${generateur}");
    for (const generateur of GENERATEURS) expect(gabarit!.replace("${generateur}", generateur)).toBe(cleReglageRythme(generateur));
  });

  it("laisse la décision à la brique : aucune règle recopiée dans le service", () => {
    expect(service).toMatch(/reglageRythme\(lire, generateur\)/);
    expect(service).not.toMatch(/=== true|!== true|\.actif\b/);
  });

  it("dépôts mémoire : le vrai service suit la même décision que la brique", async () => {
    reinitialiserDepots();
    for (const generateur of GENERATEURS) expect(await lireReglageRythme(generateur), generateur).toEqual({}); // rien en base = allumé (02/12)
    await ecrireParametre("rythmeVideo.facecam", true);
    await ecrireParametre("rythmeVideo.avocat", { actif: true, niveau: "sobre" });
    await ecrireParametre("rythmeVideo.cas-concret", false);
    await ecrireParametre("rythmeVideo.tableau-anime", "true");
    expect(await lireReglageRythme("facecam")).toEqual({});
    expect(await lireReglageRythme("avocat")).toEqual({ niveau: "sobre" });
    expect(await lireReglageRythme("cas-concret")).toBeNull();
    expect(await lireReglageRythme("tableau-anime")).toBeNull();
    expect(await lireReglageRythme("neutre")).toEqual({});
  });
});
