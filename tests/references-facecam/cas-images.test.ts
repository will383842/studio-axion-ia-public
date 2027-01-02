/**
 * D-26 : le jeu d'essai des images (personnage dessiné, textes inventés) et la comparaison avant / après.
 * Aucune image, aucune vidéo, aucun rendu ici : tout est calculé sur des données fabriquées.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { visageDuPlan } from "@/briques/formats-facecam/cadrage";
import type { PlanCamera } from "@/briques/realisation";
import { controlerFormat } from "@/briques/formats-facecam/controle";
import { mesurer } from "@/moteurs/montage-facecam/mesures-relecture";
import type { ElementRelu } from "@/moteurs/montage-facecam/relecture-deux-passes";
import { CAS, DEFAUTS_SEMES, dessinDeDefaut, pisteDessinee, TEXTES, VISAGES } from "../../outils/references-facecam/cas-images.mjs";
import { comparerCas, nonAcceptes, SEUIL_BANDE, SEUIL_IMAGE } from "../../outils/references-facecam/comparer-images.mjs";

const RACINE = resolve(__dirname, "../..");
const L = 540;
const H = 960;

/** Image unie avec un « mot » plein de 100 × 50 px (demi-taille : 200 × 100 px pleine taille). */
function image(xMot = 220, yMot = 600, largeur = L, hauteur = H) {
  const rgba = new Uint8Array(largeur * hauteur * 4).fill(128);
  for (let y = yMot; y < yMot + 50; y++) for (let x = xMot; x < xMot + 100; x++) rgba.set([255, 255, 255, 255], (y * largeur + x) * 4);
  return { largeur, hauteur, rgba };
}
const BANDE = { haut: 560, bas: 680 };

describe("comparaison des images", () => {
  it("deux images égales : rien", () => {
    expect(comparerCas(image(), image(), BANDE)).toEqual({ partImage: 0, partBande: 0, change: false });
  });

  it("un mot court déplacé de 20 px : changé, par le seuil de la bande", () => {
    const r = comparerCas(image(), image(230), BANDE); // 10 px à demi-taille
    expect(r.partImage).toBeLessThan(SEUIL_IMAGE);
    expect(r.partBande).toBeGreaterThan(SEUIL_BANDE);
    expect(r.change).toBe(true);
  });

  it("tailles différentes : changé", () => {
    expect(comparerCas(image(), image(220, 600, L, H - 2), BANDE).change).toBe(true);
  });

  it("image absente d'un côté : changé, jamais « identique »", () => {
    for (const [a, b] of [[image(), null], [null, image()], [null, null]] as const) expect(comparerCas(a, b, BANDE).change).toBe(true);
  });

  it("une acceptation ne vaut que pour la même image, la même empreinte et avec une raison", () => {
    const changes = [{ cas: "a", image: 3, empreinteApres: "bbb" }];
    const ligne = { cas: "a", image: 3, empreinteApres: "bbb", raison: "ligne remontée exprès" };
    expect(nonAcceptes(changes, [ligne])).toEqual([]);
    for (const autre of [{ empreinteApres: "aaa" }, { raison: "" }, { raison: "   " }, { image: 4 }, { cas: "b" }]) expect(nonAcceptes(changes, [{ ...ligne, ...autre }])).toEqual(changes);
  });
});

describe("le jeu d'essai", () => {
  it("trois textes de 30, 60 et 90 s : mots croissants, sans recouvrement, avec les cas difficiles", () => {
    for (const [nom, duree] of [["court", 30], ["moyen", 60], ["long", 90]] as const) {
      const mots = TEXTES[nom];
      let fin = 0;
      for (const m of mots) {
        expect(m.debut, `${nom} ${m.texte}`).toBeGreaterThanOrEqual(fin);
        expect(m.fin).toBeGreaterThan(m.debut);
        fin = m.fin;
      }
      expect(fin).toBeLessThanOrEqual(duree);
      expect(fin).toBeGreaterThan(duree - 6);
      const textes = mots.map((m) => m.texte);
      expect(textes).toContain("12 000 km");
      expect(textes).toContain("Axion-IA");
      expect(textes.some((t) => t.replace(/[^\p{L}]/gu, "").length === 14)).toBe(true);
    }
  });

  it("identifiants uniques, tous les formats, 12 images par texte en 9:16 et 3 ailleurs, cas particuliers à 2", () => {
    expect(new Set(CAS.map((c) => c.id)).size).toBe(CAS.length);
    const base = (ratio: string, texte: string) => CAS.find((c) => c.id === `${texte}-${ratio.replace(":", "x")}`)!;
    for (const texte of ["court", "moyen", "long"]) {
      expect(base("9:16", texte).images).toHaveLength(12);
      for (const r of ["4:5", "1:1", "16:9"]) expect(base(r, texte).images).toHaveLength(3);
    }
    const particuliers = CAS.filter((c) => !/^(court|moyen|long)-/.test(c.id));
    expect(particuliers.map((c) => c.id).sort()).toEqual(["fond-blanc", "fond-sombre", "gros-visage", "plan-130", "carte-haute", "visage-absent", "visage-bas"].sort());
    for (const c of particuliers) expect([c.ratio, c.images.length]).toEqual(["9:16", 2]);
    for (const c of CAS) for (const i of c.images) expect(i).toBeLessThan(TEXTES[c.texte][TEXTES[c.texte].length - 1].fin * 25);
  });

  it("le menton dessiné est celui que le studio relit dans la piste (à 1 px près)", () => {
    for (const [nom, v] of Object.entries(VISAGES)) {
      const piste = pisteDessinee(v, 10);
      if (nom === "absent") {
        expect(piste).toBeNull();
        continue;
      }
      const plan = { priseDebutSec: 2, priseFinSec: 6 } as PlanCamera;
      const lu = visageDuPlan(plan, { largeur: piste!.largeurSource, hauteur: piste!.hauteurSource }, piste);
      const menton = (lu.yeuxY + 0.58 * lu.boite[3]) * piste!.hauteurSource;
      expect(Math.abs(menton - (v.yeux + 0.58 * v.hauteur) * piste!.hauteurSource), nom).toBeLessThanOrEqual(1);
      expect(Math.abs((lu.boite[1] + lu.boite[3]) * piste!.hauteurSource - menton), nom).toBeLessThanOrEqual(1);
    }
  });
});

