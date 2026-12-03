/**
 * FICHE 01 — contrat des effets et table des niveaux (plan des effets V4).
 * Tests directs, à attente exacte : table complète 4 crans × 3 échelles, valeurs inconnues, `undefined`, totalité
 * (jamais d'exception), puis forme exacte du contrat sur 1080×1920 (9:16) et 1920×1080 (16:9), durée courte (≤ 2 s)
 * et longue (> 2 s), membres des unions et bornes.
 */
import { describe, expect, expectTypeOf, it } from "vitest";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import type { NiveauIntensite } from "@/briques/intensite/types";
import type { Rythme } from "@/briques/realisation";
import {
  niveauDepuisDosage,
  versNiveauIntensite,
  versRythmeRealisation,
  type NiveauEffectif,
} from "@/briques/rythme-video/correspondances";
import type {
  DescripteurEffet,
  EtatEffet,
  FamilleEffet,
  InstantRythme,
  PoseEffet,
  PorteeEffet,
  RatioEffet,
} from "@/briques/rythme-video/effets/contrat";

interface LigneTable {
  cran: DosageMotion;
  rythme: NiveauEffectif;
  realisation: Rythme;
  intensite: NiveauIntensite;
}

/** Les quatre crans du dosage et leur traduction sur les trois échelles. */
const TABLE: readonly LigneTable[] = [
  { cran: "aucun", rythme: "aucun", realisation: "sobre", intensite: "sobre" },
  { cran: "sobre", rythme: "sobre", realisation: "sobre", intensite: "sobre" },
  { cran: "equilibre", rythme: "standard", realisation: "equilibre", intensite: "equilibre" },
  { cran: "dynamique", rythme: "dynamique", realisation: "dynamique", intensite: "tres-dynamique" },
];

const ECHELLES = ["rythme", "realisation", "intensite"] as const;
type Echelle = (typeof ECHELLES)[number];

/** Enchaîne le cran → niveau de rythme → échelle visée. */
function lireEchelle(echelle: Echelle, cran: unknown): string {
  const niveau = niveauDepuisDosage(cran);
  switch (echelle) {
    case "rythme":
      return niveau;
    case "realisation":
      return versRythmeRealisation(niveau);
    case "intensite":
      return versNiveauIntensite(niveau);
  }
}

function attendu(ligne: LigneTable, echelle: Echelle): string {
  switch (echelle) {
    case "rythme":
      return ligne.rythme;
    case "realisation":
      return ligne.realisation;
    case "intensite":
      return ligne.intensite;
  }
}

describe("table complète 4 crans × 3 échelles", () => {
  for (const ligne of TABLE) {
    for (const echelle of ECHELLES) {
      it(`${ligne.cran} → ${echelle} = ${attendu(ligne, echelle)}`, () => {
        expect(lireEchelle(echelle, ligne.cran)).toBe(attendu(ligne, echelle));
      });
    }
  }

  it("les quatre crans sont couverts sans doublon (4 × 3 = 12 traductions)", () => {
    expect(TABLE).toHaveLength(4);
    expect(ECHELLES).toHaveLength(3);
    expect(new Set(TABLE.map((l) => l.cran)).size).toBe(4);
  });
});

