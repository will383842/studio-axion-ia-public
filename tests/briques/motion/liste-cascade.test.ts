/** Fiche 20 — liste qui se construit et liste en cascade : pièce pure non inscrite, disposition 9:16 / 16:9. */
import { OBJET_LISTE_CASCADE } from "../../../src/briques/motion/petits-objets/liste-cascade";
import { BRIQUES_OBJETS, OBJETS_PLAN_SCENES } from "../../../src/briques/plan-scenes/briques/objets-inscrits";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  DECALAGE_CASCADE,
  EXEMPLES_LISTE_CASCADE,
  LIGNES_MAX,
  LIGNES_MIN,
  OBJET_LISTE_CASCADE as DEF,
  dispositionListe,
  instantsLignes,
  type ParametresListeCascade,
  type ToileListe,
} from "../../../src/briques/motion/petits-objets/liste-cascade";
import { SURFACE_MAX, verifierDefinition, type TonObjet } from "../../../src/briques/motion/petits-objets/contrat";
import { couleurDuTon } from "../../../src/briques/motion/petits-objets/tons";
import { couleursSur, type FondAxion } from "../../../src/briques/jetons-motion";

const FPS = 25;
/** Durée courte : 2 s. */
const COURT = 50;
/** Durée longue : 4 s. */
const LONG = 100;
const PORTRAIT: ToileListe = { largeur: 1080, hauteur: 1920 };
const PAYSAGE: ToileListe = { largeur: 1920, hauteur: 1080 };
const FONDS: FondAxion[] = ["ivoire", "noir"];
const TONS: TonObjet[] = ["neutre", "accent", "valide", "erreur"];
const P: ParametresListeCascade = { lignes: ["Premier point", "Deuxième point", "Troisième point"], mode: "construite", choisie: 1 };
const FICHIER = join(__dirname, "..", "..", "..", "src", "briques", "motion", "petits-objets", "liste-cascade.tsx");
const SRC = join(__dirname, "..", "..", "..", "src");
const f = (n: number): string => n.toFixed(1);

function rendre(p: ParametresListeCascade, image: number, o: { duree?: number; fond?: FondAxion; ton?: TonObjet } = {}): string {
  return renderToStaticMarkup(
    DEF.Rendu({ image, fps: FPS, dureeImages: o.duree ?? COURT, fond: o.fond ?? "ivoire", parametres: p, ton: o.ton ?? "neutre", graine: 7 }),
  );
}

interface LigneRendue {
  indice: number;
  entree: number;
  colonne: number;
  hauteur: number;
  opacite: number;
  transforme: string | null;
}

/** Lit les groupes `data-ligne` du rendu, dans l'ordre du document. */
function lignesRendues(markup: string): LigneRendue[] {
  return [...markup.matchAll(/<g data-ligne="(\d+)"([^>]*)>/g)].map(([, indice, attrs]) => {
    const lire = (nom: string) => new RegExp(`${nom}="([^"]*)"`).exec(attrs ?? "")?.[1];
    return {
      indice: Number(indice),
      entree: Number(lire("data-entree")),
      colonne: Number(lire("data-colonne")),
      hauteur: Number(lire("data-h")),
      opacite: Number(lire("opacity")),
      transforme: lire("transform") ?? null,
    };
  });
}

const coche = (markup: string): number | null => {
  const m = /<g data-coche="\d+"><path [^>]*stroke-dashoffset="([^"]+)"/.exec(markup);
  return m ? Number(m[1]) : null;
};

