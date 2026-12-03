/**
 * C9-40b-a : planche d'attente (outil local) de l'appel à l'action (C9-12a) et de l'anneau (N-08a). Rien n'est allumé.
 * PLANCHE-OBJETS-169-V1 : la planche est découpée en pages — le 16:9 fait exactement 1920 × 1080 par page et aucune
 * page ne dépasse 8000 px de haut (l'ancienne planche montait à 6720 px en 16:9 et 15120 px en 9x16 comme en 4x5).
 * Le découpage et les compositions rendues par `planche.mts` sont éprouvés par les fonctions pures de la planche
 * (`lignesDansHauteur`, `nombrePagesObjets`, `compositionsPlancheObjets`), pas par le texte du script.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  COTE_MIN_PLANCHE_OBJETS,
  ENTREES_ATTENTE,
  FONDS_ATTENTE,
  FORMATS_ATTENTE,
  HAUTEUR_MAX_PAGE_PLANCHE_OBJETS,
  PlancheObjetsAttente,
  compositionsPlancheObjets,
  dimensionsPlancheObjets,
  hauteurPageObjets,
  lignesDansHauteur,
  lignesParPageObjets,
  nombrePagesObjets,
  pagesPlancheObjets,
} from "../../outils/planche-objets/PlancheObjetsAttente";
import { EXEMPLES_APPEL_ACTION } from "../../src/briques/motion/petits-objets/appel-action";
import { EXEMPLES_ANNEAU } from "../../src/briques/motion/petits-objets/anneau-donnees";
import { EXEMPLES_ROULEAU } from "../../src/briques/motion/petits-objets/compteur-rouleau";
import { EXEMPLES_APPEL_RDV } from "../../src/briques/motion/petits-objets/appel-rdv";
import { LIBELLE_APPEL_RDV } from "../../src/briques/motion/habillage-commun/sequence-appel";
import { ecrireNombreFr } from "../../src/briques/motion/petits-objets/gros-chiffre";

const RACINE = join(__dirname, "..", "..");
const lire = (p: string) => readFileSync(join(RACINE, p), "utf8");
const FONDS = ["ivoire", "noir"] as const;
function fichiers(dossier: string): string[] {
  return readdirSync(join(RACINE, dossier)).flatMap((n) => {
    const rel = `${dossier}/${n}`;
    if (n === "node_modules" || n.startsWith(".")) return [];
    return statSync(join(RACINE, rel)).isDirectory() ? fichiers(rel) : /\.(ts|tsx|mts)$/.test(n) ? [rel] : [];
  });
}
/** Rend UNE page de la planche (la première par défaut). */
const rendre = (fond: (typeof FONDS)[number], format: (typeof FORMATS_ATTENTE)[number], page = 1) => renderToStaticMarkup(createElement(PlancheObjetsAttente, { fond, format, page }));
/** Rend TOUTES les pages et les recolle : chaque objet y apparaît alors une seule fois, comme sur la planche entière. */
const rendreTout = (fond: (typeof FONDS)[number], format: (typeof FORMATS_ATTENTE)[number]) => pagesPlancheObjets(format).map((p) => rendre(fond, format, p.numero)).join("");
/** Positions des cases d'une page : `x, y, côté`. */
const cases = (html: string): [number, number, number][] => [...html.matchAll(/data-case="([^"]+)"/g)].map((m) => m[1]!.split(",").map(Number) as [number, number, number]);
const decimales = (v: number) => String(v).split(".")[1]?.length ?? 0;
/** Balisage de la case `id` : de son `data-objet` jusqu'au suivant. */
function caseDe(html: string, id: string): string {
  const morceaux = html.split('data-objet="').slice(1);
  const m = morceaux.find((s) => s.startsWith(`${id}"`));
  if (!m) throw new Error(`case absente : ${id}`);
  return m;
}

