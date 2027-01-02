/**
 * BR-RACINE-V4-V1 — les quatre pièces ÉTEINTES des effets V4 reçoivent leurs deux planches 9:16 et 16:9 : le trait au
 * feutre (X1-09), la barre de temps (X1-16), le zoom à travers un mot (X1-05) et « Étape N » sur décor flouté
 * (`etape-fond-flou`, C11-T6b-c). Rien n'est branché : aucune de ces compositions n'est appelée par un générateur.
 *
 * `remotion` (déclaré dans studio-rendu seulement) est remplacé par un faux, et les modules de `studio-rendu/**` sont
 * importés par un chemin CALCULÉ (PIEGE-REMOTION-TSC.md). Aucun réseau, aucune horloge, aucun navigateur.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CLES_REGLAGE_HABILLAGE } from "../../src/briques/motion/habillage-commun/reglage";
import { barreTemps } from "../../src/briques/motion/petits-objets/barre-temps";
import type { TonObjet, ZoneObjet } from "../../src/briques/motion/petits-objets/contrat";
import { traitFeutre } from "../../src/briques/motion/petits-objets/trait-feutre";
import { verifierZone } from "../../src/briques/motion/petits-objets/zones";

const RACINE = resolve(__dirname, "..", "..");
const COMPOSITIONS = join(RACINE, "studio-rendu", "compositions");
const FICHIER_PLANCHES = join(COMPOSITIONS, "commune", "effets-v4", "Compositions.tsx");

/** Les quatre pièces neuves et le nom de leur enveloppe dans `Compositions.tsx`. */
const PIECES = [
  { nom: "TraitFeutre", exemple: "exempleTraitFeutre", enveloppe: "PlancheTraitFeutre", marque: 'data-trait-feutre="' },
  { nom: "BarreTemps", exemple: "exempleBarreTemps", enveloppe: "PlancheBarreTemps", marque: 'data-repere="' },
  { nom: "ZoomMot", exemple: "exempleZoomMot", enveloppe: "PlancheZoomMot", marque: "data-zoom-mot" },
  { nom: "EtapeFondFlou", exemple: "exempleEtapeFondFlou", enveloppe: "PlancheEtapeFondFlou", marque: "data-etape" },
] as const;

const FORMATS = ["9x16", "16x9"] as const;
const CADRES = {
  "9x16": { width: 1080, height: 1920, durationInFrames: 75 },
  "16x9": { width: 1920, height: 1080, durationInFrames: 100 },
} as const;

const IDS = PIECES.flatMap((piece) => FORMATS.map((format) => `${piece.nom}-${format}`));

/** Fichiers `.ts` / `.tsx` d'un dossier, récursivement. */
function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (nom === "node_modules") return [];
    return statSync(chemin).isDirectory() ? fichiers(chemin) : /\.tsx?$/.test(nom) ? [chemin] : [];
  });
}

/* ------------------------------------------------------------------ */
/* Le faux `remotion` et les modules du rendu (chemin calculé)         */
/* ------------------------------------------------------------------ */

const etat = vi.hoisted(() => ({ image: 0, width: 1080, height: 1920, durationInFrames: 75, fps: 25 }));

vi.mock("remotion", () => ({
  AbsoluteFill: ({ children, ...reste }: { children?: unknown }) => createElement("div", reste as never, children as never),
  Composition: () => null,
  useCurrentFrame: () => etat.image,
  useVideoConfig: () => ({ width: etat.width, height: etat.height, durationInFrames: etat.durationInFrames, fps: etat.fps }),
  delayRender: () => 0,
  continueRender: () => undefined,
  cancelRender: () => undefined,
}));

// Le contour rendu par la bibliothèque de tracé : les points reçus, tels quels (aucun rendu réel n'est demandé ici).
vi.mock("perfect-freehand", () => ({ getStroke: (points: number[][]) => points }));

type Composant = (p: never) => unknown;
const cheminEffetsV4 = (f: string) => ["..", "..", "studio-rendu", "compositions", "commune", "effets-v4", f].join("/");

let exemples: Record<string, (format: (typeof FORMATS)[number]) => never>;
let planches: Record<string, Composant>;