describe("fiche 20 contrat", () => {
  it("verifierDefinition ok et champs de la fiche", () => {
    expect(verifierDefinition(DEF)).toBe("ok");
    expect(DEF.id).toBe("objet-liste-cascade");
    expect(DEF.famille).toBe("etiquette");
    expect(DEF.capacite).toBe("objet.cartes");
    expect(DEF.donnees).toBe("mots-dits");
    expect(DEF.dureeSec).toEqual({ min: 1, max: 4 });
    expect(LIGNES_MIN).toBe(2);
    expect(LIGNES_MAX).toBe(5);
  });

  it("valider ne lève jamais et refuse les mauvaises entrées", () => {
    const mauvais: unknown[] = [
      undefined,
      null,
      {},
      42,
      "un deux trois",
      { lignes: ["a"], mode: "construite" },
      { lignes: ["a", "b", "c", "d", "e", "f"], mode: "construite" },
      { lignes: ["a", "b"], mode: "autre" },
      { lignes: ["a", "b"], mode: "construite", choisie: 2 },
      { lignes: ["a", "b"], mode: "construite", choisie: -1 },
      { lignes: ["a", "b"], mode: "construite", choisie: 0.5 },
      { lignes: ["a", "b"], mode: "construite", instantsMs: [0] },
      { lignes: ["a", "b"], mode: "construite", instantsMs: [0, 100, 200] },
      { lignes: ["a", "b"], mode: "construite", instantsMs: [0, -1] },
      { lignes: ["a", "b"], mode: "construite", instantsMs: [0, NaN] },
      { lignes: ["a", "b"], mode: "construite", instantsMs: [200, 100] },
      { lignes: ["a", 3], mode: "construite" },
    ];
    for (const m of mauvais) expect(DEF.valider(m)).toBeNull();
    expect(DEF.valider(P)).toEqual(P);
  });

  it("2 à 5 lignes, chacune de 4 mots au plus", () => {
    for (let n = LIGNES_MIN; n <= LIGNES_MAX; n++) {
      const lignes = Array.from({ length: n }, (_, i) => `Ligne ${i + 1}`);
      expect(DEF.valider({ lignes, mode: "construite" })).not.toBeNull();
    }
    expect(DEF.valider({ lignes: ["un deux trois quatre", "Deux"], mode: "construite" })).not.toBeNull();
    expect(DEF.valider({ lignes: ["un deux trois quatre cinq", "Deux"], mode: "construite" })).toBeNull();
    expect(DEF.valider({ lignes: ["", "Deux"], mode: "construite" })).toBeNull();
    expect(DEF.valider({ lignes: ["   ", "Deux"], mode: "construite" })).toBeNull();
  });

  it("la limite de 4 mots et le refus du vide valent pour chaque ligne", () => {
    const cinq = "un deux trois quatre cinq";
    expect(DEF.valider({ lignes: ["Premier", cinq], mode: "construite" })).toBeNull();
    expect(DEF.valider({ lignes: ["Premier", "Deux", cinq], mode: "construite" })).toBeNull();
    expect(DEF.valider({ lignes: ["Premier", "", "Trois"], mode: "construite" })).toBeNull();
    expect(DEF.valider({ lignes: ["Premier", "Deux", "   "], mode: "construite" })).toBeNull();
    expect(DEF.valider({ lignes: ["un deux trois quatre", "quatre trois deux un", "a b c d"], mode: "construite" })).not.toBeNull();
  });

  it("choisie : 0 et n-1 acceptés, hors bornes refusés", () => {
    const lignes = ["Un", "Deux", "Trois"];
    expect(DEF.valider({ lignes, mode: "construite", choisie: 0 })).toEqual({ lignes, mode: "construite", choisie: 0 });
    expect(DEF.valider({ lignes, mode: "construite", choisie: 2 })).toEqual({ lignes, mode: "construite", choisie: 2 });
    expect(DEF.valider({ lignes, mode: "construite", choisie: -1 })).toBeNull();
    expect(DEF.valider({ lignes, mode: "construite", choisie: 3 })).toBeNull();
  });

  it("instants égaux acceptés : l'ordre demandé est non décroissant", () => {
    const p: ParametresListeCascade = { lignes: ["Un", "Deux"], mode: "construite", instantsMs: [100, 100] };
    expect(DEF.valider(p)).not.toBeNull();
    expect(instantsLignes(p, COURT, FPS)).toEqual([3, 3]);
    expect(DEF.valider({ lignes: ["Un", "Deux", "Trois"], mode: "construite", instantsMs: [0, 0, 0] })).not.toBeNull();
  });

  it("exemples de planche valides", () => {
    for (const e of EXEMPLES_LISTE_CASCADE) expect(DEF.valider(e)).not.toBeNull();
  });
});

