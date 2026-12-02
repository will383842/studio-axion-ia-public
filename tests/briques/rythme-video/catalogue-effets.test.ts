/**
 * FICHE 02 — catalogue des effets du rythme (plan des effets V4), complétée par la fiche br-catalogue-v4-v1.
 *
 * Tests directs, à attente exacte : 25 effets neufs + 2 existants (27 entrées), ids uniques et dans l'ordre du
 * catalogue ; chaque descripteur accepte 1080×1920 (9:16) ET 1920×1080 (16:9), en durée courte (≤ 2 s) et longue ;
 * `dureeMs.min ≤ dureeMs.max` ; les quatre effets dont le rendu existe — `coupe-franche`, `etape-fond-flou`,
 * `nuage-papiers` et `verre` — sont « pret », les 23 autres « a-venir ». Le catalogue et ses objets imbriqués sont
 * gelés, et `effetParId` reste total (id inconnu → `undefined`, jamais d'exception).
 *
 * La fiche br-catalogue-v4-v1 ajoute quatre descripteurs EN FIN de catalogue (`verre`, `feutre`, `barre-temps`,
 * `zoom-mot`) : l'ordre d'origine ne bouge pas d'un rang, et `zoom-mot` n'est ajouté nulle part ailleurs.
 */
import { describe, expect, expectTypeOf, it } from "vitest";
import { CATALOGUE_EFFETS_RYTHME, effetParId } from "@/briques/rythme-video/effets/catalogue";
import type {
  DescripteurEffet,
  EtatEffet,
  FamilleEffet,
  PorteeEffet,
  RatioEffet,
} from "@/briques/rythme-video/effets/contrat";

/**
 * Ordre exact du catalogue : les 23 ids de la fiche 02, puis les quatre descripteurs ajoutés EN FIN par la fiche
 * br-catalogue-v4-v1, dans l'ordre de cette fiche.
 */
const IDS_ATTENDUS = [
  "coupe-franche",
  "pastille-montante",
  "pile-pastilles",
  "mot-emphase",
  "surlignage-groupe",
  "plein-ecran-icone",
  "zoom-impact",
  "mouvement-continu",
  "eventail-cartes",
  "telephone-3d",
  "cadre-vertical",
  "revelation-logo",
  "carte-logo-tournante",
  "carrousel-logos",
  "rangee-logos",
  "capture-fond-flou",
  "nuage-papiers",
  "liste-construite",
  "liste-cascade",
  "noir-blanc-tampon",
  "defile-etiquettes",
  "etape-fond-flou",
  "fin-logo-noir",
  "verre",
  "feutre",
  "barre-temps",
  "zoom-mot",
] as const;

const FAMILLES: readonly FamilleEffet[] = ["T", "C", "P", "V", "L", "F"];
const PORTEES: readonly PorteeEffet[] = ["coupe", "camera", "calque", "plein-cadre", "enveloppe-video"];
const RATIOS: readonly RatioEffet[] = ["9:16", "4:5", "1:1", "16:9"];
const ETATS: readonly EtatEffet[] = ["pret", "a-venir"];

/** Les quatre effets dont le rendu existe déjà (état « pret ») : deux de la fiche 02, deux de br-catalogue-v4-v1. */
const PRETS_ATTENDUS = ["coupe-franche", "etape-fond-flou", "nuage-papiers", "verre"] as const;

describe("catalogue des effets : 27 entrées, ids exacts et uniques", () => {
  it("27 entrées exactement", () => {
    expect(CATALOGUE_EFFETS_RYTHME).toHaveLength(27);
  });

  it("les 27 ids sont ceux des deux fiches, dans l'ordre du catalogue", () => {
    expect(CATALOGUE_EFFETS_RYTHME.map((effet) => effet.id)).toEqual([...IDS_ATTENDUS]);
  });

  it("aucun id en double (25 effets neufs + 2 existants)", () => {
    const ids = CATALOGUE_EFFETS_RYTHME.map((effet) => effet.id);
    expect(new Set(ids).size).toBe(27);
    expect(ids.filter((id) => id.length === 0)).toEqual([]);
  });
});