describe("valeur inconnue", () => {
  it("cran inconnu sans générateur → « standard »", () => {
    expect(niveauDepuisDosage("inconnu")).toBe("standard");
    expect(niveauDepuisDosage("")).toBe("standard");
    expect(niveauDepuisDosage("AUCUN")).toBe("standard");
  });

  it("cran inconnu → « standard », même avec un générateur connu (la fiche ne lit pas son profil)", () => {
    expect(niveauDepuisDosage("inconnu", "facecam")).toBe("standard");
    expect(niveauDepuisDosage("inconnu", "avocat")).toBe("standard");
    expect(niveauDepuisDosage("inconnu", "facecam-animee")).toBe("standard");
    expect(niveauDepuisDosage("inconnu", "generateur-inexistant")).toBe("standard");
  });

  it("la table prime sur le défaut et sur le générateur", () => {
    expect(niveauDepuisDosage("sobre", "avocat", "dynamique")).toBe("sobre");
    expect(niveauDepuisDosage("equilibre", "avocat")).toBe("standard");
    expect(niveauDepuisDosage("dynamique", "avocat", "sobre")).toBe("dynamique");
    expect(niveauDepuisDosage("aucun", "facecam", "dynamique")).toBe("aucun");
  });

  it("le défaut explicite valide l'emporte sur le repli « standard »", () => {
    expect(niveauDepuisDosage("inconnu", "avocat", "dynamique")).toBe("dynamique");
    expect(niveauDepuisDosage("inconnu", undefined, "sobre")).toBe("sobre");
  });

  it("un défaut invalide retombe sur « standard »", () => {
    expect(niveauDepuisDosage("inconnu", undefined, "inconnu" as never)).toBe("standard");
    expect(niveauDepuisDosage("inconnu", undefined, null as never)).toBe("standard");
    expect(niveauDepuisDosage("inconnu", undefined, 42 as never)).toBe("standard");
    expect(niveauDepuisDosage("inconnu", "avocat", "toString" as never)).toBe("standard");
  });

  it("ne lit pas les clés héritées d'Object.prototype", () => {
    for (const cle of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
      expect(niveauDepuisDosage(cle)).toBe("standard");
      expect(niveauDepuisDosage(cle, "avocat")).toBe("standard");
      expect(niveauDepuisDosage(cle, "avocat", "dynamique")).toBe("dynamique");
    }
  });

  it("valeur inconnue sur les échelles de réalisation et d'intensité → « sobre »", () => {
    expect(versRythmeRealisation("inconnu")).toBe("sobre");
    expect(versNiveauIntensite("inconnu")).toBe("sobre");
    expect(versRythmeRealisation("AUCUN")).toBe("sobre");
    expect(versNiveauIntensite("TRES-DYNAMIQUE")).toBe("sobre");
  });
});

describe("undefined", () => {
  it("cran absent → « standard », même avec un générateur connu", () => {
    expect(niveauDepuisDosage(undefined)).toBe("standard");
    expect(niveauDepuisDosage(undefined, "facecam-animee")).toBe("standard");
    expect(niveauDepuisDosage(undefined, "avocat")).toBe("standard");
  });

  it("cran absent et défaut explicite → le défaut", () => {
    expect(niveauDepuisDosage(undefined, undefined, "dynamique")).toBe("dynamique");
    expect(niveauDepuisDosage(undefined, "avocat", "standard")).toBe("standard");
  });

  it("niveau absent sur les échelles de réalisation et d'intensité → « sobre »", () => {
    expect(versRythmeRealisation(undefined)).toBe("sobre");
    expect(versNiveauIntensite(undefined)).toBe("sobre");
  });

  it("null se comporte comme absent", () => {
    expect(niveauDepuisDosage(null)).toBe("standard");
    expect(versRythmeRealisation(null)).toBe("sobre");
    expect(versNiveauIntensite(null)).toBe("sobre");
  });
});

describe("fonctions totales : jamais d'exception", () => {
  const VALEURS: readonly unknown[] = [
    null,
    undefined,
    0,
    1,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    true,
    false,
    "",
    "inconnu",
    "AUCUN",
    "toString",
    {},
    [],
    Symbol("valeur"),
  ];
  const NIVEAUX: readonly NiveauEffectif[] = ["aucun", "sobre", "standard", "dynamique"];

  it("niveauDepuisDosage accepte n'importe quelle valeur (cran, générateur, défaut) et rend un niveau connu", () => {
    for (const valeur of VALEURS) {
      let resultat: NiveauEffectif | undefined;
      expect(() => {
        resultat = niveauDepuisDosage(valeur, valeur, valeur as never);
      }).not.toThrow();
      expect(NIVEAUX).toContain(resultat);
    }
  });

  it("un générateur non-chaîne ne lève pas et ne change pas le repli", () => {
    for (const valeur of VALEURS) {
      expect(() => niveauDepuisDosage("inconnu", valeur)).not.toThrow();
      expect(niveauDepuisDosage("inconnu", valeur)).toBe("standard");
    }
  });

  it("versRythmeRealisation et versNiveauIntensite acceptent n'importe quelle valeur", () => {
    for (const valeur of VALEURS) {
      expect(() => versRythmeRealisation(valeur)).not.toThrow();
      expect(() => versNiveauIntensite(valeur)).not.toThrow();
      expect(["sobre", "equilibre", "dynamique"]).toContain(versRythmeRealisation(valeur));
      expect(["sobre", "equilibre", "tres-dynamique"]).toContain(versNiveauIntensite(valeur));
    }
  });

  it("déterministe : deux appels identiques rendent la même valeur", () => {
    expect(niveauDepuisDosage("equilibre")).toBe(niveauDepuisDosage("equilibre"));
    expect(versRythmeRealisation("standard")).toBe(versRythmeRealisation("standard"));
    expect(versNiveauIntensite("dynamique")).toBe(versNiveauIntensite("dynamique"));
  });
});