describe("fiche 20 ordre d'entrée", () => {
  it("chaque ligne entre à l'instant du mot qui la dit", () => {
    const p: ParametresListeCascade = { lignes: ["Un", "Deux", "Trois"], mode: "construite", instantsMs: [0, 400, 900] };
    expect(instantsLignes(p, COURT, FPS)).toEqual([0, 10, 23]);
    const debut = lignesRendues(rendre(p, 5));
    expect(debut.map((l) => l.entree)).toEqual([0, 10, 23]);
    expect(debut[0]!.opacite).toBeGreaterThan(0);
    expect(debut[1]!.opacite).toBe(0);
    expect(debut[2]!.opacite).toBe(0);
    const milieu = lignesRendues(rendre(p, 12));
    expect(milieu[0]!.opacite).toBe(1);
    expect(milieu[1]!.opacite).toBeGreaterThan(0);
    expect(milieu[2]!.opacite).toBe(0);
    expect(lignesRendues(rendre(p, 40)).every((l) => l.opacite === 1)).toBe(true);
  });

  it("les instants de mots commandent aussi en cascade", () => {
    const p: ParametresListeCascade = { lignes: ["Un", "Deux", "Trois"], mode: "cascade", instantsMs: [0, 400, 900] };
    expect(instantsLignes(p, COURT, FPS)).toEqual([0, 10, 23]);
  });

  it("cascade sans instants : descente décalée de 3 images par ligne", () => {
    const p: ParametresListeCascade = { lignes: ["Un", "Deux", "Trois"], mode: "cascade" };
    expect(DECALAGE_CASCADE).toBe(3);
    expect(instantsLignes(p, COURT, FPS)).toEqual([0, 3, 6]);
    const debut = lignesRendues(rendre(p, 0));
    expect(debut[0]!.opacite).toBe(0);
    // La descente vaut 0,8 fois la hauteur de la boîte à l'instant d'entrée (tracé à 0).
    expect(debut[0]!.hauteur).toBeGreaterThan(0);
    expect(debut[0]!.transforme).toBe(`translate(0 -${f(debut[0]!.hauteur * 0.8)})`);
    expect(debut[0]!.transforme).toMatch(/translate\(0 -/);
    const trois = lignesRendues(rendre(p, 3));
    expect(trois[0]!.opacite).toBeGreaterThan(0);
    expect(trois[1]!.opacite).toBe(0);
    const fin = lignesRendues(rendre(p, 20));
    expect(fin.every((l) => l.opacite === 1)).toBe(true);
    expect(fin[0]!.transforme).toBe("translate(0 0.0)");
  });

  it("sans instants, construite répartit également avant la sortie", () => {
    const p: ParametresListeCascade = { lignes: ["Un", "Deux", "Trois", "Quatre"], mode: "construite" };
    // fenêtre = 100 - 6 (sortie) - 11 (entrée) = 83 ; écart = 20,75 image.
    expect(instantsLignes(p, LONG, FPS)).toEqual([0, 21, 42, 62]);
    // fenêtre = 50 - 6 - 11 = 33 ; écart = 8,25 image.
    expect(instantsLignes(p, COURT, FPS)).toEqual([0, 8, 17, 25]);
  });
});

describe("fiche 20 disposition 9:16 et 16:9", () => {
  it("une colonne en 9:16 ; deux colonnes en 16:9 dès 4 lignes", () => {
    for (const n of [2, 3, 4, 5]) expect(dispositionListe(n, PORTRAIT).colonnes).toBe(1);
    for (const n of [2, 3]) expect(dispositionListe(n, PAYSAGE).colonnes).toBe(1);
    for (const n of [4, 5]) expect(dispositionListe(n, PAYSAGE).colonnes).toBe(2);
  });

  it("tolérance 16:9 à 2 % et toile vide", () => {
    // 1790 / 1000 = 1,79, à 0,0122 de 16/9 : dans la tolérance.
    expect(dispositionListe(4, { largeur: 1790, hauteur: 1000 }).colonnes).toBe(2);
    // 1850 / 1000 = 1,85, à 0,0722 de 16/9 : hors tolérance.
    expect(dispositionListe(4, { largeur: 1850, hauteur: 1000 }).colonnes).toBe(1);
    expect(dispositionListe(4, { largeur: 0, hauteur: 0 }).colonnes).toBe(1);
    expect(dispositionListe(4, { largeur: 1920, hauteur: 1080 }).colonnes).toBe(2);
    expect(dispositionListe(4, { largeur: 1080, hauteur: 1920 }).colonnes).toBe(1);
  });

  it("borne n : 0, négatif et NaN vides, 6 ramené à 5", () => {
    const zero = dispositionListe(0, PAYSAGE);
    expect(zero.colonnes).toBe(1);
    expect(zero.boites).toEqual([]);
    expect(zero.cadre.hauteur).toBe(0);
    expect(zero.ligneHauteur).toBe(0);
    expect(zero.surface).toBe(0);
    expect(dispositionListe(-3, PAYSAGE).boites).toEqual([]);
    expect(dispositionListe(Number.NaN, PAYSAGE).boites).toEqual([]);
    expect(dispositionListe(Number.POSITIVE_INFINITY, PAYSAGE).boites).toEqual([]);
    expect(dispositionListe(6, PAYSAGE).boites).toHaveLength(LIGNES_MAX);
    expect(dispositionListe(6, PAYSAGE).colonnes).toBe(2);
    expect(dispositionListe(2.9, PAYSAGE).boites).toHaveLength(2);
  });

  it("les boîtes restent dans la toile et suivent l'ordre des lignes", () => {
    for (const n of [2, 3, 4, 5])
      for (const toile of [PORTRAIT, PAYSAGE]) {
        const d = dispositionListe(n, toile);
        expect(d.boites).toHaveLength(n);
        for (const b of d.boites) {
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.y).toBeGreaterThanOrEqual(0);
          expect(b.x + b.largeur).toBeLessThanOrEqual(1);
          expect(b.y + b.hauteur).toBeLessThanOrEqual(1);
        }
        if (d.colonnes === 1) {
          for (let i = 1; i < n; i++) expect(d.boites[i]!.y).toBeGreaterThan(d.boites[i - 1]!.y);
        } else {
          const parColonne = Math.ceil(n / 2);
          for (let i = 0; i < n - 1; i++) {
            const a = d.boites[i]!;
            const b = d.boites[i + 1]!;
            if (Math.floor(i / parColonne) === Math.floor((i + 1) / parColonne)) {
              expect(b.y).toBeGreaterThan(a.y);
            } else {
              expect(b.x).toBeGreaterThan(a.x);
              expect(b.y).toBe(d.boites[0]!.y);
            }
          }
        }
      }
  });

  it("surface du cadre : ≤ 0,6 et valeurs exactes", () => {
    for (const n of [2, 3, 4, 5])
      for (const toile of [PORTRAIT, PAYSAGE]) expect(dispositionListe(n, toile).surface).toBeLessThanOrEqual(SURFACE_MAX);
    // Cinq lignes en une colonne : 0,76 × 0,72 = 0,5472.
    expect(dispositionListe(5, PORTRAIT).surface).toBeCloseTo(0.5472, 10);
    // Cinq lignes en deux colonnes : 0,76 × 0,60 = 0,456.
    expect(dispositionListe(5, PAYSAGE).surface).toBeCloseTo(0.456, 10);
    expect(dispositionListe(5, PORTRAIT).surface).toBeGreaterThan(0);
    expect(dispositionListe(5, PAYSAGE).surface).toBeGreaterThan(0);
    expect(dispositionListe(0, PAYSAGE).surface).toBe(0);
  });
});

