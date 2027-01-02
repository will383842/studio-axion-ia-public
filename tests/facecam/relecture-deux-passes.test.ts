/** D-15 : instants, jugement et suite de chaque passe (pur). */
import { describe, expect, it } from "vitest";
import type { InstantRegard, LectureRegard } from "@/briques/regardeur";
import { appliquerCorrections, instantsRelus, juger, suiteDeLaPasse, type ElementRelu } from "@/moteurs/montage-facecam/relecture-deux-passes";

const element = (i: number, pleinEcran = false): ElementRelu => ({ id: `e${i}`, sorte: "carte", debutSec: 2 + i * 5, finSec: 5 + i * 5, textes: ["Un titre"], pleinEcran });
const instant = (nom: string, partieId: string | null): InstantRegard => ({ nom, instantSec: 3, partieId, sorte: "partie", legende: nom, texteAttendu: true, motsDits: [] });
const image = (nom: string, textes: string[], plus: Partial<LectureRegard["images"][number]> = {}) => ({ nom, textes: textes.map((texte) => ({ texte, coupe: false, horsCadre: false })), sousTitre: null, pageVide: false, noire: false, illisible: false, ...plus });

describe("D-15 · instants relus", () => {
  it("20 éléments : 12 instants, dont au moins 5 dans la seconde moitié", () => {
    const elements = Array.from({ length: 20 }, (_, i) => element(i));
    const r = instantsRelus({ elements, raccordsSec: [10, 20, 30], dureeSec: 100 });
    expect(r).toHaveLength(12);
    expect(r.filter((x) => x.instantSec > 50).length).toBeGreaterThanOrEqual(5);
    expect(r[0]).toMatchObject({ sorte: "debut", partieId: null });
    expect(r.at(-1)).toMatchObject({ sorte: "fin", partieId: null });
    expect(new Set(r.map((x) => x.nom)).size).toBe(12);
  });

  it("les pleins écrans d'abord, le reste aux raccords", () => {
    const elements = [...Array.from({ length: 12 }, (_, i) => element(i)), element(12, true)];
    expect(instantsRelus({ elements, raccordsSec: [], dureeSec: 100 }).map((x) => x.partieId)).toContain("e12");
    const peu = instantsRelus({ elements: [element(0)], raccordsSec: [20, 40], dureeSec: 60 });
    expect(peu.map((x) => x.partieId)).toEqual([null, "e0", null, null, null]);
  });

  it("seconde passe : seulement ce qui a changé, deux images par élément", () => {
    const r = instantsRelus({ elements: [element(0), element(1), element(2)], raccordsSec: [20], dureeSec: 60, seulement: ["e1"] });
    expect(r.map((x) => x.partieId)).toEqual(["e1", "e1"]);
  });
});

describe("D-15 · jugement", () => {
  it("texte jamais dit : l'élément est fautif ; image illisible ou absente : rien", () => {
    const instants = [instant("i01", "a"), instant("i02", "b"), instant("i03", "c")];
    const lecture: LectureRegard = { images: [image("i01", ["Gagnez le gros lot aujourd'hui"]), image("i02", [], { illisible: true })] };
    const r = juger({ instants, lecture, mesures: [], textesPermis: ["Un titre"] });
    expect(r.fautifs).toEqual(["a"]);
    expect(r.defauts.map((d) => d.defaut)).toEqual(["phrase-non-choisie"]);
    expect(r.relues).toBe(1);
  });

  it("une affiche du décor, vue aussi hors de l'élément : aucune carte retirée", () => {
    const elements = [element(0), element(1)];
    const instants = [
      { ...instant("i01", null), instantSec: 0.5 },
      { ...instant("i02", "e0"), instantSec: 3.5 },
      { ...instant("i03", "e1"), instantSec: 8.5 },
    ];
    const affiche = "Soldes sur tous les canapés";
    const lecture: LectureRegard = { images: [image("i01", [affiche]), image("i02", [affiche]), image("i03", [affiche, "Gagnez le gros lot aujourd'hui"])] };
    const r = juger({ instants, lecture, mesures: [], textesPermis: ["Un titre"], elements });
    expect(r.fautifs).toEqual(["e1"]);
    expect(r.defauts.filter((d) => d.elementId === "e0")).toEqual([]);
    // Seconde passe : seul e0 est relu, le décor reconnu à la première reste ignoré.
    const seconde = juger({ instants: [instants[1]!], lecture: { images: [image("i02", [affiche])] }, mesures: [], textesPermis: ["Un titre"], elements, decor: r.decor });
    expect(seconde.fautifs).toEqual([]);
  });

  it("une affiche du décor lue coupée ou hors cadre : aucune carte retirée ; un texte choisi coupé reste un défaut", () => {
    const elements = [element(0)];
    const instants = [{ ...instant("i01", null), instantSec: 0.5 }, { ...instant("i02", "e0"), instantSec: 3.5 }];
    const lu = (texte: string, plus: { coupe?: boolean; horsCadre?: boolean }) => ({ texte, coupe: false, horsCadre: false, ...plus });
    for (const plus of [{ coupe: true }, { horsCadre: true }]) {
      const lecture: LectureRegard = { images: [{ ...image("i01", []), textes: [lu("Soldes canapés", plus)] }, { ...image("i02", []), textes: [lu("Soldes canapés", plus)] }] };
      expect(juger({ instants, lecture, mesures: [], textesPermis: ["Un titre"], elements }).fautifs).toEqual([]);
      const choisi: LectureRegard = { images: [image("i01", ["Un titre"]), { ...image("i02", []), textes: [lu("Un titre", plus)] }] };
      expect(juger({ instants, lecture: choisi, mesures: [], textesPermis: ["Un titre"], elements }).fautifs).toEqual(["e0"]);
    }
  });

  it("une enseigne coupée dont la personne dit le mot : décor ; le texte de la carte visée coupé reste un défaut", () => {
    const elements = [{ ...element(0), textes: ["Nos *canapés*"] }];
    const instants = [{ ...instant("i01", null), instantSec: 0.5 }, { ...instant("i02", "e0"), instantSec: 3.5 }];
    const textesPermis = ["soldes sur les canapés", "Nos canapés"];
    const lecture = (texte: string): LectureRegard => {
      const t = [{ texte, coupe: true, horsCadre: false }];
      return { images: [{ ...image("i01", []), textes: t }, { ...image("i02", []), textes: t }] };
    };
    expect(juger({ instants, lecture: lecture("Soldes"), mesures: [], textesPermis, elements }).fautifs).toEqual([]);
    expect(juger({ instants, lecture: lecture("canapés"), mesures: [], textesPermis, elements }).fautifs).toEqual(["e0"]);
    expect(juger({ instants, lecture: lecture("Nos canapés"), mesures: [], textesPermis, elements }).fautifs).toEqual(["e0"]);
  });

  it("le même texte faux sur deux cartes n'est pas du décor : il n'est vu sur aucune image sans élément", () => {
    const elements = [element(0), element(1)];
    const instants = [{ ...instant("i01", "e0"), instantSec: 3.5 }, { ...instant("i02", "e1"), instantSec: 8.5 }, { ...instant("i03", null), instantSec: 4 }];
    const faux = "Gagnez le gros lot aujourd'hui";
    const lecture: LectureRegard = { images: [image("i01", [faux]), image("i02", [faux]), image("i03", [faux])] };
    expect(juger({ instants, lecture, mesures: [], textesPermis: ["Un titre"], elements }).fautifs).toEqual(["e0", "e1"]);
  });

  it("lecture trop courte : signalée, jamais fautive", () => {
    const r = juger({ instants: [], lecture: null, mesures: [{ elementId: "a", defaut: "lecture-trop-courte", instantSec: 1 }], textesPermis: [] });
    expect(r.fautifs).toEqual([]);
    expect(r.defauts).toHaveLength(1);
  });
});

