/**
 * QUAL-3 · Dessin du tutoriel sans voix composé : DessinSansVoix sur des images synthétiques (textes, curseur, barre,
 * couleurs de la charte seulement, aucune police < 32 px) ; TutorielOutil sans `compositionSansVoix` : HTML identique à
 * celui de l'arbre d'origin/master (comparaison à un arbre de référence construit dans le test) ; avec : ScenesSansVoix rendu. Rendu statique, aucun réseau.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const AVEC_RENDU = existsSync("studio-rendu/node_modules/remotion/dist/esm/index.mjs");
const etat = vi.hoisted(() => ({ image: 0 }));
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", async (origine) => {
  const vrai = await origine<Record<string, unknown>>();
  return {
    ...vrai,
    Sequence: (p: { children?: unknown }) => p.children ?? null,
    Audio: () => null,
    useCurrentFrame: () => etat.image,
    useVideoConfig: () => ({ fps: 25, width: 1080, height: 1350, durationInFrames: 400, id: "essai", defaultProps: {}, props: {}, defaultCodec: null }),
  };
});

import { imageSansVoixA } from "@/briques/plan-scenes/tutoriel/sans-voix/geometrie";
import { INTERLIGNE, PLANCHER_TEXTE } from "@/briques/plan-scenes/tutoriel/sans-voix/grammaire";
import { PALETTE } from "@/briques/charte/axion-2026";
import type { PlanValide } from "@/briques/plan-scenes/schema";
import type { ElementVisible, ImageSansVoix } from "@/briques/plan-scenes/tutoriel/sans-voix/types";
import { PLAN_SANS_VOIX_STOCKS } from "../tutoriel-outil/fixtures/plan-sans-voix-stocks";
import { HABILLAGE_TUTORIEL, formatDuRatio, planCarteFin } from "@/moteurs/montage-tutoriel-outil/proprietes";
// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { createElement } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react/index.js")) as typeof import("react")) : ({} as typeof import("react"));
// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { renderToStaticMarkup } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react-dom/server.js")) as typeof import("react-dom/server")) : ({} as typeof import("react-dom/server"));
const chemin = (c: string) => `../../studio-rendu/compositions/${c}`;
const REMOTION = AVEC_RENDU ? await import(/* @vite-ignore */ "../../studio-rendu/node_modules/remotion/dist/esm/index.mjs") : null;
const PLAN_DE_SCENES = AVEC_RENDU ? await import(/* @vite-ignore */ chemin("plan-scenes/PlanDeScenes")) : null;
const DESSIN = AVEC_RENDU ? await import(/* @vite-ignore */ chemin("plan-scenes/tutoriel-sans-voix/DessinSansVoix")) : null;
const TUTORIEL = AVEC_RENDU ? await import(/* @vite-ignore */ chemin("plan-scenes/TutorielOutil")) : null;

const COULEURS_NOMMEES = { noir: "#141413", grisTexte: "#5E5D59" };
const html = (el: unknown) => renderToStaticMarkup(el as never);
const FORMAT = { largeur: 1080, hauteur: 1350, fps: 25 };
const FIN = { titre: "Axion IA", sousTitre: "axion-ia.com" };
const CHARTE = new Set(Object.values(PALETTE).map((c) => c.toLowerCase()));

const el = (e: Partial<ElementVisible> & Pick<ElementVisible, "id" | "genre">): ElementVisible => ({ rect: { x: 100, y: 100, largeur: 400, hauteur: 80 }, opacite: 1, z: 1, ...e });