describe("C9-40b-a planche d'attente", () => {
  // N-08c-a 18/11 : l'attente « 7 » devient 14 (rouleaux et boutons RDV ajoutés ; aucune attente retirée).
  it("quatorze entrées dans l'ordre fixe : 4 appels à l'action, 3 anneaux, 4 rouleaux, 3 boutons RDV", () => {
    expect(ENTREES_ATTENTE.length).toBe(EXEMPLES_APPEL_ACTION.length + EXEMPLES_ANNEAU.length + EXEMPLES_ROULEAU.length + EXEMPLES_APPEL_RDV.length);
    expect(ENTREES_ATTENTE.length).toBe(14);
    expect(ENTREES_ATTENTE.map((e) => e.id)).toEqual([
      "objet-appel-action#1", "objet-appel-action#2", "objet-appel-action#3", "objet-appel-action#4",
      "objet-anneau-donnees#1", "objet-anneau-donnees#2", "objet-anneau-donnees#3",
      "objet-compteur-rouleau#1", "objet-compteur-rouleau#2", "objet-compteur-rouleau#3", "objet-compteur-rouleau#4",
      "objet-appel-rdv#1", "objet-appel-rdv#2", "objet-appel-rdv#3",
    ]);
    // CORRECTIONS-PLANCHES-V4-V2 (défaut 7) : le 16:9 s'ajoute aux deux formats d'origine.
    expect([...FORMATS_ATTENTE]).toEqual(["9x16", "4x5", "16x9"]);
  });
  for (const fond of FONDS) {
    for (const format of FORMATS_ATTENTE) {
      it(`${fond} ${format} : quatorze cases réparties sur les pages, aucune image extérieure`, () => {
        const h = rendreTout(fond, format);
        expect(h.match(/data-objet=/g)?.length).toBe(14);
        expect(h).not.toMatch(/<img|<image|href=/);
        expect(h).toContain("Manrope");
        // Les pages se suivent, chacune annonce son numéro et le total, et ne porte que SES cases : aucun doublon.
        const pages = pagesPlancheObjets(format);
        for (const p of pages) {
          const hp = rendre(fond, format, p.numero);
          expect(hp, `p${p.numero}`).toContain(`data-page="${p.numero}"`);
          expect(hp, `p${p.numero}`).toContain(`data-pages="${p.total}"`);
          // L'identité DOM d'une page : c'est elle qui distingue deux pages dans le balisage collé.
          expect(hp, `p${p.numero}`).toContain(`data-planche="attente-${format}-${fond}-p${p.numero}"`);
          expect(hp.match(/data-objet=/g)?.length, `p${p.numero}`).toBe(p.entrees.length);
          for (const e of p.entrees) expect(hp, `p${p.numero}`).toContain(`data-objet="${e.id}"`);
        }
        expect([...h.matchAll(/data-objet="([^"]+)"/g)].map((m) => m[1])).toEqual(ENTREES_ATTENTE.map((e) => e.id));
      });
      it(`${fond} ${format} : chiffre affiché = chiffre fourni, texte de l'appel exact`, () => {
        const h = rendreTout(fond, format);
        EXEMPLES_APPEL_ACTION.forEach((p, i) => expect(caseDe(h, `objet-appel-action#${i + 1}`)).toContain(p.texte));
        EXEMPLES_ANNEAU.forEach((p, i) => expect(caseDe(h, `objet-anneau-donnees#${i + 1}`)).toContain(ecrireNombreFr(p.valeur, decimales(p.valeur))));
      });
      it(`${fond} ${format} : rouleau posé sur la valeur fournie, bouton RDV lisible`, () => {
        const h = rendreTout(fond, format);
        EXEMPLES_ROULEAU.forEach((p, i) => {
          const c = caseDe(h, `objet-compteur-rouleau#${i + 1}`);
          const colonnes = [...c.matchAll(/data-role="colonne" data-cible="(\d)" data-decalage="([^"]+)"/g)].map((x) => ({ cible: Number(x[1]), decalage: Number(x[2]) }));
          const attendu = ecrireNombreFr(p.valeur, p.decimales ?? 0);
          expect(colonnes.map((x) => x.cible).join("")).toBe(attendu.replace(/\D/g, ""));
          for (const x of colonnes) expect(x.decalage % 10).toBe(x.cible);
          expect(c).toContain(`aria-label="${p.prefixe ?? ""}${attendu}${p.suffixe ?? ""}"`);
          // préfixe et suffixe sont posés caractère par caractère (colonnes fixes, séparateurs de milliers et virgule écartés ;
          // `\s` couvre l'espace insécable et l'espace fine insécable écrites par `ecrireNombreFr`)
          const fixes = [...c.matchAll(/data-role="fixe"[^>]*>([^<]*)</g)].map((x) => x[1]).join("").replace(/[\s,]/g, "");
          expect(fixes).toBe(`${p.prefixe ?? ""}${p.suffixe ?? ""}`);
        });
        EXEMPLES_APPEL_RDV.forEach((_p, i) => expect(caseDe(h, `objet-appel-rdv#${i + 1}`)).toContain(LIBELLE_APPEL_RDV));
      });
      it(`${fond} ${format} : deux rouleaux n'ont aucun id de clipPath en commun`, () => {
        const h = rendreTout(fond, format);
        const ids = EXEMPLES_ROULEAU.map((_p, i) => new Set([...caseDe(h, `objet-compteur-rouleau#${i + 1}`).matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1])));
        ids.forEach((a, i) => {
          expect(a.size).toBeGreaterThan(0);
          ids.slice(i + 1).forEach((b) => expect([...a].filter((x) => b.has(x))).toEqual([]));
        });
      });
      it(`${fond} ${format} : même entrée, même balisage`, () => {
        expect(rendreTout(fond, format)).toBe(rendreTout(fond, format));
      });
    }
  }
  it("aucune couleur écrite en dur dans le composant", () => {
    const s = lire("outils/planche-objets/PlancheObjetsAttente.tsx");
    expect(s).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });
  it("garde statique : pas de services, de Racine ni de mention IA", () => {
    for (const f of ["outils/planche-objets/PlancheObjetsAttente.tsx", "outils/planche-objets/planche.mts"]) {
      expect(lire(f), f).not.toMatch(/@\/services|src\/services|compositions\/Racine|mention-ia/);
    }
  });
  it("le script supprime son entrée temporaire (finally) et reste local", () => {
    const s = lire("outils/planche-objets/planche.mts");
    expect(s).toMatch(/finally\s*\{[^}]*rmSync/);
    expect(s).toContain(".planche-objets-attente-tmp");
  });
  it("garde : aucun fichier de src/ ni studio-rendu/ n'importe outils/planche-objets", () => {
    for (const f of [...fichiers("src"), ...fichiers("studio-rendu")]) expect(lire(f), f).not.toMatch(/outils\/planche-objets|PlancheObjetsAttente/);
  });
});