describe("D-15 · suite de la passe", () => {
  it("rien de fautif : fini, quelles que soient les corrections proposées", () => {
    expect(suiteDeLaPasse({ passe: 1, fautifs: [], corrections: [{ type: "retirer", passageId: "sain" }] })).toEqual({ type: "fini" });
  });

  it("première passe : une correction par élément fautif, retrait sans proposition", () => {
    const r = suiteDeLaPasse({
      passe: 1,
      fautifs: ["a", "b"],
      corrections: [
        { type: "retirer", passageId: "sain" },
        { type: "modifierCarte", passageId: "a", modele: "titre" },
        { type: "retirer", passageId: "a" },
      ],
    });
    expect(r).toEqual({ type: "corriger", operations: [{ type: "modifierCarte", passageId: "a", modele: "titre" }, { type: "retirer", passageId: "b" }], aRevoir: ["a"] });
  });

  it("seconde passe : retrait, jamais de troisième", () => {
    expect(suiteDeLaPasse({ passe: 2, fautifs: ["a"], corrections: [{ type: "modifierCarte", passageId: "a", modele: "titre" }] })).toEqual({ type: "retirer", ids: ["a"] });
  });

  it("une carte automatique se retire par son identifiant stable", () => {
    const r = appliquerCorrections({}, [{ type: "retirer", passageId: "auto-abc" }], { autos: new Set(["auto-abc"]), dureePriseSec: 60, nouvelId: (p) => p });
    expect(r.retires).toEqual(["auto-abc"]);
    expect((r.entrees.facecamMonteur as { cartesAutoRetirees: string[] }).cartesAutoRetirees).toEqual(["auto-abc"]);
  });
});

describe("D-15 · étape 4 : captures et retrait d'animation", () => {
  const capture: ElementRelu = { ...element(0), id: "anim:c1", sorte: "animation", capture: true };

  it("le texte d'une capture est inconnu : ses phrases ne sont pas des défauts ; une page noire en reste un", () => {
    const x = { instants: [instant("i01", "anim:c1")], mesures: [], textesPermis: [], elements: [capture] };
    expect(juger({ ...x, lecture: { images: [image("i01", ["Tableau des ventes 2026"])] } }).fautifs).toEqual([]);
    expect(juger({ ...x, lecture: { images: [image("i01", [], { noire: true })] } }).fautifs).toEqual(["anim:c1"]);
  });

  it("retrait d'une animation : la retouche rejoint celles déjà dites ; sans animation, aucun champ de plus", () => {
    const ctx = { autos: new Set<string>(), dureePriseSec: 60, nouvelId: (p: string) => p };
    const dites = [{ type: "niveau", niveau: "sobre" }];
    const r = appliquerCorrections({ facecamAnimationRetouches: dites }, [{ type: "retirer", passageId: "anim:p2" }], ctx);
    expect(r.retires).toEqual(["anim:p2"]);
    expect(r.entrees.facecamAnimationRetouches).toEqual([...dites, { type: "retirer", id: "p2" }]);
    expect(appliquerCorrections({}, [], ctx).entrees).not.toHaveProperty("facecamAnimationRetouches");
  });
});