describe("chaque descripteur respecte le contrat", () => {
  it("famille, portée, état et ratios appartiennent aux unions du contrat", () => {
    for (const effet of CATALOGUE_EFFETS_RYTHME) {
      expect(FAMILLES, effet.id).toContain(effet.famille);
      expect(PORTEES, effet.id).toContain(effet.portee);
      expect(ETATS, effet.id).toContain(effet.etat);
      for (const ratio of effet.ratios) expect(RATIOS, `${effet.id} · ${ratio}`).toContain(ratio);
    }
  });

  it("chaque effet déclare 9:16 ET 16:9", () => {
    for (const effet of CATALOGUE_EFFETS_RYTHME) {
      expect(effet.ratios, effet.id).toContain("9:16");
      expect(effet.ratios, effet.id).toContain("16:9");
    }
  });

  it("dureeMs.min ≤ dureeMs.max, bornes finies et positives", () => {
    for (const effet of CATALOGUE_EFFETS_RYTHME) {
      expect(Number.isFinite(effet.dureeMs.min), effet.id).toBe(true);
      expect(Number.isFinite(effet.dureeMs.max), effet.id).toBe(true);
      expect(effet.dureeMs.min, effet.id).toBeGreaterThanOrEqual(0);
      expect(effet.dureeMs.min, effet.id).toBeLessThanOrEqual(effet.dureeMs.max);
    }
  });

  it("booléens, motsMax et source renseignés", () => {
    for (const effet of CATALOGUE_EFFETS_RYTHME) {
      expect(typeof effet.exigeVisage, effet.id).toBe("boolean");
      expect(typeof effet.exigeVideoFacecam, effet.id).toBe("boolean");
      expect(typeof effet.exigeMotFort, effet.id).toBe("boolean");
      expect(Number.isInteger(effet.motsMax), effet.id).toBe(true);
      expect(effet.motsMax, effet.id).toBeGreaterThanOrEqual(0);
      expect(typeof effet.source, effet.id).toBe("string");
      expect(effet.source.length, effet.id).toBeGreaterThan(0);
    }
  });
});

describe("états : quatre effets sont prêts", () => {
  it("exactement 4 « pret » : coupe-franche, etape-fond-flou, nuage-papiers et verre", () => {
    const prets = CATALOGUE_EFFETS_RYTHME.filter((effet) => effet.etat === "pret").map((effet) => effet.id);
    expect([...prets].sort()).toEqual([...PRETS_ATTENDUS].sort());
    expect(prets).toHaveLength(4);
  });

  it("les 23 autres sont « a-venir »", () => {
    for (const effet of CATALOGUE_EFFETS_RYTHME) {
      const attendu: EtatEffet = (PRETS_ATTENDUS as readonly string[]).includes(effet.id) ? "pret" : "a-venir";
      expect(effet.etat, effet.id).toBe(attendu);
    }
    expect(CATALOGUE_EFFETS_RYTHME.filter((effet) => effet.etat === "a-venir")).toHaveLength(23);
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
    it(`${cas.nom} : chaque effet accepte le ratio et la durée`, () => {
      for (const effet of CATALOGUE_EFFETS_RYTHME) {
        expect(effet.ratios, `${effet.id} · ${cas.ratio}`).toContain(cas.ratio);
        expect(cas.dureeMs, `${effet.id} · min`).toBeGreaterThanOrEqual(effet.dureeMs.min);
        expect(cas.dureeMs, `${effet.id} · max`).toBeLessThanOrEqual(effet.dureeMs.max);
      }
    });
  }
});

describe("effetParId", () => {
  it("rend exactement le descripteur de chaque id connu", () => {
    for (const id of IDS_ATTENDUS) {
      const attendu = CATALOGUE_EFFETS_RYTHME.find((effet) => effet.id === id);
      expect(effetParId(id), id).toBe(attendu);
      expect(effetParId(id)?.id, id).toBe(id);
    }
  });

  it("id inconnu, vide ou clé héritée → undefined", () => {
    for (const id of ["", "n-existe-pas", "Coupe-franche", "coupe_franche", "toString", "constructor", "__proto__", "hasOwnProperty"]) {
      expect(effetParId(id), id).toBeUndefined();
    }
  });

  it("valeur non-chaîne → undefined, jamais d'exception (fonction totale)", () => {
    for (const valeur of [undefined, null, 0, 42, true, {}, [], Symbol("id")]) {
      expect(() => effetParId(valeur as never)).not.toThrow();
      expect(effetParId(valeur as never)).toBeUndefined();
    }
  });
});

describe("catalogue gelé", () => {
  it("le tableau, chaque descripteur, sa durée et ses ratios sont gelés", () => {
    expect(Object.isFrozen(CATALOGUE_EFFETS_RYTHME)).toBe(true);
    for (const effet of CATALOGUE_EFFETS_RYTHME) {
      expect(Object.isFrozen(effet), effet.id).toBe(true);
      expect(Object.isFrozen(effet.dureeMs), effet.id).toBe(true);
      expect(Object.isFrozen(effet.ratios), effet.id).toBe(true);
    }
  });

  it("un descripteur a exactement la forme du contrat", () => {
    expectTypeOf(CATALOGUE_EFFETS_RYTHME).toEqualTypeOf<readonly DescripteurEffet[]>();
    expectTypeOf(effetParId("coupe-franche")).toEqualTypeOf<DescripteurEffet | undefined>();
  });
});