function image(): ImageSansVoix {
  return {
    tMs: 4000,
    fond: "ivoire",
    elements: [
      el({ id: "curseur", genre: "curseur", z: 50, rect: { x: 600, y: 700, largeur: 44, hauteur: 56 }, opacite: 1, pointe: { x: 600, y: 700 }, anneauClic: 0.4, cibleId: "ligne" }),
      el({ id: "titre", genre: "texte", z: 3, texte: "Tableau de bord", lignes: ["Tableau", "de bord"], taillePx: 64, graisse: 800, couleur: "noir", alignement: "centre", rect: { x: 100, y: 120, largeur: 880, hauteur: 160 } }),
      el({ id: "carte", genre: "forme", z: 1, remplissage: "blanc", contour: "gris", rayonPx: 28, ombre: true, rect: { x: 80, y: 400, largeur: 920, hauteur: 500 } }),
      el({ id: "avant", genre: "texte", z: 2, texte: "une heure", lignes: ["une heure"], taillePx: 56, graisse: 700, couleur: "grisTexte", barre: 1, rect: { x: 120, y: 450, largeur: 400, hauteur: 70 } }),
      el({ id: "barre", genre: "forme", z: 2, remplissage: "gris", rayonPx: 12, progression: 0.5, rect: { x: 120, y: 560, largeur: 600, hauteur: 24 } }),
      el({ id: "cloche", genre: "forme", z: 2, icone: "cloche", remplissage: "terracotta", rect: { x: 120, y: 620, largeur: 48, hauteur: 48 } }),
      el({ id: "horloge", genre: "forme", z: 2, icone: "horloge", couleur: "noir", rect: { x: 200, y: 620, largeur: 48, hauteur: 48 } }),
      el({ id: "invisible", genre: "texte", z: 2, texte: "Fantôme", lignes: ["Fantôme"], taillePx: 40, opacite: 0, rect: { x: 100, y: 1000, largeur: 300, hauteur: 60 } }),
    ],
  };
}

function planTuto(): PlanValide {
  const base = { version: 1, format: formatDuRatio("4:5"), habillage: HABILLAGE_TUTORIEL } as unknown as PlanValide;
  return planCarteFin({ plan: base, fin: { titre: "Une automatisation simple", sousTitre: "de bout en bout" }, finMs: 6000 });
}

