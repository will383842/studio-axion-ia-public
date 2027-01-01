/**
 * FICHE 27 — effets et niveaux permis par générateur (matrice B.3 du plan des effets V4), complétée par la fiche
 * br-catalogue-v4-v1 (les quatre descripteurs `verre`, `feutre`, `barre-temps`, `zoom-mot`).
 *
 * Tests directs, à attente exacte : les neuf générateurs de B.3 × les quatre niveaux (aucun, sobre, standard,
 * dynamique) ; tous les ids de la matrice existent dans le catalogue du rythme, et les 27 ids du catalogue sont tous
 * posés au moins une fois ; l'escalier ne redescend jamais (aucun ⊆ sobre ⊆ standard ⊆ dynamique) ; cohérence avec
 * `briques/dosage-motion/crans.ts` (`CRANS_PERMIS`, `DOSAGE_DEFAUT_CODE`) via `niveauDepuisDosage` ; « tableau-anime »
 * ↔ « tableau » ; facecam-animee sans aucun effet de famille V, P ou L ; `etape-fond-flou` et `rangee-logos` là où
 * B.3 les met ; les quatre ids de br-catalogue-v4-v1 ouverts comme l'effet de même famille et de même portée qui les
 * précède ; générateur inconnu ou « neutre » → `[]` et « aucun » ; chaque id posé tient en 1080×1920 (9:16) ET
 * 1920×1080 (16:9), durée courte (≤ 2 s) et longue.
 */
import { describe, expect, expectTypeOf, it } from "vitest";
import { CRANS_PERMIS, DOSAGE_DEFAUT_CODE } from "@/briques/dosage-motion/crans";
import { NIVEAUX_RYTHME } from "@/briques/rythme-video/constantes";
import { niveauDepuisDosage, type NiveauEffectif } from "@/briques/rythme-video/correspondances";
import { CATALOGUE_EFFETS_RYTHME, effetParId } from "@/briques/rythme-video/effets/catalogue";
import type { FamilleEffet } from "@/briques/rythme-video/effets/contrat";
import {
  DOSAGE_DU_GENERATEUR,
  EFFETS_PAR_GENERATEUR,
  GENERATEURS_EFFETS,
  NIVEAUX_EFFECTIFS,
  effetsPermis,
  niveauParDefaut,
  niveauxPermis,
  type GenerateurDosageEffets,
  type GenerateurEffets,
  type MatriceEffets,
} from "@/briques/rythme-video/effets/par-generateur";