describe("fiche 20 rendu", () => {
  it("déterministe, une ligne par entrée, durées courte et longue", () => {
    for (const duree of [COURT, LONG]) {
      const m = rendre(P, 30, { duree });
      expect(m).toBe(rendre(P, 30, { duree }));
      expect(lignesRendues(m)).toHaveLength(P.lignes.length);
      expect(m).toContain('data-mode="construite"');
      expect(m).toContain('data-colonnes="1"');
      expect(m).toMatch(/data-surface="0\.\d+"/);
    }
  });

  it("affiche chaque libellé, une fois, avec un <text> par ligne", () => {
    for (const image of [0, 30, COURT - 1]) {
      const m = rendre(P, image);
      expect((m.match(/<text[\s>]/g) ?? [])).toHaveLength(P.lignes.length);
      for (const libelle of P.lignes) expect(m.split(libelle)).toHaveLength(2);
    }
  });

  it("deux colonnes en 16:9 dès 4 lignes, chaque ligne dans la bonne colonne", () => {
    const quatre: ParametresListeCascade = { lignes: ["Un", "Deux", "Trois", "Quatre"], mode: "construite" };
    const m4 = rendre(quatre, 30);
    expect(m4).toContain('data-colonnes="2"');
    expect(lignesRendues(m4).map((l) => l.colonne)).toEqual([0, 0, 1, 1]);
    const cinq: ParametresListeCascade = { lignes: ["Un", "Deux", "Trois", "Quatre", "Cinq"], mode: "construite" };
    const m5 = rendre(cinq, 30);
    expect(m5).toContain('data-colonnes="2"');
    expect(lignesRendues(m5).map((l) => l.colonne)).toEqual([0, 0, 0, 1, 1]);
    const trois: ParametresListeCascade = { lignes: ["Un", "Deux", "Trois"], mode: "construite" };
    expect(lignesRendues(rendre(trois, 30)).map((l) => l.colonne)).toEqual([0, 0, 0]);
  });

  it("sortie en 6 images exactement", () => {
    const sous = Array.from({ length: COURT }, (_, i) => i).filter((i) => i > 20 && !/<g opacity="1">/.test(rendre(P, i)));
    expect(sous).toEqual([44, 45, 46, 47, 48, 49]);
  });

  it("la ligne choisie se coche à la fin, en construite seulement", () => {
    const debutCoche = Math.max(0, COURT - 6 - 11);
    expect(coche(rendre(P, 10))).toBe(1);
    expect(coche(rendre(P, debutCoche + 11))).toBe(0);
    const fin = rendre(P, debutCoche + 11);
    expect(fin).toMatch(/<g data-coche="1">/);
    expect(fin).not.toMatch(/<g data-coche="0">/);
    const cascade: ParametresListeCascade = { lignes: ["Un", "Deux"], mode: "cascade", choisie: 0 };
    expect(rendre(cascade, 30)).not.toMatch(/data-coche/);
  });

  it("couleurs de la charte, Manrope, aucun filtre ni masque", () => {
    for (const fond of FONDS) for (const ton of TONS) {
      const m = rendre(P, 30, { fond, ton });
      const permis = [...TONS.map((t) => couleurDuTon(t, fond)), couleursSur(fond).texte];
      for (const c of m.matchAll(/(?:stroke|fill)="([^"]+)"/g)) if (c[1] !== "none") expect(permis).toContain(c[1]);
      expect(m).not.toMatch(/filter|mask|drop-shadow/i);
      expect(m).toContain("Axion Manrope");
    }
  });
});