describe("le contrôle reste lancé et sans image rangée", () => {
  it("aucune photo, image ni vidéo dans les dossiers du jeu d'essai", () => {
    for (const dossier of ["outils/references-facecam", "tests/references-facecam"]) {
      for (const f of readdirSync(join(RACINE, dossier), { recursive: true }) as string[]) expect(f, dossier).not.toMatch(/\.(png|jpe?g|webp|gif|avif|heic|mp4|mov|webm|mkv|wav|mp3|m4a)$/i);
    }
  });

  it("le workflow se lance sur toute demande vers master : aucun filtre de chemins, aucun secret", () => {
    const w = readFileSync(join(RACINE, ".github/workflows/images-facecam.yml"), "utf8");
    expect(w).toMatch(/pull_request:\s*\n\s*branches: \[master\]/);
    expect(w).not.toMatch(/^\s*paths(-ignore)?:\s*$|paths(-ignore)?:\s*\[/m);
    expect(w).not.toContain("secrets.");
    expect(w).toMatch(/permissions:\s*\n\s*contents: read\s*\n/);
    expect(w).toContain("studio-rendu/compositions/(commune|sous-titres)/");
  });
});

describe("D-15 · étape 6 : les défauts semés", () => {
  const trouves = (d: (typeof DEFAUTS_SEMES)[number]) => {
    const format = controlerFormat(d.format as Parameters<typeof controlerFormat>[0]);
    return mesurer({ elements: d.elements as ElementRelu[], visageCache: d.visageCache, format }).map((x) => x.defaut);
  };

  it("dix défauts, trois images saines, chacun dit qui doit le trouver", () => {
    expect(DEFAUTS_SEMES.filter((d) => d.qui !== "personne")).toHaveLength(10);
    expect(DEFAUTS_SEMES.filter((d) => d.qui === "personne")).toHaveLength(3);
    expect(new Set(DEFAUTS_SEMES.map((d) => d.id)).size).toBe(13);
    // Les défauts semés ne changent pas les images comparées.
    expect(CAS.some((c) => DEFAUTS_SEMES.some((d) => d.id === c.id))).toBe(false);
  });

  it("mesures seules : les défauts marqués « code » tous trouvés, zéro sur les images saines", () => {
    const code = DEFAUTS_SEMES.filter((d) => d.qui === "code");
    expect(code.length).toBeGreaterThan(0);
    for (const d of code) expect(trouves(d), d.id).toContain(d.attendu);
    for (const d of DEFAUTS_SEMES.filter((x) => x.qui === "personne")) expect(trouves(d), d.id).toEqual([]);
  });
});

describe("D-15 · étape 6 : les défauts semés sont dessinés, sans personne réelle", () => {
  const dessin = (id: string) => dessinDeDefaut(DEFAUTS_SEMES.find((d) => d.id === id)!);
  const textes = (svg: string) => [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
  const attribut = (svg: string, objet: string, nom: string) => Number(new RegExp(`data-objet="${objet}"[^>]* ${nom}="(-?[\\d.]+)"`).exec(svg)?.[1]);

  it("treize images de 1 080 × 1 920, sans photo ni lien", () => {
    const tous = DEFAUTS_SEMES.map(dessinDeDefaut);
    for (const svg of tous) {
      expect(svg).toMatch(/^<svg [^>]*width="1080" height="1920"/);
      expect(svg).not.toMatch(/<image|href=|url\(/);
    }
    // Une image fixe ne montre pas une durée : les deux titres de dix mots sont les mêmes, les douze autres diffèrent.
    expect(new Set(tous).size).toBe(12);
    expect(dessin("titre-trop-court")).toBe(dessin("sain-titre"));
  });

  it("chaque défaut se voit dans le dessin", () => {
    expect(attribut(dessin("carte-sur-visage"), "carte", "y")).toBeLessThan(0.5 * 1920);
    expect(attribut(dessin("sain-carte"), "carte", "y")).toBeGreaterThan(0.55 * 1920);
    expect(attribut(dessin("sous-titre-sur-bouche"), "sous-titre", "y")).toBeCloseTo(0.43 * 1920, 0);
    expect(attribut(dessin("texte-hors-cadre"), "sous-titre", "y")).toBeGreaterThan(0.95 * 1920);
    expect(attribut(dessin("texte-coupe"), "carte", "x") + attribut(dessin("texte-coupe"), "carte", "width")).toBeGreaterThan(1080);
    expect(attribut(dessin("plaquette-a-demi-sortie"), "carte", "x")).toBeLessThan(0);
    expect(textes(dessin("page-vide"))).toEqual([]);
    expect(dessin("page-vide")).toContain('data-objet="page"');
    expect(dessin("image-noire")).not.toContain("data-objet");
    expect(textes(dessin("texte-jamais-dit"))).toContain("Inventé");
    expect(textes(dessin("sous-titre-en-retard"))).toContain("il y a trois secondes");
    expect(textes(dessin("sain-seul"))).toEqual(["voici un exemple"]);
  });
});