/** Ordre exact des neuf générateurs de la matrice B.3 (identique à la liste du plan des effets V4). */
const GENERATEURS_ATTENDUS = [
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

const NIVEAUX_ATTENDUS: readonly NiveauEffectif[] = ["aucun", "sobre", "standard", "dynamique"];

/** Les générateurs filmés : eux seuls peuvent porter un effet qui exige un visage filmé. */
const GENERATEURS_FILMES: readonly GenerateurEffets[] = ["facecam", "facecam-animee", "demo-facecam", "avocat"];

/** Les générateurs qui ont un dosage (tous sauf « neutre »). */
const GENERATEURS_DOSAGE = GENERATEURS_EFFETS.filter((g): g is GenerateurDosageEffets => g !== "neutre");

/** Les 27 ids du catalogue, dans l'ordre du catalogue. */
const IDS_CATALOGUE = CATALOGUE_EFFETS_RYTHME.map((effet) => effet.id);

/** Les quatre ids ajoutés par la fiche br-catalogue-v4-v1, dans l'ordre du catalogue. */
const IDS_BR_CATALOGUE_V4_V1 = ["verre", "feutre", "barre-temps", "zoom-mot"] as const;

/** Tous les ids posés dans la matrice, dédoublonnés. */
const IDS_POSES = [
  ...new Set(GENERATEURS_EFFETS.flatMap((g) => NIVEAUX_ATTENDUS.flatMap((n) => [...EFFETS_PAR_GENERATEUR[g][n]]))),
];

/** Les niveaux attendus d'un générateur : `CRANS_PERMIS` traduit par `niveauDepuisDosage`, dans l'ordre des crans. */
function niveauxAttendus(generateur: GenerateurDosageEffets): NiveauEffectif[] {
  const vus: NiveauEffectif[] = [];
  for (const cran of CRANS_PERMIS[DOSAGE_DU_GENERATEUR[generateur]]) {
    const niveau = niveauDepuisDosage(cran);
    if (!vus.includes(niveau)) vus.push(niveau);
  }
  return vus;
}

/** Tous les ids posés par un générateur, tous niveaux confondus. */
function idsDUnGenerateur(generateur: GenerateurEffets): string[] {
  return [...new Set(NIVEAUX_ATTENDUS.flatMap((niveau) => [...EFFETS_PAR_GENERATEUR[generateur][niveau]]))];
}

/** Le descripteur d'un id posé dans la matrice (un test dédié prouve qu'il existe : la lecture est directe ici). */
function descripteur(id: string) {
  const effet = effetParId(id);
  if (effet === undefined) throw new Error(`id posé hors du catalogue du rythme : ${id}`);
  return effet;
}

const estSousEnsemble = (petit: readonly string[], grand: readonly string[]): boolean =>
  petit.every((id) => grand.includes(id));

describe("les neuf générateurs de B.3", () => {
  it("exactement 9 générateurs, dans l'ordre du plan", () => {
    expect(GENERATEURS_EFFETS).toHaveLength(9);
    expect([...GENERATEURS_EFFETS]).toEqual([...GENERATEURS_ATTENDUS]);
    expect(new Set(GENERATEURS_EFFETS).size).toBe(9);
  });

  it("chaque générateur a une ligne, et chaque ligne a exactement les quatre niveaux", () => {
    expect(Object.keys(EFFETS_PAR_GENERATEUR).sort()).toEqual([...GENERATEURS_ATTENDUS].sort());
    for (const generateur of GENERATEURS_EFFETS) {
      const ligne = EFFETS_PAR_GENERATEUR[generateur];
      expect(Object.keys(ligne).sort(), generateur).toEqual([...NIVEAUX_ATTENDUS].sort());
      for (const niveau of NIVEAUX_ATTENDUS) {
        expect(Array.isArray(ligne[niveau]), `${generateur} · ${niveau}`).toBe(true);
      }
    }
  });

  it("les quatre niveaux de la matrice sont ceux du chef d'orchestre, plus « aucun »", () => {
    expect([...NIVEAUX_EFFECTIFS]).toEqual([...NIVEAUX_ATTENDUS]);
    expect([...NIVEAUX_EFFECTIFS]).toEqual(["aucun", ...NIVEAUX_RYTHME]);
  });
});

describe("chaque générateur × niveau", () => {
  it("les ids sont des chaînes non vides, sans doublon dans une même liste", () => {
    for (const generateur of GENERATEURS_EFFETS) {
      for (const niveau of NIVEAUX_ATTENDUS) {
        const ids = EFFETS_PAR_GENERATEUR[generateur][niveau];
        expect(new Set(ids).size, `${generateur} · ${niveau}`).toBe(ids.length);
        for (const id of ids) {
          expect(typeof id, `${generateur} · ${niveau}`).toBe("string");
          expect(id.length, `${generateur} · ${niveau}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("tous les ids posés existent dans le catalogue du rythme", () => {
    for (const generateur of GENERATEURS_EFFETS) {
      for (const niveau of NIVEAUX_ATTENDUS) {
        for (const id of EFFETS_PAR_GENERATEUR[generateur][niveau]) {
          expect(effetParId(id), `${generateur} · ${niveau} · ${id}`).toBeDefined();
          expect(effetParId(id)?.id, `${generateur} · ${niveau} · ${id}`).toBe(id);
        }
      }
    }
  });

  it("l'escalier ne redescend jamais : aucun ⊆ sobre ⊆ standard ⊆ dynamique", () => {
    for (const generateur of GENERATEURS_EFFETS) {
      const [aucun, sobre, standard, dynamique] = NIVEAUX_ATTENDUS.map((n) => EFFETS_PAR_GENERATEUR[generateur][n]);
      expect(aucun, `${generateur} · aucun`).toEqual([]);
      expect(estSousEnsemble(sobre, standard), `${generateur} · sobre ⊆ standard`).toBe(true);
      expect(estSousEnsemble(standard, dynamique), `${generateur} · standard ⊆ dynamique`).toBe(true);
    }
  });

  it("une liste n'est ouverte que si le niveau est permis, et jamais au niveau « aucun »", () => {
    for (const generateur of GENERATEURS_EFFETS) {
      const permis = niveauxPermis(generateur);
      for (const niveau of NIVEAUX_ATTENDUS) {
        const ouverte = EFFETS_PAR_GENERATEUR[generateur][niveau].length > 0;
        expect(ouverte, `${generateur} · ${niveau}`).toBe(niveau !== "aucun" && permis.includes(niveau));
      }
    }
  });

  it("les 27 effets du catalogue sont tous posés au moins une fois (aucun oubli)", () => {
    expect([...IDS_POSES].sort()).toEqual([...IDS_CATALOGUE].sort());
    expect(IDS_POSES).toHaveLength(27);
  });
});

describe("cohérence avec le dosage (CRANS_PERMIS, DOSAGE_DEFAUT_CODE)", () => {
  for (const generateur of GENERATEURS_DOSAGE) {
    it(`${generateur} : niveauxPermis = CRANS_PERMIS traduit par niveauDepuisDosage`, () => {
      expect([...niveauxPermis(generateur)]).toEqual(niveauxAttendus(generateur));
    });

    it(`${generateur} : niveauParDefaut = DOSAGE_DEFAUT_CODE traduit, et il est permis`, () => {
      const defaut = niveauDepuisDosage(DOSAGE_DEFAUT_CODE[DOSAGE_DU_GENERATEUR[generateur]]);
      expect(niveauParDefaut(generateur)).toBe(defaut);
      expect(niveauxPermis(generateur)).toContain(defaut);
    });
  }

  it("« tableau-anime » (générateur) correspond à « tableau » (dosage)", () => {
    expect(DOSAGE_DU_GENERATEUR["tableau-anime"]).toBe("tableau");
    expect(Object.hasOwn(CRANS_PERMIS, "tableau-anime")).toBe(false);
    expect([...niveauxPermis("tableau-anime")]).toEqual(niveauxAttendus("tableau-anime"));
    expect(niveauxPermis("tableau-anime")).toEqual(["sobre", "standard", "dynamique"]);
  });

  it("niveau par défaut : « standard » partout, « dynamique » pour la face caméra animée", () => {
    for (const generateur of GENERATEURS_DOSAGE) {
      const attendu: NiveauEffectif = generateur === "facecam-animee" ? "dynamique" : "standard";
      expect(niveauParDefaut(generateur), generateur).toBe(attendu);
    }
  });

  it("les générateurs dont le dosage refuse « aucun » ne l'ouvrent pas non plus", () => {
    for (const generateur of GENERATEURS_DOSAGE) {
      const cranAucunPermis = CRANS_PERMIS[DOSAGE_DU_GENERATEUR[generateur]].includes("aucun");
      expect(niveauxPermis(generateur).includes("aucun"), generateur).toBe(cranAucunPermis);
    }
    for (const generateur of ["cas-concret", "tableau-anime", "image-video", "facecam-animee"] as const) {
      expect(niveauxPermis(generateur), generateur).not.toContain("aucun");
    }
    for (const generateur of ["avocat", "facecam", "demo-facecam", "tutoriel-outil"] as const) {
      expect(niveauxPermis(generateur), generateur).toContain("aucun");
    }
  });
});

describe("effetsPermis", () => {
  it("niveau permis → la ligne de la matrice elle-même (gelée, jamais recopiée)", () => {
    for (const generateur of GENERATEURS_DOSAGE) {
      for (const niveau of niveauxPermis(generateur)) {
        if (niveau === "aucun") continue;
        expect(effetsPermis(generateur, niveau), `${generateur} · ${niveau}`).toBe(
          EFFETS_PAR_GENERATEUR[generateur][niveau],
        );
      }
    }
    expect(effetsPermis("facecam", "standard")).toBe(EFFETS_PAR_GENERATEUR.facecam.standard);
  });

  it("niveau « aucun » → [] pour tous les générateurs connus", () => {
    for (const generateur of GENERATEURS_DOSAGE) {
      expect(effetsPermis(generateur, "aucun"), generateur).toEqual([]);
    }
  });

  it("niveau fermé par CRANS_PERMIS → [], même si la matrice en dessinait un", () => {
    expect(effetsPermis("facecam-animee", "sobre")).toEqual([]);
    expect(effetsPermis("facecam-animee", "standard")).toEqual([]);
    expect(effetsPermis("facecam-animee", "aucun")).toEqual([]);
    expect(effetsPermis("cas-concret", "aucun")).toEqual([]);
    expect(effetsPermis("tableau-anime", "aucun")).toEqual([]);
    expect(effetsPermis("image-video", "aucun")).toEqual([]);
  });

  it("niveau inconnu, absent ou non-chaîne → []", () => {
    for (const niveau of ["", "fort", "SOBRE", "Standard", "aucun ", "tres-dynamique", 0, 42, true, null, undefined, {}, [], Symbol("niveau")]) {
      expect(() => effetsPermis("facecam", niveau)).not.toThrow();
      expect(effetsPermis("facecam", niveau), String(niveau)).toEqual([]);
    }
  });

  it("tout niveau permis autre que « aucun » ouvre au moins un effet", () => {
    for (const generateur of GENERATEURS_DOSAGE) {
      for (const niveau of niveauxPermis(generateur)) {
        if (niveau === "aucun") continue;
        expect(effetsPermis(generateur, niveau).length, `${generateur} · ${niveau}`).toBeGreaterThan(0);
      }
    }
  });
});

describe("générateur inconnu ou « neutre » : [] et « aucun »", () => {
  it("« neutre » : aucune ligne ouverte, à aucun niveau", () => {
    expect(niveauxPermis("neutre")).toEqual([]);
    expect(niveauParDefaut("neutre")).toBe("aucun");
    for (const niveau of NIVEAUX_ATTENDUS) {
      expect(effetsPermis("neutre", niveau), niveau).toEqual([]);
      expect(EFFETS_PAR_GENERATEUR.neutre[niveau], niveau).toEqual([]);
    }
  });

  it("id inconnu, vide, mal orthographié ou clé héritée → [] et « aucun »", () => {
    const inconnus = [
      "",
      "n-existe-pas",
      "Facecam",
      "facecam_animee",
      "tableau",
      "facecam-animee-v4",
      "toString",
      "constructor",
      "__proto__",
      "hasOwnProperty",
    ];
    for (const generateur of inconnus) {
      expect(niveauxPermis(generateur), generateur).toEqual([]);
      expect(niveauParDefaut(generateur), generateur).toBe("aucun");
      for (const niveau of NIVEAUX_ATTENDUS) {
        expect(effetsPermis(generateur, niveau), `${generateur} · ${niveau}`).toEqual([]);
      }
    }
  });

  it("valeur non-chaîne → [] et « aucun », jamais d'exception (fonctions totales)", () => {
    for (const valeur of [undefined, null, 0, 42, Number.NaN, true, false, {}, [], ["facecam"], Symbol("generateur")]) {
      expect(() => niveauxPermis(valeur)).not.toThrow();
      expect(() => niveauParDefaut(valeur)).not.toThrow();
      expect(() => effetsPermis(valeur, "dynamique")).not.toThrow();
      expect(niveauxPermis(valeur)).toEqual([]);
      expect(niveauParDefaut(valeur)).toBe("aucun");
      expect(effetsPermis(valeur, "dynamique")).toEqual([]);
    }
  });

  it("déterministe : deux appels identiques rendent la même valeur", () => {
    expect(niveauxPermis("facecam")).toEqual(niveauxPermis("facecam"));
    expect(niveauParDefaut("facecam")).toBe(niveauParDefaut("facecam"));
    expect(effetsPermis("avocat", "standard")).toEqual(effetsPermis("avocat", "standard"));
  });
});

describe("facecam-animee : aucun effet de famille V, P ni L", () => {
  it("seules les familles T, C et F y sont posées", () => {
    const familles = new Set<FamilleEffet>();
    for (const niveau of NIVEAUX_ATTENDUS) {
      for (const id of EFFETS_PAR_GENERATEUR["facecam-animee"][niveau]) {
        const famille = descripteur(id).famille;
        familles.add(famille);
        expect(["T", "C", "F"], `${id} · famille ${famille}`).toContain(famille);
      }
    }
    expect([...familles].sort()).toEqual(["C", "F", "T"]);
  });

  it("aucun id des familles V, P ou L, à aucun niveau", () => {
    const exclus = CATALOGUE_EFFETS_RYTHME.filter((effet) => ["V", "P", "L"].includes(effet.famille)).map(
      (effet) => effet.id,
    );
    expect(exclus).toContain("telephone-3d");
    expect(exclus).toContain("capture-fond-flou");
    expect(exclus).toContain("etape-fond-flou");
    expect(exclus).toContain("fin-logo-noir");
    expect(exclus).toContain("noir-blanc-tampon");
    for (const niveau of NIVEAUX_ATTENDUS) {
      for (const id of exclus) {
        expect(EFFETS_PAR_GENERATEUR["facecam-animee"][niveau], `${niveau} · ${id}`).not.toContain(id);
      }
    }
  });

  it("un seul cran permis : « dynamique », et il ouvre des effets", () => {
    expect(niveauxPermis("facecam-animee")).toEqual(["dynamique"]);
    expect(niveauParDefaut("facecam-animee")).toBe("dynamique");
    expect(effetsPermis("facecam-animee", "dynamique").length).toBeGreaterThan(0);
  });
});

describe("etape-fond-flou et rangee-logos, là où B.3 les met", () => {
  it("etape-fond-flou (famille P, exige un visage filmé) : chez les générateurs filmés qui l'acceptent", () => {
    // X-16 : refusé en face caméra (fond jamais modifié).
    expect(idsDUnGenerateur("facecam")).not.toContain("etape-fond-flou");
    for (const generateur of ["demo-facecam", "avocat"] as const) {
      expect(effetsPermis(generateur, "sobre"), generateur).toContain("etape-fond-flou");
      expect(effetsPermis(generateur, "dynamique"), generateur).toContain("etape-fond-flou");
    }
    for (const generateur of ["facecam-animee", "cas-concret", "tableau-anime", "image-video", "tutoriel-outil", "neutre"] as const) {
      expect(idsDUnGenerateur(generateur), generateur).not.toContain("etape-fond-flou");
    }
  });

  it("rangee-logos (famille F) : chez les générateurs qui montrent des marques, jamais chez « neutre »", () => {
    for (const generateur of ["facecam", "demo-facecam", "facecam-animee", "cas-concret", "tableau-anime", "image-video", "tutoriel-outil"] as const) {
      expect(effetsPermis(generateur, "dynamique"), generateur).toContain("rangee-logos");
    }
    expect(idsDUnGenerateur("avocat")).not.toContain("rangee-logos");
    expect(idsDUnGenerateur("neutre")).not.toContain("rangee-logos");
  });

  it("les deux ids sont posés au moins une fois dans la matrice", () => {
    expect(IDS_POSES).toContain("etape-fond-flou");
    expect(IDS_POSES).toContain("rangee-logos");
  });
});

describe("les quatre ids de la fiche br-catalogue-v4-v1", () => {
  /**
   * Famille, portée et état de chaque id ajouté, recopiés de la fiche : ce sont eux qui décident de ses lignes.
   * `modele` est l'effet de même famille et de même portée qui le précède dans le catalogue : sa ligne est la règle.
   */
  const ATTENDUS = [
    { id: "verre", famille: "F", portee: "calque", modele: "nuage-papiers", etat: "pret" },
    { id: "feutre", famille: "T", portee: "calque", modele: "surlignage-groupe", etat: "a-venir" },
    { id: "barre-temps", famille: "F", portee: "enveloppe-video", modele: "noir-blanc-tampon", etat: "a-venir" },
    { id: "zoom-mot", famille: "C", portee: "coupe", modele: "coupe-franche", etat: "a-venir" },
  ] as const;

  it("ils ferment le catalogue, dans l'ordre de la fiche, avec la famille, la portée et l'état de la fiche", () => {
    expect(IDS_CATALOGUE.slice(-4)).toEqual([...IDS_BR_CATALOGUE_V4_V1]);
    for (const attendu of ATTENDUS) {
      expect(descripteur(attendu.id), attendu.id).toMatchObject({
        famille: attendu.famille,
        portee: attendu.portee,
        etat: attendu.etat,
      });
    }
  });

  it("chacun est ouvert exactement là où son effet modèle l'est, sauf facecam-animee et facecam pour la barre de temps", () => {
    for (const { id, modele } of ATTENDUS) {
      for (const generateur of GENERATEURS_EFFETS) {
        for (const niveau of NIVEAUX_ATTENDUS) {
          const pose = EFFETS_PAR_GENERATEUR[generateur][niveau].includes(id);
          const ligneModele = EFFETS_PAR_GENERATEUR[generateur][niveau].includes(modele);
          const lieu = `${generateur} · ${niveau} · ${id} (modèle ${modele})`;
          if (id === "barre-temps" && generateur === "facecam-animee") {
            // Seule exception : la barre est une FORME (F), la règle de facecam-animee ne ferme que V, P et L.
            expect(pose, lieu).toBe(niveau === "dynamique");
            continue;
          }
          if (id === "barre-temps" && generateur === "facecam") {
            // X-16 : son modèle (« noir-blanc-tampon ») est refusé en face caméra ; la barre, elle, reste.
            expect([pose, ligneModele], lieu).toEqual([niveau === "dynamique", false]);
            continue;
          }
          expect(pose, lieu).toBe(ligneModele);
        }
      }
    }
  });

  it("aucun des quatre n'exige un visage filmé, et « verre » est le seul déjà rendu", () => {
    for (const attendu of ATTENDUS) {
      const effet = descripteur(attendu.id);
      expect(effet.exigeVisage && effet.exigeVideoFacecam, attendu.id).toBe(false);
    }
    const prets = IDS_BR_CATALOGUE_V4_V1.filter((id) => descripteur(id).etat === "pret");
    expect(prets).toEqual(["verre"]);
  });

  it("« zoom-mot » est le second effet de portée « coupe », et le seul ajouté ici", () => {
    const coupes = IDS_CATALOGUE.filter((id) => descripteur(id).portee === "coupe");
    expect(coupes).toEqual(["coupe-franche", "zoom-mot"]);
    expect(IDS_BR_CATALOGUE_V4_V1).toContain("zoom-mot");
  });
});

describe("les effets qui exigent un visage filmé", () => {
  it("ne sortent que chez les générateurs filmés", () => {
    const exigeants = CATALOGUE_EFFETS_RYTHME.filter((e) => e.exigeVisage && e.exigeVideoFacecam).map((e) => e.id);
    expect(exigeants.sort()).toEqual(["etape-fond-flou", "mouvement-continu", "zoom-impact"]);
    for (const generateur of GENERATEURS_EFFETS) {
      const filmes = GENERATEURS_FILMES.includes(generateur);
      for (const id of exigeants) {
        const pose = idsDUnGenerateur(generateur).includes(id);
        if (pose) expect(filmes, `${generateur} · ${id}`).toBe(true);
      }
    }
  });

  it("les générateurs filmés en posent au moins un", () => {
    for (const generateur of GENERATEURS_FILMES) {
      const poses = idsDUnGenerateur(generateur).filter((id) => {
        const effet = descripteur(id);
        return effet.exigeVisage && effet.exigeVideoFacecam;
      });
      expect(poses.length, generateur).toBeGreaterThan(0);
    }
  });
});

describe("1080×1920 (9:16) et 1920×1080 (16:9), durée courte (≤ 2 s) et longue", () => {
  const CAS = [
    { nom: "1080×1920 · courte", ratio: "9:16", dureeMs: 2000 },
    { nom: "1080×1920 · longue", ratio: "9:16", dureeMs: 2001 },
    { nom: "1920×1080 · courte", ratio: "16:9", dureeMs: 2000 },
    { nom: "1920×1080 · longue", ratio: "16:9", dureeMs: 2001 },
  ] as const;

  for (const cas of CAS) {
    it(`${cas.nom} : chaque id posé dans la matrice tient le ratio et la durée`, () => {
      for (const id of IDS_POSES) {
        const effet = descripteur(id);
        expect(effet.ratios, `${id} · ${cas.ratio}`).toContain(cas.ratio);
        expect(cas.dureeMs, `${id} · min`).toBeGreaterThanOrEqual(effet.dureeMs.min);
        expect(cas.dureeMs, `${id} · max`).toBeLessThanOrEqual(effet.dureeMs.max);
      }
    });
  }
});

describe("matrice gelée et types exacts", () => {
  it("la matrice, chaque ligne et chaque liste sont gelées", () => {
    expect(Object.isFrozen(EFFETS_PAR_GENERATEUR)).toBe(true);
    for (const generateur of GENERATEURS_EFFETS) {
      const ligne = EFFETS_PAR_GENERATEUR[generateur];
      expect(Object.isFrozen(ligne), generateur).toBe(true);
      for (const niveau of NIVEAUX_ATTENDUS) {
        expect(Object.isFrozen(ligne[niveau]), `${generateur} · ${niveau}`).toBe(true);
      }
    }
    expect(Object.isFrozen(niveauxPermis("facecam"))).toBe(true);
  });

  it("les types exportés sont ceux du contrat de la fiche", () => {
    expectTypeOf(EFFETS_PAR_GENERATEUR).toEqualTypeOf<MatriceEffets>();
    expectTypeOf<MatriceEffets>().toEqualTypeOf<
      Readonly<Record<GenerateurEffets, Readonly<Record<NiveauEffectif, readonly string[]>>>>
    >();
    expectTypeOf<GenerateurEffets>().toEqualTypeOf<(typeof GENERATEURS_EFFETS)[number]>();
    expectTypeOf(niveauxPermis("facecam")).toEqualTypeOf<readonly NiveauEffectif[]>();
    expectTypeOf(niveauParDefaut("facecam")).toEqualTypeOf<NiveauEffectif>();
    expectTypeOf(effetsPermis("facecam", "sobre")).toEqualTypeOf<readonly string[]>();
  });
});