beforeAll(async () => {
  exemples = (await import(/* @vite-ignore */ cheminEffetsV4("exemples"))) as never;
  planches = (await import(/* @vite-ignore */ cheminEffetsV4("Compositions"))) as never;
});

/** Rend une planche à une image donnée, dans le cadre du format. */
function rendre(enveloppe: string, format: (typeof FORMATS)[number], image: number, exemple?: string, props?: unknown): string {
  Object.assign(etat, CADRES[format], { image });
  const composant = planches[enveloppe]!;
  const proprietes = props ?? (exemples[exemple ?? ""] as unknown as (f: string) => never)(format);
  return renderToStaticMarkup(createElement(composant as never, proprietes) as never);
}

const nombre = (m: string, motif: RegExp): number => Number(motif.exec(m)?.[1]);

/* ------------------------------------------------------------------ */
/* 1. Les huit compositions sont inscrites, une fois chacune           */
/* ------------------------------------------------------------------ */

describe("BR-RACINE-V4-V1 · les huit compositions neuves", () => {
  const texte = readFileSync(FICHIER_PLANCHES, "utf8");

  it("chaque identifiant est inscrit une fois, et l'enveloppe existe", () => {
    for (const id of IDS) expect(texte.match(new RegExp(`id="${id}"`, "g")) ?? [], id).toHaveLength(1);
    for (const piece of PIECES) expect(texte, piece.enveloppe).toContain(`export function ${piece.enveloppe}(`);
  });

  it("le fichier reste branché par UNE seule ligne dans Racine.tsx", () => {
    const racine = readFileSync(join(COMPOSITIONS, "Racine.tsx"), "utf8");
    expect(racine.match(/<CompositionsEffetsV4 \/>/g)).toHaveLength(1);
    expect(racine).toContain('import { CompositionsEffetsV4 } from "./commune/effets-v4/Compositions";');
  });

  it("aucun identifiant ne collisionne avec une autre composition du rendu", () => {
    const ailleurs = fichiers(COMPOSITIONS)
      .filter((f) => f !== FICHIER_PLANCHES)
      .flatMap((f) => readFileSync(f, "utf8").match(/\bid="[^"]*"/g) ?? []);
    for (const id of IDS) expect(ailleurs, id).not.toContain(`id="${id}"`);
  });

  it("les deux formats de chaque pièce ont la bonne toile et la bonne cadence", () => {
    for (const piece of PIECES) {
      for (const format of FORMATS) {
        const ligne = texte.split("\n").find((l) => l.includes(`id="${piece.nom}-${format}"`)) ?? "";
        const cadre = CADRES[format];
        expect(ligne, `${piece.nom}-${format}`).toContain(`width={${cadre.width}} height={${cadre.height}}`);
        expect(ligne, `${piece.nom}-${format}`).toContain(`durationInFrames={${cadre.durationInFrames}}`);
        expect(ligne, `${piece.nom}-${format}`).toContain(`defaultProps={${piece.exemple}("${format}")}`);
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* 2. Rien n'est branché                                               */
/* ------------------------------------------------------------------ */

describe("BR-RACINE-V4-V1 · tout reste éteint", () => {
  it("aucun fichier de src/ ne nomme une de ces compositions (aucun générateur ne les appelle)", () => {
    for (const f of fichiers(join(RACINE, "src"))) {
      // Les commentaires peuvent citer une planche (objets inscrits au plan) : seul le code compte.
      const contenu = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      for (const id of IDS) expect(contenu.includes(id), `${f.replace(RACINE, "")} · ${id}`).toBe(false);
    }
  });

  it("aucune clé de réglage neuve : les interrupteurs de l'habillage sont les trois d'origine", () => {
    expect(Object.keys(CLES_REGLAGE_HABILLAGE).sort()).toEqual(["lutsSupplementaires", "transitionsPlanScenes", "transitionsStyleMontage"]);
  });
});

/* ------------------------------------------------------------------ */
/* 3. Les planches rendues                                             */
/* ------------------------------------------------------------------ */

describe("BR-RACINE-V4-V1 · les planches rendues, aux deux formats", () => {
  for (const piece of PIECES) {
    for (const format of FORMATS) {
      it(`${piece.nom}-${format} : déterministe, avec sa marque`, () => {
        const m = rendre(piece.enveloppe, format, 40, piece.exemple);
        expect(m).toContain(piece.marque);
        expect(rendre(piece.enveloppe, format, 40, piece.exemple)).toBe(m);
        expect(m).not.toMatch(/<img|href=|url\(/);
      });
    }
  }
});

describe("BR-RACINE-V4-V1 · trait au feutre (X1-09)", () => {
  it("rien n'est tracé à la première image, les deux genres sont tracés ensuite", () => {
    expect(rendre("PlancheTraitFeutre", "9x16", 0, "exempleTraitFeutre")).not.toContain("data-trait-feutre");
    const m = rendre("PlancheTraitFeutre", "9x16", 74, "exempleTraitFeutre");
    for (const genre of ["entourage", "soulignement"]) expect(m).toContain(`data-trait-feutre="${genre}"`);
    expect((m.match(/ d="M [\d.]+ [\d.]+ L /g) ?? []).length).toBe(2);
    expect((m.match(/data-mot-feutre="/g) ?? []).length).toBe(2);
  });

  it("le mot témoin et la graine sont ceux de l'exemple ; le tracé avance avec l'image", () => {
    type Exemple = { mot: string; graine: number; traits: { genre: "entourage" | "soulignement"; zone: ZoneObjet; ton: TonObjet }[] };
    const exemple = exemples.exempleTraitFeutre!("9x16") as unknown as Exemple;
    const debut = rendre("PlancheTraitFeutre", "9x16", 20, "exempleTraitFeutre");
    const fin = rendre("PlancheTraitFeutre", "9x16", 60, "exempleTraitFeutre");
    expect(debut).toContain(exemple.mot);
    expect(debut).not.toBe(fin);
    // Les zones de l'exemple sont acceptées par la pièce : ni sur le visage, ni sur la bande des sous-titres.
    for (const trait of exemple.traits) {
      expect(verifierZone(trait.zone), trait.genre).toBe("ok");
      expect(traitFeutre({ genre: trait.genre, graine: exemple.graine, zone: trait.zone }), trait.genre).not.toBeNull();
      expect(debut).toContain(`left:${trait.zone.x}%`);
    }
    // Une autre graine change le tracé : le tremblé vient bien de la graine de la vidéo.
    const autre = rendre("PlancheTraitFeutre", "9x16", 60, "exempleTraitFeutre", { ...exemple, graine: exemple.graine + 1 });
    expect(autre).not.toBe(fin);
  });
});

describe("BR-RACINE-V4-V1 · barre de temps (X1-16)", () => {
  it("le rail et la barre du composant sont dessinés, avec les cinq repères et les cinq graduations", () => {
    const b = barreTemps({ image: 40, dureeImages: 75, zone: { haut: 8, droite: 10, bas: 15, gauche: 5 }, fond: "noir" });
    const m = rendre("PlancheBarreTemps", "9x16", 40, "exempleBarreTemps");
    expect(m).toContain(b.rail.couleur);
    expect(m).toContain(b.couleur);
    expect((m.match(/data-repere="/g) ?? []).length).toBe(5);
    const graduations = [...m.matchAll(/data-graduation="(\d+)"[^>]*style="([^"]*)"/g)].map((x) => ({
      part: Number(x[1]),
      left: nombre(x[2]!, /left:([\d.]+)px/),
      largeur: nombre(x[2]!, /width:([\d.]+)px/),
    }));
    expect(graduations.map((g) => g.part)).toEqual([0, 25, 50, 75, 100]);
    // Deux graduations ne se chevauchent jamais : c'est la géométrie en px du cadre qui le garantit.
    for (let i = 1; i < graduations.length; i++) expect(graduations[i]!.left).toBeGreaterThanOrEqual(graduations[i - 1]!.left + graduations[i - 1]!.largeur);
  });

  it("la progression écrite suit l'image, la barre avance", () => {
    const tot = rendre("PlancheBarreTemps", "9x16", 10, "exempleBarreTemps");
    const tard = rendre("PlancheBarreTemps", "16x9", 90, "exempleBarreTemps");
    expect(tot).toContain("progression 13 %");
    expect(tard).toContain("progression 90 %");
  });
});

describe("BR-RACINE-V4-V1 · zoom à travers un mot (X1-05)", () => {
  const MOT = { mot: "devis", tailleMotPx: 110, margePx: 48 };

  it("le mot est écrit, grossit, et la scène suivante s'ouvre par-dessus", () => {
    const debut = rendre("PlancheZoomMot", "9x16", 0, "exempleZoomMot");
    expect(debut).toContain(">devis<");
    expect(nombre(debut, /data-echelle-mot="([\d.]+)"/)).toBe(1);
    expect(nombre(debut, /data-ouverture="([\d.]+)"/)).toBe(0);
    const milieu = rendre("PlancheZoomMot", "9x16", 37, "exempleZoomMot");
    expect(nombre(milieu, /data-echelle-mot="([\d.]+)"/)).toBeGreaterThan(1);
    const fin = rendre("PlancheZoomMot", "9x16", 74, "exempleZoomMot");
    expect(nombre(fin, /data-ouverture="([\d.]+)"/)).toBe(1);
    expect(fin).toContain("la suite");
  });

  it("tant que le mot est visible, il tient ENTIER dans le cadre (largeur − 2 marges)", () => {
    const largeurMot = [...MOT.mot].length * MOT.tailleMotPx * 0.62;
    let precedente = 0;
    for (let image = 0; image < 75; image++) {
      const m = rendre("PlancheZoomMot", "9x16", image, "exempleZoomMot");
      const echelle = nombre(m, /data-echelle-mot="([\d.]+)"/);
      const ouverture = nombre(m, /data-ouverture="([\d.]+)"/);
      if (ouverture < 1) expect(largeurMot * echelle, `image ${image}`).toBeLessThanOrEqual(CADRES["9x16"].width - 2 * MOT.margePx + 1e-6);
      expect(echelle, `image ${image}`).toBeGreaterThanOrEqual(precedente);
      precedente = echelle;
    }
  });

  it("un visage dans l'une des deux scènes : la pièce refuse, la composition ne dessine rien", () => {
    const exemple = exemples.exempleZoomMot!("9x16") as unknown as { visages: { visageAvant: boolean; visageApres: boolean } };
    expect(rendre("PlancheZoomMot", "9x16", 37, "exempleZoomMot", { ...exemple, visages: { visageAvant: true, visageApres: false } })).toBe("");
    expect(rendre("PlancheZoomMot", "9x16", 37, "exempleZoomMot", { ...exemple, visages: { visageAvant: false, visageApres: true } })).toBe("");
  });
});

describe("BR-RACINE-V4-V1 · étape numérotée sur décor flouté (etape-fond-flou)", () => {
  it("le décor est net avant la fenêtre, flouté et assombri pendant, net après", () => {
    const avant = rendre("PlancheEtapeFondFlou", "9x16", 0, "exempleEtapeFondFlou");
    expect(avant).toContain("filter:blur(0px)");
    expect(avant).toContain('data-voile-etape="0"');
    const pendant = rendre("PlancheEtapeFondFlou", "9x16", 30, "exempleEtapeFondFlou");
    expect(pendant).toContain("filter:blur(12px)");
    expect(pendant).toContain('data-voile-etape="0.35"');
    const apres = rendre("PlancheEtapeFondFlou", "9x16", 74, "exempleEtapeFondFlou");
    expect(apres).toContain("filter:blur(0px)");
    expect(apres).toContain('data-voile-etape="0"');
  });

  it("« Étape N » monte et la pastille de contexte tient toute la composition", () => {
    const avant = rendre("PlancheEtapeFondFlou", "9x16", 0, "exempleEtapeFondFlou");
    expect(avant).toContain(">Étape 1<");
    expect(nombre(avant, /data-opacite-etape="([\d.]+)"/)).toBe(0);
    const pendant = rendre("PlancheEtapeFondFlou", "9x16", 30, "exempleEtapeFondFlou");
    expect(nombre(pendant, /data-opacite-etape="([\d.]+)"/)).toBe(1);
    expect(pendant).toContain("· le décor recule");
    expect(pendant).toContain(">Réglages<");
    // La montée : l'étape descend de sa position de départ vers sa position finale.
    const haut = nombre(avant, /data-opacite-etape="[\d.]+" style="[^"]*top:([\d.]+)%/);
    const bas = nombre(pendant, /data-opacite-etape="[\d.]+" style="[^"]*top:([\d.]+)%/);
    expect(bas).toBeLessThan(haut);
  });
});