describe.skipIf(!AVEC_RENDU)("DessinSansVoix (QUAL-3)", () => {
  const sortie = () => html(createElement(DESSIN!.DessinSansVoix, { image: image(), format: FORMAT }));

  it("dessine les textes (une ligne par div), le curseur, l'anneau et la barre", () => {
    const h = sortie();
    expect(h).toContain(">Tableau</div>");
    expect(h).toContain(">de bord</div>");
    expect(h).toContain("une heure");
    expect(h).toContain("M1 1 L1 22 L6.5 17"); // flèche du curseur
    expect(h).toMatch(/border:4px solid #B23F16/); // anneau de clic
    expect(h).toContain('width="100%"'); // trait de barre
    expect(h).toContain("font-family:Manrope, sans-serif");
    expect(h).not.toContain("Fantôme"); // opacité 0 : non dessiné
  });

  it("progression : le rect est déjà le rectangle actuel (largeur du rect, pas multipliée) ; z croissant = ordre de dessin", () => {
    const h = sortie();
    expect(h).toContain("width:600px;height:24px");
    expect(h).not.toContain("width:300px");
    expect(h.indexOf('data-id="carte"')).toBeLessThan(h.indexOf('data-id="titre"'));
  });

  it("horloge : deux aiguilles du centre (12, 12) ; la petite FIXE à 300° (longueur 4, trait 2,2), la grande tourne de progression × 360° (longueur 6,5, trait 1,8), bouts ronds ; plus de chemin en L", () => {
    const rendu = (progression?: number) =>
      html(createElement(DESSIN!.DessinSansVoix, { image: { tMs: 0, fond: "ivoire", elements: [el({ id: "h", genre: "forme", icone: "horloge", couleur: "noir", progression, rect: { x: 0, y: 0, largeur: 48, hauteur: 48 } })] }, format: FORMAT }));
    const aiguilles = (h: string) => [...h.matchAll(/<path d="(M12 12 L12 [\d.]+)"[^>]*stroke-width="([\d.]+)"[^>]*stroke-linecap="round"[^>]*transform="rotate\(([\d.]+) 12 12\)"/g)].map((m) => ({ d: m[1], trait: Number(m[2]), angle: Number(m[3]) }));
    for (const [p, angle] of [[0.25, 90], [0.5, 180], [undefined, 0], [1.25, 90], [0.1, 36]] as const) {
      const a = aiguilles(rendu(p));
      expect(a, `progression ${p}`).toHaveLength(2);
      // Petite aiguille : fixe à 300°, longueur 4 (de 12 à 8), trait 2,2.
      expect(a[0]).toEqual({ d: "M12 12 L12 8", trait: 2.2, angle: 300 });
      // Grande aiguille : longueur 6,5 (de 12 à 5,5), trait 1,8, angle = progression × 360.
      expect(a[1].d).toBe("M12 12 L12 5.5");
      expect(a[1].trait).toBe(1.8);
      expect(a[1].angle).toBeCloseTo(angle, 6);
      // Jamais à moins de 60° de la petite pour une progression de l'icône statique (0,1) : angle 36° → écart 96°.
      if (p === 0.1) expect(Math.min(Math.abs(a[1].angle - 300), 360 - Math.abs(a[1].angle - 300))).toBeGreaterThanOrEqual(60);
    }
    expect(rendu(0.25)).not.toBe(rendu(0.5));
    // L'ancien chemin en L fixe a disparu.
    expect(rendu(0.25)).not.toContain("M12 12 L15.5 14");
  });

  it("pictogrammes boite / seuil / valeur : SVG 24 × 24 dessiné dans la couleur de la charte de l'élément, distincts, sans texte ni chiffre", () => {
    const rendu = (icone: "boite" | "seuil" | "valeur", couleur?: "noir" | "terracotta" | "grisTexte") =>
      html(createElement(DESSIN!.DessinSansVoix, { image: { tMs: 0, fond: "ivoire", elements: [el({ id: "i", genre: "forme", icone, couleur, rect: { x: 0, y: 0, largeur: 40, hauteur: 40 } })] }, format: FORMAT }));
    const sorties = (["boite", "seuil", "valeur"] as const).map((i) => rendu(i, "terracotta"));
    for (const h of sorties) {
      expect(h).toContain('viewBox="0 0 24 24"');
      expect(h).toContain('stroke="#B23F16"');
      expect(h).not.toContain("<text");
      expect(h).not.toMatch(/€|>\s*\d/);
    }
    expect(new Set(sorties).size).toBe(3);
    expect(sorties[0]).toContain("M12 3 L20 7.5 L20 16.5 L12 21 L4 16.5 L4 7.5 Z"); // cube
    expect(sorties[1]).toContain("M3 6 L21 6"); // ligne de seuil
    expect(sorties[1]).toContain("M7.5 15.5 L12 20 L16.5 15.5"); // flèche vers le bas
    expect((sorties[2].match(/<ellipse/g) ?? []).length).toBe(3); // trois pièces
    // La couleur suit l'élément (charte) : noir et gris texte aussi.
    expect(rendu("boite", "noir")).toContain(`stroke="${COULEURS_NOMMEES.noir}"`);
    expect(rendu("valeur", "grisTexte")).toContain(`stroke="${COULEURS_NOMMEES.grisTexte}"`);
    // Aucune icône inconnue ne dessine quoi que ce soit : les trois sont bien des cas distincts.
    expect(rendu("boite", "terracotta")).not.toBe(rendu("seuil", "terracotta"));
  });

  it("contour terracotta : UN trait de 3 px (carte de l'alerte), les autres contours à 2 px", () => {
    const rendu = (contour: "terracotta" | "gris") =>
      html(createElement(DESSIN!.DessinSansVoix, { image: { tMs: 0, fond: "ivoire", elements: [el({ id: "c", genre: "forme", contour, rayonPx: 20, rect: { x: 10, y: 10, largeur: 300, hauteur: 200 } })] }, format: FORMAT }));
    expect(rendu("terracotta")).toContain("border:3px solid #B23F16");
    expect(rendu("gris")).toContain("border:2px solid");
  });

  it("contrat du texte : nowrap, interligne de la grammaire, alignement, repli sur le plancher de la grammaire", () => {
    const h = sortie();
    expect(h).toContain("white-space:nowrap");
    // titre : 2 lignes à 64 px dans 160 px => 1,25 (mesuré) ; une ligne à 56 px dans 70 px => 1,25 ; aucun repli magique 1,15
    expect(h).not.toContain("line-height:1.15");
    const rendu = (e: Partial<ElementVisible>) => html(createElement(DESSIN!.DessinSansVoix, { image: { tMs: 0, fond: "ivoire", elements: [el({ id: "t", genre: "texte", texte: "A", lignes: ["A"], taillePx: 50, ...e })] }, format: FORMAT }));
    const ok = rendu({ rect: { x: 0, y: 0, largeur: 100, hauteur: 50 * INTERLIGNE } });
    expect(ok).toContain(`line-height:${INTERLIGNE}`);
    const incoherent = rendu({ rect: { x: 0, y: 0, largeur: 100, hauteur: 500 } });
    expect(incoherent).toContain(`line-height:${INTERLIGNE}`); // repli = INTERLIGNE
    expect(rendu({ alignement: "centre" })).toContain("align-items:center");
    expect(rendu({ alignement: "gauche" })).toContain("align-items:flex-start");
    const avertir = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(rendu({ taillePx: undefined })).toContain(`font-size:${PLANCHER_TEXTE}px`);
    expect(avertir).toHaveBeenCalled();
    avertir.mockRestore();
  });

  it("aucune couleur hors charte et aucune police sous 32 px", () => {
    const h = sortie();
    const hex = h.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
    expect(hex.length).toBeGreaterThan(0);
    for (const c of hex) expect(CHARTE.has(c.toLowerCase())).toBe(true);
    for (const m of h.matchAll(/font-size:([\d.]+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(32);
    expect(h).not.toMatch(/#D97757/i);
  });
});

describe.skipIf(!AVEC_RENDU)("TutorielOutil et compositionSansVoix (QUAL-3)", () => {
  const rendre = (extra: object = {}) => html(createElement(TUTORIEL!.TutorielOutil, { plan: planTuto(), fin: FIN, finMs: 2500, ...extra }));

  // Arbre de référence : celui de TutorielOutil d'origin/master (sans sous-titres, audio ni schéma de flux).
  const reference = () => {
    const plan = planTuto();
    const images = Math.max(1, Math.round((plan.dureeMs * plan.format.fps) / 1000));
    const { AbsoluteFill, Sequence } = REMOTION as unknown as Record<string, unknown>;
    const el = createElement as unknown as (...a: unknown[]) => unknown;
    return html(
      el(AbsoluteFill, null, el(Sequence, { durationInFrames: images }, el(PLAN_DE_SCENES!.PlanDeScenes, { plan })), el(Sequence, { from: images }, el(PLAN_DE_SCENES!.PlanDeScenes, { plan: planCarteFin({ plan, fin: FIN, finMs: 2500 }) }))),
    );
  };

  it("sans le champ : HTML identique à l'arbre de référence d'origin/master", () => {
    etat.image = 5;
    expect(rendre()).toBe(reference());
  });

  it("avec le champ : le plan composé est dessiné (data-id, textes, positions du rect de imageSansVoixA)", () => {
    etat.image = 300; // 12 000 ms à 25 i/s
    const sans = rendre();
    const avec = rendre({ compositionSansVoix: PLAN_SANS_VOIX_STOCKS });
    expect(avec).not.toBe(sans);
    const attendu = imageSansVoixA(PLAN_SANS_VOIX_STOCKS, 12000).elements.filter((e) => e.opacite > 0.005 && e.genre !== "curseur");
    expect(attendu.length).toBeGreaterThan(3);
    expect(avec).toContain("Tableau de bord");
    for (const e of attendu) {
      expect(sans).not.toContain(`data-id="${e.id}"`);
      const { x, y, largeur, hauteur } = e.rect;
      expect(avec).toContain(`data-id="${e.id}" style="position:absolute;left:${x}px;top:${y}px;width:${largeur}px;height:${hauteur}px`);
    }
  });

  it("avec le champ : pas de carte de fin séparée ; durée totale = le plus grand du plan et du plan composé", () => {
    etat.image = 5;
    const avec = rendre({ compositionSansVoix: PLAN_SANS_VOIX_STOCKS });
    expect(avec).not.toContain("axion-ia.com");
    expect(rendre()).toContain("axion-ia.com");
    const composeCourt = { ...PLAN_SANS_VOIX_STOCKS, dureeMs: 1000 };
    const plan = planTuto();
    const base = plan.dureeMs; // 6000 ms : la carte de fin sert de plan nu dans le test
    const meta = (extra: object) => TUTORIEL!.metaTutorielOutil({ props: { plan, fin: FIN, finMs: 0, ...extra } }).durationInFrames;
    expect(meta({})).toBe(Math.ceil((base * 25) / 1000));
    expect(meta({ compositionSansVoix: composeCourt })).toBe(Math.ceil((base * 25) / 1000));
    expect(meta({ compositionSansVoix: { ...PLAN_SANS_VOIX_STOCKS, dureeMs: 40000 } })).toBe(1000);
    // avec finMs > 0 sans composition : plan + fin (inchangé)
    expect(TUTORIEL!.metaTutorielOutil({ props: { plan, fin: FIN, finMs: 2500 } }).durationInFrames).toBe(150 + 63);
  });

  it("plan des stocks à 5 instants : textes de la scène, couleurs de la charte, aucune police sous 32 px, jamais un fond nu", () => {
    const attendu: [number, string][] = [[1000, "Suivre ses stocks"], [12000, "Tableau de bord"], [20000, "Tableau de bord"], [30000, "Historique"], [38000, ""]];
    for (const [ms, texte] of attendu) {
      etat.image = Math.round((ms * 25) / 1000);
      const h = rendre({ compositionSansVoix: PLAN_SANS_VOIX_STOCKS });
      // 30 s : l'alerte peut remplacer un instant le titre de la fenêtre (QUAL-1 tour 5) : on vérifie un texte toujours présent.
      if (texte) expect(h).toContain(texte);
      for (const c of h.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []) expect(CHARTE.has(c.toLowerCase())).toBe(true);
      for (const m of h.matchAll(/font-size:([\d.]+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(32);
      expect(h).toContain("data-id=");
    }
  });
});

// Vérifications TOUJOURS lancées : lecture des sources comme texte, sans les dépendances de studio-rendu. Elles
// garantissent que le câblage du tutoriel sans voix n'a pas besoin de `node_modules` pour être vérifié, et que ce
// fichier de test n'est jamais entièrement sauté par la CI.
const RACINE = process.cwd();
const lireSource = (chemin: string) => readFileSync(join(RACINE, chemin), "utf8");
const TUTORIEL_SANS_VOIX = "studio-rendu/compositions/plan-scenes/tutoriel-sans-voix";

describe("sources du tutoriel sans voix (QUAL-3R)", () => {
  it("TutorielOutil.tsx branche ScenesSansVoix (import, condition et rendu) et éteint la carte de fin séparée", () => {
    const source = lireSource("studio-rendu/compositions/plan-scenes/TutorielOutil.tsx");
    expect(source).toContain('from "./tutoriel-sans-voix/ScenesSansVoix"');
    expect(source).toContain("<ScenesSansVoix plan={p.compositionSansVoix} />");
    // Le composant n'est choisi QUE si le plan composé est fourni : ternaire complet, les deux branches ancrées sur
    // le « ) : » qui précède. Une condition inversée (`!p.compositionSansVoix`) ou une branche de repli remplacée
    // (autre plan, null) cassent cette assertion.
    expect(source).toMatch(/\)\s*:\s*p\.compositionSansVoix\s*\?\s*\(\s*<ScenesSansVoix plan=\{p\.compositionSansVoix\} \/>\s*\)\s*:\s*\(\s*<PlanDeScenes plan=\{p\.plan\} \/>\s*\)/);
    expect(source).not.toMatch(/\)\s*:\s*!\s*p\.compositionSansVoix\s*\?/);
    // La carte de fin séparée n'est ajoutée que sans plan composé.
    expect(source).toMatch(/p\.finMs\s*>\s*0\s*&&\s*!p\.compositionSansVoix/);
  });

  it("durée : le plan composé imposé comme le plus grand, et la séquence dure cette durée totale", () => {
    const source = lireSource("studio-rendu/compositions/plan-scenes/TutorielOutil.tsx");
    // dureeTotaleImages : max(plan, plan composé), jamais min ni la seule durée du plan.
    expect(source).toMatch(/return\s+p\.compositionSansVoix\s*\?\s*Math\.max\(\s*base\s*,\s*imagesDe\(\s*p\.compositionSansVoix\.dureeMs\s*,\s*p\.plan\.format\.fps\s*\)\s*\)\s*:\s*base\s*;/);
    // La séquence utilise la durée totale avec plan composé, la durée du plan nu sans.
    expect(source).toMatch(/const imagesPlan\s*=\s*p\.compositionSansVoix\s*\?\s*dureeTotaleImages\(p\)\s*:\s*imagesDe\(p\.plan\.dureeMs\s*,\s*p\.plan\.format\.fps\)\s*;/);
  });

  it("ScenesSansVoix.tsx dessine bien l'image courante avec DessinSansVoix", () => {
    const source = lireSource(`${TUTORIEL_SANS_VOIX}/ScenesSansVoix.tsx`);
    expect(source).toContain('from "./DessinSansVoix"');
    expect(source).toContain("<DessinSansVoix image={imageSansVoixA(plan, tMs)} format={plan.format} />");
  });

  it("aucun import « @/ » dans tutoriel-sans-voix/ : les fichiers lus par Remotion n'utilisent que des chemins relatifs", () => {
    const fichiers = readdirSync(join(RACINE, TUTORIEL_SANS_VOIX)).filter((f) => /\.(ts|tsx)$/.test(f));
    expect(fichiers.length).toBeGreaterThan(0);
    for (const f of fichiers) {
      const source = lireSource(`${TUTORIEL_SANS_VOIX}/${f}`);
      // `import "@/..."`, `import type ... from "@/..."` et `import("@/...")` sont tous interdits.
      expect(source, f).not.toMatch(/(?:from\s*|import\s*\(?\s*)["']@\//);
    }
  });
});

// QUAL-5 · Vérifications TOUJOURS lancées : la CHAÎNE branche le plan composé sans voix (0 €) et son contrôle, sans
// dépendre de studio-rendu. Lues comme texte : elles ne sautent jamais, même quand les compositions ne sont pas rendues.
describe("chaîne du tutoriel sans voix (QUAL-5)", () => {
  const CHAINE = "src/moteurs/montage-tutoriel-outil/chaine.ts";

  it("déduit le plan composé du script (jamais de l'IA) et l'envoie au rendu", () => {
    const source = lireSource(CHAINE);
    expect(source).toContain('from "./plan-sans-voix"');
    expect(source).toContain("composerPlanSansVoix(");
    // La branche sans voix sort AVANT tout appel au générateur (plan déterministe, 0 €).
    const sansVoix = source.indexOf("if (estSansVoix(commande.entrees)) return pasPlanSansVoix");
    expect(sansVoix).toBeGreaterThan(0);
    expect(source.indexOf("genererPlan(")).toBeGreaterThan(sansVoix);
    // La composition est rangée dans l'état puis transmise aux propriétés de rendu.
    expect(source).toContain("const compositionSansVoix = avecFinComposee(compose.plan, laFin)");
    expect(source).toContain("compositionSansVoix,");
    expect(source).toMatch(/\.\.\.\(compositionSansVoix \? \{ compositionSansVoix \} : \{\}\)/);
  });

  it("contrôle la composition sur la bande réservée aux sous-titres", () => {
    const source = lireSource(CHAINE);
    expect(source).toContain("controlerComposition({");
    expect(source).toContain("imagesA: (tMs) => imageSansVoixA(compositionSansVoix, tMs)");
    expect(source).toContain("sousTitresA: calque ? rectsSousTitresA(calque) : () => []");
    expect(source).toContain("bande: zonesSansVoix(e.format, basPct).bande");
  });
});