/* ------------------------------------------------------------------ */
/* PLANCHE-OBJETS-169-V1 : le découpage en pages                       */
/* ------------------------------------------------------------------ */

describe("PLANCHE-OBJETS-169-V1 · pages : 16:9 exact, aucune page au-dessus de 8000 px", () => {
  it("le 16:9 fait EXACTEMENT 1920 × 1080 par page", () => {
    expect(dimensionsPlancheObjets("16x9")).toEqual({ largeur: 1920, hauteur: 1080 });
    const pages = pagesPlancheObjets("16x9");
    expect(pages.length).toBeGreaterThan(1);
    for (const p of pages) {
      expect(p.largeur, `p${p.numero}`).toBe(1920);
      expect(p.hauteur, `p${p.numero}`).toBe(1080);
    }
  });
  it("aucune page ne dépasse 8000 px de hauteur, dans les trois formats", () => {
    expect(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS).toBe(8000);
    for (const format of FORMATS_ATTENTE) {
      expect(dimensionsPlancheObjets(format).hauteur, format).toBeLessThanOrEqual(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS);
      for (const p of pagesPlancheObjets(format)) expect(p.hauteur, `${format} p${p.numero}`).toBeLessThanOrEqual(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS);
    }
    // PLANCHE-OBJETS-FORMATS-V1 (défaut 2 du 03/12) : la page a la hauteur RÉELLE du format, et non le plus grand
    // nombre de lignes qui tient sous le plafond — le 9:16 et le 4:5 donnaient ainsi la MÊME page de 1080 × 7560.
    expect(dimensionsPlancheObjets("9x16")).toEqual({ largeur: 1080, hauteur: 1920 });
    expect(dimensionsPlancheObjets("4x5")).toEqual({ largeur: 1080, hauteur: 1350 });
    expect(dimensionsPlancheObjets("16x9")).toEqual({ largeur: 1920, hauteur: 1080 });
    // Une seule ligne de cases tient dans la hauteur d'une page, dans les trois formats.
    expect(lignesParPageObjets("9x16")).toBe(1);
    expect(lignesParPageObjets("4x5")).toBe(1);
    expect(lignesParPageObjets("16x9")).toBe(1);
  });
  it("les trois formats tiennent en plusieurs pages, et les quatorze objets y sont tous, une seule fois", () => {
    for (const format of FORMATS_ATTENTE) {
      const pages = pagesPlancheObjets(format);
      expect(pages.length, format).toBeGreaterThan(1);
      expect(pages.map((p) => p.numero), format).toEqual(pages.map((_p, i) => i + 1));
      for (const p of pages) expect(p.total, format).toBe(pages.length);
      expect(pages.flatMap((p) => p.entrees.map((e) => e.id)), format).toEqual(ENTREES_ATTENTE.map((e) => e.id));
      const parPage = pages[0]!.colonnes * lignesParPageObjets(format);
      for (const p of pages) expect(p.entrees.length, `${format} p${p.numero}`).toBeLessThanOrEqual(parPage);
    }
    // 16x9 : 2 cases (1920 / 960) par page de 1 ligne → 7 pages. 9x16 et 4x5 : une seule ligne de case tient dans
    // la hauteur du format (1920 px et 1350 px pour des cases de 1080 px) → 14 pages d'une case chacune.
    expect(pagesPlancheObjets("16x9").map((p) => p.entrees.length)).toEqual([2, 2, 2, 2, 2, 2, 2]);
    expect(pagesPlancheObjets("9x16").map((p) => p.entrees.length)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(pagesPlancheObjets("4x5").map((p) => p.entrees.length)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  });
  it("le balisage d'une page porte la taille de la page, et aucune case ne déborde ni ne rétrécit", () => {
    for (const fond of FONDS) {
      for (const format of FORMATS_ATTENTE) {
        const { largeur, hauteur } = dimensionsPlancheObjets(format);
        for (const p of pagesPlancheObjets(format)) {
          const hp = rendre(fond, format, p.numero);
          expect(hp, `${fond} ${format} p${p.numero}`).toContain(`width:${largeur}px;height:${hauteur}px`);
          const c = cases(hp);
          expect(c.length, `${fond} ${format} p${p.numero}`).toBe(p.entrees.length);
          for (const [x, y, cote] of c) {
            expect(x + cote).toBeLessThanOrEqual(largeur);
            expect(y + cote).toBeLessThanOrEqual(hauteur);
            // CORRECTIONS-PLANCHES-V4-V2 (défaut 2) : le plancher de lisibilité des textes est conservé.
            expect(cote).toBeGreaterThanOrEqual(COTE_MIN_PLANCHE_OBJETS);
          }
        }
      }
    }
  });
  it("une page hors bornes est refusée : jamais une image muette", () => {
    // Le message entier, mot pour mot : le numéro fautif, le format et le nombre de pages de ce format.
    expect(() => rendre("ivoire", "16x9", 8)).toThrow("page 8 absente de la planche 16x9 : 7 page(s)");
    expect(() => rendre("ivoire", "9x16", 0)).toThrow("page 0 absente de la planche 9x16 : 14 page(s)");
    expect(pagesPlancheObjets("16x9").length + 1).toBe(8);
  });
  it("sans prop `page`, la planche rend sa première page", () => {
    for (const fond of FONDS) {
      for (const format of FORMATS_ATTENTE) {
        const h = renderToStaticMarkup(createElement(PlancheObjetsAttente, { fond, format }));
        expect(h, `${fond} ${format}`).toBe(rendre(fond, format, 1));
        expect(h, `${fond} ${format}`).toContain('data-page="1"');
        expect(h, `${fond} ${format}`).toContain(`data-planche="attente-${format}-${fond}-p1"`);
      }
    }
  });
  it("lignes par page : entières, jamais zéro, jamais une ligne de trop sous le plafond", () => {
    // 8000 / 1200 = 6,67 : six lignes tiennent (7200 px), sept ne tiendraient pas (8400 px). Un arrondi au plus proche
    // en poserait sept : le plafond se compte donc en lignes ENTIÈRES, jamais au-delà de la hauteur permise.
    expect(lignesDansHauteur(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS, 1200)).toBe(6);
    expect(lignesDansHauteur(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS, 1200) * 1200).toBeLessThanOrEqual(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS);
    // 8000 / 1600 = 5 exactement : cinq lignes, pas quatre.
    expect(lignesDansHauteur(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS, 1600)).toBe(5);
    // Une case plus haute que la page (ou aussi haute) : une page porte toujours une ligne, jamais zéro.
    expect(lignesDansHauteur(500, 1080)).toBe(1);
    expect(lignesDansHauteur(1080, 1080)).toBe(1);
    expect(lignesDansHauteur(2159, 1080)).toBe(1);
    expect(lignesDansHauteur(2160, 1080)).toBe(2);
    // Les trois formats restent sous le plafond, 16:9 compris.
    for (const format of FORMATS_ATTENTE) {
      expect(hauteurPageObjets(format), format).toBeLessThanOrEqual(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS);
      expect(dimensionsPlancheObjets(format).hauteur, format).toBe(hauteurPageObjets(format));
    }
    expect(hauteurPageObjets("16x9")).toBe(1080);
  });
  it("nombre de pages : jamais zéro, aucune page vide en trop", () => {
    // Planche vide : une page (vide), jamais zéro.
    expect(nombrePagesObjets(0, 7)).toBe(1);
    expect(nombrePagesObjets(1, 7)).toBe(1);
    // Exactement de quoi remplir : une seule page, pas de page vide en trop.
    expect(nombrePagesObjets(7, 7)).toBe(1);
    expect(nombrePagesObjets(14, 7)).toBe(2);
    expect(nombrePagesObjets(15, 7)).toBe(3);
    // Les formats de la planche : quatorze entrées, UNE case par page en 9x16 et 4x5 (la hauteur du format n'en
    // porte pas deux), deux cases par page en 16x9.
    expect(nombrePagesObjets(ENTREES_ATTENTE.length, 1)).toBe(pagesPlancheObjets("9x16").length);
    expect(nombrePagesObjets(ENTREES_ATTENTE.length, 1)).toBe(pagesPlancheObjets("4x5").length);
    expect(nombrePagesObjets(ENTREES_ATTENTE.length, 2)).toBe(pagesPlancheObjets("16x9").length);
  });
  it("une composition Remotion par page et par fond : 70 compositions, ids uniques, taille et fichier de la page", () => {
    const compositions = compositionsPlancheObjets();
    const attendues = FORMATS_ATTENTE.flatMap((format) => FONDS.flatMap((fond) => pagesPlancheObjets(format).map((p) => ({ format, fond, page: p.numero }))));
    expect([...FONDS_ATTENTE]).toEqual([...FONDS]);
    // 14 pages en 9x16 + 14 en 4x5 + 7 en 16x9 = 35 pages, sur deux fonds.
    expect(compositions.length).toBe(70);
    expect(compositions.map((c) => ({ format: c.format, fond: c.fond, page: c.page }))).toEqual(attendues);
    // Un id par page ET par fond : sans le numéro de page, les sept pages du 16:9 partageraient un id, `selectComposition`
    // renverrait toujours la page 1 et les sept rendus s'écriraient dans un seul fichier.
    expect(new Set(compositions.map((c) => c.id)).size).toBe(compositions.length);
    expect(new Set(compositions.map((c) => c.fichier)).size).toBe(compositions.length);
    for (const c of compositions) {
      const p = pagesPlancheObjets(c.format)[c.page - 1]!;
      expect(c.id, c.id).toBe(`attente-${c.format}-${c.fond}-p${c.page}`);
      expect(c.largeur, c.id).toBe(p.largeur);
      expect(c.hauteur, c.id).toBe(p.hauteur);
      expect(c.fichier, c.id).toBe(`${c.id}.png`);
      expect(c.fichier, c.id).toMatch(/^attente-(9x16|4x5|16x9)-(ivoire|noir)-p[1-9][0-9]*\.png$/);
      expect(c.hauteur, c.id).toBeLessThanOrEqual(HAUTEUR_MAX_PAGE_PLANCHE_OBJETS);
    }
    // 16:9 : sept pages par fond, toutes à 1920 × 1080 exactement.
    const en169 = compositions.filter((c) => c.format === "16x9");
    expect(en169.map((c) => c.page)).toEqual([1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 4, 5, 6, 7]);
    expect(en169.map((c) => c.fond)).toEqual(FONDS.flatMap((fond) => Array.from({ length: 7 }, () => fond)));
    for (const c of en169) expect([c.largeur, c.hauteur], c.id).toEqual([1920, 1080]);
  });
  it("le script rend exactement les compositions de la planche, une image par page", () => {
    const s = lire("outils/planche-objets/planche.mts");
    // La liste vient de la planche elle-même (testée juste au-dessus) : le script ne la reconstruit pas.
    expect(s).toContain("const COMPOSITIONS = compositionsPlancheObjets();");
    expect(s).toMatch(/for \(const c of COMPOSITIONS\)/);
    expect(s).toMatch(/const output = join\(SORTIE, c\.fichier\);/);
    // La prop `page` est transmise à la composition ET au rendu : c'est elle qui choisit la page rendue.
    expect(s).toMatch(/const inputProps = \{ format: c\.format, fond: c\.fond, page: c\.page \};/);
    expect(s).toMatch(/renderStill\(\{ composition, serveUrl, output, frame: \d+, inputProps,/);
    expect(s).toMatch(/width=\{\$\{c\.largeur\}\} height=\{\$\{c\.hauteur\}\}/);
    expect(s).toMatch(/defaultProps=\{\{ format: "\$\{c\.format\}", fond: "\$\{c\.fond\}", page: \$\{c\.page\} \}\}/);
  });
});