/* --- Contrat des effets : types exacts, unions complètes, deux résolutions et durées réelles ------------------ */

const COURT: { min: number; max: number } = { min: 200, max: 2000 };
const LONG: { min: number; max: number } = { min: 2001, max: 8000 };

function descripteurRef(
  id: string,
  famille: FamilleEffet,
  portee: PorteeEffet,
  ratio: RatioEffet,
  dureeMs: { min: number; max: number },
  etat: EtatEffet = "pret",
): DescripteurEffet {
  return {
    id,
    famille,
    portee,
    dureeMs,
    ratios: [ratio],
    exigeVisage: true,
    exigeVideoFacecam: true,
    exigeMotFort: false,
    motsMax: 4,
    etat,
    source: "fiche-01-contrat-effets",
  };
}

describe("contrat des effets : unions exactes et membres couverts", () => {
  it("fixe les quatre unions exactement (tuerait la suppression d'un membre)", () => {
    expectTypeOf<FamilleEffet>().toEqualTypeOf<"T" | "C" | "P" | "V" | "L" | "F">();
    expectTypeOf<PorteeEffet>().toEqualTypeOf<
      "coupe" | "camera" | "calque" | "plein-cadre" | "enveloppe-video"
    >();
    expectTypeOf<RatioEffet>().toEqualTypeOf<"9:16" | "4:5" | "1:1" | "16:9">();
    expectTypeOf<EtatEffet>().toEqualTypeOf<"pret" | "a-venir">();
  });

  it("fixe la forme exacte des trois interfaces", () => {
    expectTypeOf<DescripteurEffet>().toEqualTypeOf<{
      id: string;
      famille: FamilleEffet;
      portee: PorteeEffet;
      dureeMs: { min: number; max: number };
      ratios: RatioEffet[];
      exigeVisage: boolean;
      exigeVideoFacecam: boolean;
      exigeMotFort: boolean;
      motsMax: number;
      etat: EtatEffet;
      source: string;
    }>();
    expectTypeOf<PoseEffet>().toEqualTypeOf<{
      effetId: string;
      debutMs: number;
      finMs: number;
      motIndex: number;
      zone: string;
    }>();
    expectTypeOf<InstantRythme>().toEqualTypeOf<{
      tMs: number;
      motIndex: number;
      force: "coupe" | "accent";
    }>();
  });

  it("chaque famille et chaque portée sont représentables dans un descripteur", () => {
    const familles = ["T", "C", "P", "V", "L", "F"] as const satisfies readonly FamilleEffet[];
    const portees = [
      "coupe",
      "camera",
      "calque",
      "plein-cadre",
      "enveloppe-video",
    ] as const satisfies readonly PorteeEffet[];
    expect(familles).toHaveLength(6);
    expect(portees).toHaveLength(5);
    for (const famille of familles) {
      for (const portee of portees) {
        const d = descripteurRef(`ref-${famille}-${portee}`, famille, portee, "1:1", COURT);
        expect(d.famille).toBe(famille);
        expect(d.portee).toBe(portee);
      }
    }
  });

  it("chaque ratio et chaque état sont représentables dans un descripteur", () => {
    const ratios = ["9:16", "4:5", "1:1", "16:9"] as const satisfies readonly RatioEffet[];
    const etats = ["pret", "a-venir"] as const satisfies readonly EtatEffet[];
    expect(ratios).toHaveLength(4);
    expect(etats).toHaveLength(2);
    for (const ratio of ratios) {
      for (const etat of etats) {
        const d = descripteurRef(`ref-${ratio}-${etat}`, "C", "camera", ratio, LONG, etat);
        expect(d.ratios).toContain(ratio);
        expect(d.etat).toBe(etat);
      }
    }
  });
});

