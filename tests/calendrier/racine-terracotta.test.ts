/**
 * Accent du calendrier en terracotta (jamais bleu) : la racine est posée par calendrier/layout.tsx,
 * ses jetons tiennent les contrastes (clair et sombre), et tout composant converti aux classes accent
 * n'est rendu qu'à l'intérieur de cette racine (pas de portail, pas d'usage hors calendrier).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RACINE = join(__dirname, "../..");
const lire = (p: string) => readFileSync(join(RACINE, p), "utf-8");
const GLOBAL = lire("src/app/globals.css");
const CSS = lire("src/components/calendrier/racine-terracotta.css");
const LAYOUT = lire("src/app/(studio)/calendrier/layout.tsx");

const HEX = (v: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) as [number, number, number];
function jeton(bloc: string, nom: string): string {
  const m = new RegExp(`--${nom}:\\s*([^;]+);`).exec(bloc);
  expect(m, `--${nom}`).not.toBeNull();
  return m![1]!.trim();
}
function bloc(sel: string, src: string): string {
  const i = src.indexOf(`${sel} {`);
  expect(i, sel).toBeGreaterThanOrEqual(0);
  return src.slice(i, src.indexOf("}", i));
}
/** Résout var(--x) dans le bloc de la zone (:root ou .theme-sombre) du fichier global, en hex ou rgb(a) → [r,g,b,a]. */
function couleur(valeur: string, zone: string): [number, number, number, number] {
  const ref = /^var\(--([a-z-]+)\)$/.exec(valeur);
  if (ref) return couleur(jeton(zone, ref[1]!), zone);
  if (valeur.startsWith("#")) return [...HEX(valeur), 1];
  const m = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/.exec(valeur);
  expect(m, valeur).not.toBeNull();
  return [+m![1]!, +m![2]!, +m![3]!, m![4] ? +m![4] : 1];
}
const sur = (f: [number, number, number, number], fond: [number, number, number, number]): [number, number, number, number] =>
  [0, 1, 2].map((i) => f[i]! * f[3] + fond[i]! * (1 - f[3])).concat(1) as [number, number, number, number];
function lum([r, g, b]: number[]): number {
  const c = [r!, g!, b!].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

const ZONES: Array<[string, string, string]> = [
  ["clair", bloc(":root", GLOBAL), bloc(".calendrier-accent", CSS)],
  ["sombre", bloc(".theme-sombre", GLOBAL), bloc(".theme-sombre .calendrier-accent,\n.calendrier-accent.theme-sombre", CSS)],
];

describe("accent du calendrier : terracotta, contrastes ≥ 4,5:1", () => {
  it.each(ZONES)("%s", (_nom, global, cal) => {
    const accent = couleur(jeton(cal, "accent"), global);
    const doux = couleur(jeton(cal, "accent-doux"), global);
    const surAccent = couleur(jeton(cal, "sur-accent"), global);
    // jamais bleu : la composante rouge domine
    expect(accent[0]).toBeGreaterThan(accent[2]);
    for (const f of ["fond", "surface-1", "surface-2"]) {
      const fond = couleur(jeton(global, f), global);
      expect(ratio(accent, fond), `accent / ${f}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(accent, sur(doux, fond)), `accent / accent-doux sur ${f}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(ratio(surAccent, accent), "sur-accent / accent").toBeGreaterThanOrEqual(4.5);
  });
});

describe("accent du calendrier : la racine enveloppe tout", () => {
  it("le layout du calendrier importe la feuille et pose la racine autour des enfants", () => {
    expect(LAYOUT).toContain('import "@/components/calendrier/racine-terracotta.css"');
    expect(LAYOUT).toMatch(/<div className="calendrier-accent">\{children\}<\/div>/);
  });
  it("la racine ne change pas la mise en page", () => {
    expect(bloc(".calendrier-accent", CSS)).toContain("display: contents");
  });
});

const CLASSE_ACCENT = /(?<![\w-])(?:[a-z0-9[\]:_-]+:)?(?:bg|text|border|outline|ring)-(?:accent|accent-doux|sur-accent)(?![\w-])/;
function fichiers(d: string, s: string[] = []): string[] {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) fichiers(p, s);
    else if (/\.tsx?$/.test(n)) s.push(p);
  }
  return s;
}
const DANS_CALENDRIER = (p: string) => p.includes("/src/components/calendrier/") || p.includes("/src/app/(studio)/calendrier/");

describe("accent du calendrier : chaque composant converti est sous la racine", () => {
  const tous = fichiers(join(RACINE, "src"));
  const convertis = ["ProposerTexte", "ApercuFichiers", "DepotMedia", "ChoixReseauxImport"].map((n) => join(RACINE, `src/components/calendrier/${n}.tsx`));

  /** Graphe des imports résolus (alias @/ et chemins relatifs), construit une fois. */
  const existe = (base: string) => [".tsx", ".ts", "/index.tsx", "/index.ts"].map((e) => base + e).find((c) => tous.includes(c));
  const importeursDe = new Map<string, string[]>();
  for (const f of tous) {
    for (const m of readFileSync(f, "utf-8").matchAll(/from\s+["']((?:@\/|\.\.?\/)[^"']+)["']/g)) {
      const spec = m[1]!;
      const base = spec.startsWith("@/") ? join(RACINE, "src", spec.slice(2)) : join(f, "..", spec);
      const cible = existe(base);
      if (cible) importeursDe.set(cible, [...(importeursDe.get(cible) ?? []), f]);
    }
  }
  /** Importeurs (transitifs) d'un composant : tous doivent être dans le calendrier. */
  function importeurs(cible: string, vus = new Set<string>()): Set<string> {
    for (const f of importeursDe.get(cible) ?? []) {
      if (vus.has(f)) continue;
      vus.add(f);
      importeurs(f, vus);
    }
    return vus;
  }

  it.each(convertis)("%s : classes accent, importeurs tous dans le calendrier, aucun portail", (f) => {
    const src = readFileSync(f, "utf-8");
    expect(src).toMatch(CLASSE_ACCENT);
    expect(src, "pas de portail hors de la racine").not.toMatch(/createPortal/);
    const hors = [...importeurs(f)].filter((p) => !DANS_CALENDRIER(p));
    expect(hors, "importeurs hors du calendrier").toEqual([]);
  });

  it("les portails du calendrier sont des <dialog> natifs (restent dans l'arbre, donc sous la racine)", () => {
    const portails = tous.filter((p) => DANS_CALENDRIER(p) && /createPortal/.test(readFileSync(p, "utf-8")));
    expect(portails).toEqual([]);
  });
});