describe("fiche 20 garde statique", () => {
  const texte = readFileSync(FICHIER, "utf8");
  const MOTIFS: [string, RegExp][] = [
    ["@/", /@\//],
    ["zod", /\bzod\b/],
    ["Math.random", /Math\.random/],
    ["Date.now", /Date\.now/],
    ["new Date", /new\s+Date\b/],
    ["performance.now", /performance\.now/],
    ["fetch", /\bfetch\s*\(/],
    ["XMLHttpRequest", /XMLHttpRequest/],
    ["setTimeout", /setTimeout/],
    ["setInterval", /setInterval/],
    ["remotion", /remotion/],
    ["moteurs/", /from\s+["'][^"']*moteurs\//],
    ["-v4", /from\s+["'][^"']*-v4/],
    ["VideoAnimeeV4", /VideoAnimeeV4/],
    ["briques-v4", /briques-v4/],
    ["faits-script", /faits-script/],
    ["droits", /from\s+["'][^"']*\/droits/],
    ["bibliotheque-video", /bibliotheque-video/],
    ["domaine", /src\/domaine|from\s+["'][^"']*\/domaine\//],
    ["services", /from\s+["'][^"']*\/services\//],
  ];
  it("aucun import ni appel interdit", () => {
    expect(MOTIFS.filter(([, re]) => re.test(texte)).map(([n]) => n)).toEqual([]);
    expect(texte).not.toMatch(/cubic-bezier|Easing\.bezier|damping|stiffness/);
  });
  it("inscrit au plan de scènes (BR-OBJETS-a) hors catalogue du plan ; aucun autre index ni registre ne le nomme", () => {
    const catalogues = [
      join(SRC, "briques", "motion", "petits-objets", "index.ts"),
      join(SRC, "briques", "plan-scenes-objets", "index.ts"),
      join(SRC, "briques", "plan-scenes-objets", "registre.ts"),
      join(SRC, "briques", "plan-scenes-objets", "regles.ts"),
      join(SRC, "briques", "plan-scenes", "toiles.ts"),
    ];
    for (const chemin of catalogues) expect(readFileSync(chemin, "utf8")).not.toMatch(/liste-cascade|OBJET_LISTE_CASCADE/);
    // Au registre du rendu, mais absente du catalogue du plan : Claude ne peut pas la demander.
    expect(OBJETS_PLAN_SCENES.map((o) => o.id)).toContain(OBJET_LISTE_CASCADE.id);
    expect(Object.keys(BRIQUES_OBJETS)).not.toContain(OBJET_LISTE_CASCADE.id);
  });
});