describe("contrat des effets : 1080×1920 (9:16) et 1920×1080 (16:9), durée courte et longue", () => {
  const REF_1080_1920_COURT = descripteurRef("effet-1080x1920-court", "C", "camera", "9:16", COURT);
  const REF_1080_1920_LONG = descripteurRef("effet-1080x1920-long", "C", "camera", "9:16", LONG);
  const REF_1920_1080_COURT = descripteurRef("effet-1920x1080-court", "P", "plein-cadre", "16:9", COURT);
  const REF_1920_1080_LONG = descripteurRef("effet-1920x1080-long", "P", "plein-cadre", "16:9", LONG);

  const CAS = [
    { nom: "1080×1920 court", d: REF_1080_1920_COURT, ratio: "9:16", court: true },
    { nom: "1080×1920 long", d: REF_1080_1920_LONG, ratio: "9:16", court: false },
    { nom: "1920×1080 court", d: REF_1920_1080_COURT, ratio: "16:9", court: true },
    { nom: "1920×1080 long", d: REF_1920_1080_LONG, ratio: "16:9", court: false },
  ] as const;

  for (const c of CAS) {
    it(`${c.nom} respecte le contrat`, () => {
      expect(c.d.ratios).toContain(c.ratio);
      expect(c.d.dureeMs.min).toBeGreaterThanOrEqual(0);
      expect(c.d.dureeMs.max).toBeGreaterThanOrEqual(c.d.dureeMs.min);
      if (c.court) expect(c.d.dureeMs.max).toBeLessThanOrEqual(2000);
      else expect(c.d.dureeMs.min).toBeGreaterThan(2000);
      expect(typeof c.d.exigeVisage).toBe("boolean");
      expect(typeof c.d.exigeVideoFacecam).toBe("boolean");
      expect(typeof c.d.exigeMotFort).toBe("boolean");
      expect(c.d.motsMax).toBeGreaterThanOrEqual(0);
      expect(["pret", "a-venir"]).toContain(c.d.etat);
      expect(c.d.source.length).toBeGreaterThan(0);
    });
  }

  it("une pose relie un effet à ses bornes, son mot et sa zone", () => {
    const pose: PoseEffet = {
      effetId: "effet-1080x1920-court",
      debutMs: 500,
      finMs: 1800,
      motIndex: 3,
      zone: "bas",
    };
    expect(pose.finMs).toBeGreaterThan(pose.debutMs);
    expect(pose.motIndex).toBe(3);
    expect(pose.zone).toBe("bas");
  });

  it("un instant de rythme porte une force « coupe » ou « accent »", () => {
    const instants: InstantRythme[] = [
      { tMs: 0, motIndex: 0, force: "coupe" },
      { tMs: 1200, motIndex: 2, force: "accent" },
    ];
    expect(instants.map((i) => i.force)).toEqual(["coupe", "accent"]);
  });
});

describe("bornes du contrat", () => {
  const BASE = descripteurRef("ref", "C", "camera", "9:16", COURT);

  it("durée nulle, min = max et ratios vide restent descriptibles", () => {
    const nulle: DescripteurEffet = {
      ...BASE,
      id: "",
      source: "",
      dureeMs: { min: 0, max: 0 },
      motsMax: 0,
      ratios: [],
    };
    const egales: DescripteurEffet = { ...BASE, dureeMs: { min: 2000, max: 2000 } };
    expect(nulle.dureeMs).toEqual({ min: 0, max: 0 });
    expect(nulle.motsMax).toBe(0);
    expect(nulle.ratios).toEqual([]);
    expect(nulle.id).toBe("");
    expect(nulle.source).toBe("");
    expect(egales.dureeMs.min).toBe(egales.dureeMs.max);
  });

  it("min > max et motsMax au maximum restent représentables (contrat de types, sans validation)", () => {
    const inversee: DescripteurEffet = { ...BASE, dureeMs: { min: 3000, max: 1000 } };
    const maxMots: DescripteurEffet = { ...BASE, motsMax: Number.MAX_SAFE_INTEGER };
    expect(inversee.dureeMs.min).toBeGreaterThan(inversee.dureeMs.max);
    expect(maxMots.motsMax).toBe(Number.MAX_SAFE_INTEGER);
  });
});
