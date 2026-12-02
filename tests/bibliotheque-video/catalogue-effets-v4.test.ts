/**
 * EFFETS-V4 (fiche 24 du plan des effets V4) : une capacité du catalogue de la bibliothèque par effet du catalogue du
 * rythme, sauf `coupe-franche` et `etape-fond-flou` (les deux seuls `pret`). Toutes `prevu`, chantier « EFFETS-V4 »,
 * décision « Allumage Williams » : inscrites, jamais permises, aucun profil ne les connaît.
 *
 * La fiche écrit « effet.<id> » ; `effet` n'est pas une des 14 familles (`FAMILLES_CAPACITE`) et `LigneCatalogue.id`
 * est un `IdCapacite` : la famille retenue est `rythme`, le suffixe est l'id de l'effet recopié tel quel.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOGUE_CAPACITES, ID, ligneCapacite } from "@/briques/bibliotheque-video/catalogue";
import { LIGNES_EFFETS_V4 } from "@/briques/bibliotheque-video/catalogue/effets-v4";
import { porteCapacite } from "@/briques/bibliotheque-video/moteur";
import { estIdCapacite, familleDe } from "@/briques/bibliotheque-video/noms";
import { PROFILS_DU_CODE, profilNeutre } from "@/briques/bibliotheque-video/profils";
import { CATALOGUE_EFFETS_RYTHME } from "@/briques/rythme-video/effets/catalogue";
import type { IdCapacite } from "@/briques/bibliotheque-video/types";

const RACINE = process.cwd();
const FICHIER = join(RACINE, "src/briques/bibliotheque-video/catalogue/effets-v4.ts");

/** Clé camelCase d'un identifiant, comme la table `ID` de noms.ts (« rythme.telephone-3d » → « rythmeTelephone3d »). */
function camel(id: string): string {
  const [premier, ...autres] = id.split(/[.-]/);
  return premier + autres.map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join("");
}

/**
 * Règle de la fiche : une capacité par effet du catalogue du rythme, SAUF ceux qui sont déjà `pret`. L'exclusion se
 * lit sur l'état, jamais sur une paire de noms recopiée des deux côtés : un troisième effet passé à `pret` fait
 * tomber les tests (a), (c) et (d) — la capacité en trop est détectée — au lieu de passer inaperçu.
 */
const IDS_ATTENDUS: string[] = CATALOGUE_EFFETS_RYTHME
  .filter((effet) => effet.etat !== "pret")
  .map((effet) => `rythme.${effet.id}`);

/** Les clés camelCase attendues dans `ID`, dans l'ordre du catalogue du rythme. */
const CLES_ATTENDUES: string[] = IDS_ATTENDUS.map(camel);

/** Les deux seuls effets `pret` du catalogue du rythme, recopiés de la fiche : ils ne reçoivent AUCUNE capacité. */
const SANS_CAPACITE = ["coupe-franche", "etape-fond-flou"];

/** Les effets `pret` réellement lus dans le catalogue : la fiche n'en admet que les deux ci-dessus. */
const EFFETS_PRETS: string[] = CATALOGUE_EFFETS_RYTHME
  .filter((effet) => effet.etat === "pret")
  .map((effet) => effet.id);

const PROFILS = [...Object.values(PROFILS_DU_CODE), profilNeutre("podcast")];
const FORMATS = [...Object.keys(PROFILS_DU_CODE), "podcast", "inconnu"];

describe("EFFETS-V4 · capacités du catalogue", () => {
  it("(a) une capacité par effet du rythme, sauf les deux `pret`, dans l'ordre du catalogue", () => {
    expect(SANS_CAPACITE).toHaveLength(2);
    expect(EFFETS_PRETS).toEqual(SANS_CAPACITE); // lus sur l'état : un troisième `pret` fait tomber ce test
    expect(IDS_ATTENDUS).toHaveLength(CATALOGUE_EFFETS_RYTHME.length - 2);
    expect(IDS_ATTENDUS).toHaveLength(21);
    expect(LIGNES_EFFETS_V4.map((l) => l.id)).toEqual(IDS_ATTENDUS);
  });

  it("(b) chaque id : une fois dans ID (clé camelCase), une fois au catalogue, état prevu, chantier et décision exacts", () => {
    for (const id of IDS_ATTENDUS) {
      expect(estIdCapacite(id), id).toBe(true);
      expect(familleDe(id as IdCapacite), id).toBe("rythme");
      expect((ID as Record<string, string>)[camel(id)], id).toBe(id);
      expect(Object.values(ID).filter((v) => v === id), id).toHaveLength(1);
      expect(CATALOGUE_CAPACITES.filter((l) => l.id === id), id).toHaveLength(1);
      expect(ligneCapacite(id as IdCapacite)?.etat, id).toBe("prevu");
      expect(ligneCapacite(id as IdCapacite)?.chantier, id).toBe("EFFETS-V4");
      expect(ligneCapacite(id as IdCapacite)?.decision, id).toBe("Allumage Williams");
      expect(ligneCapacite(id as IdCapacite)?.note, id).toBeUndefined();
    }
  });

  it("(c) unicité : les 21 ids sont distincts, et le catalogue entier reste sans doublon", () => {
    expect(new Set(IDS_ATTENDUS).size).toBe(21);
    const ids = CATALOGUE_CAPACITES.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => IDS_ATTENDUS.includes(id))).toHaveLength(21);
  });

  it("(d) les effets `pret` — les deux de la fiche, et eux seuls — ne reçoivent aucune capacité", () => {
    expect(EFFETS_PRETS).toEqual(SANS_CAPACITE);
    for (const effet of EFFETS_PRETS) {
      expect(CATALOGUE_EFFETS_RYTHME.find((e) => e.id === effet)?.etat, effet).toBe("pret");
      expect(CATALOGUE_CAPACITES.some((l) => l.id.endsWith(effet)), effet).toBe(false);
      expect(Object.values(ID).some((v) => v.endsWith(effet)), effet).toBe(false);
    }
  });

  it("(e) aucune ligne permise : ni `permis`, ni état prod, demande, coulisse ou absent ; tableaux gelés", () => {
    for (const l of LIGNES_EFFETS_V4) {
      expect("permis" in l).toBe(false);
      expect(l.etat).toBe("prevu");
      expect(l.chantier).toBe("EFFETS-V4");
      expect(l.decision).toBe("Allumage Williams");
    }
    expect(Object.isFrozen(LIGNES_EFFETS_V4)).toBe(true);
    expect(LIGNES_EFFETS_V4).toHaveLength(21);
  });

  // `porteCapacite` lit la règle du profil figé, PAS l'état du catalogue : un profil permissif qui listerait un de
  // ces ids `prevu` verrait la porte le déclarer permis. L'invariant « prevu ⇒ refusé » vient donc de l'absence de
  // ces ids dans TOUS les profils du code (vérifiée ci-dessous), pas de la porte elle-même — on ne peut pas exiger
  // d'elle ce qu'elle ne lit pas sans modifier `moteur.ts`, hors fiche.
  it("(f) aucun profil modifié : aucun des 21 ids n'est listé dans les profils du code, donc la porte refuse", () => {
    for (const p of PROFILS) {
      for (const id of IDS_ATTENDUS) {
        expect(Object.hasOwn(p.capacites, id), `${p.id} ${id}`).toBe(false);
        expect(p.capacites[id as IdCapacite]?.permis === true, `${p.id} ${id}`).toBe(false);
      }
    }
    for (const formatId of FORMATS) {
      const profil = PROFILS_DU_CODE[formatId] ?? profilNeutre(formatId);
      const entree = { bibliothequeVideo: { version: "bibliotheque-video/1", profil, recents: [], graine: "g", figeeLe: "2026-11-16T00:00:00.000Z" } };
      for (const id of IDS_ATTENDUS) {
        expect(porteCapacite({}, id as IdCapacite)).toEqual({ bibliotheque: false });
        const r = porteCapacite(entree, id as IdCapacite);
        expect(r.bibliotheque === true ? r.permis : false, `${formatId} ${id}`).toBe(false);
      }
    }
  });

  // Ce test lit les MÉTADONNÉES du catalogue du rythme : il ne rend rien. La règle commune « chaque effet est testé
  // en 1080×1920 (9:16) ET 1920×1080 (16:9), durée courte (≤ 2 s) et longue » se vérifie à l'implémentation de
  // chaque effet (fiches d'effet), pas à l'inscription des capacités — cette fiche-ci n'exige que présence, état
  // `prevu` et unicité des ids.
  //
  // Les bornes sont INCLUSES (2000 ms admissible) : les comparateurs passent par deux fonctions exercées aussi sur
  // des valeurs synthétiques à exactement 2000 ms puis 2001/1999 ms, sinon un `<=` muté en `<` (ou `>=` en `>`)
  // resterait invisible — aucun effet du catalogue n'a `min` ou `max` à 2000.
  it("(g) métadonnées du catalogue du rythme : les 21 effets déclarent 9:16 et 16:9, et une plage encadrant 2 s", () => {
    const effets = CATALOGUE_EFFETS_RYTHME.filter((e) => e.etat !== "pret");
    expect(effets.map((e) => `rythme.${e.id}`)).toEqual(IDS_ATTENDUS); // exactement les 21 qui reçoivent une capacité

    const admetPoseCourte = (e: { dureeMs: { min: number; max: number } }) => e.dureeMs.min <= 2000;
    const admetPoseLongue = (e: { dureeMs: { min: number; max: number } }) => e.dureeMs.max >= 2000;
    expect(admetPoseCourte({ dureeMs: { min: 2000, max: 2000 } })).toBe(true); // 2000 ms : borne incluse
    expect(admetPoseCourte({ dureeMs: { min: 2001, max: 2000 } })).toBe(false);
    expect(admetPoseLongue({ dureeMs: { min: 2000, max: 2000 } })).toBe(true); // 2000 ms : borne incluse
    expect(admetPoseLongue({ dureeMs: { min: 2000, max: 1999 } })).toBe(false);

    for (const effet of effets) {
      expect(effet.ratios, effet.id).toContain("9:16");
      expect(effet.ratios, effet.id).toContain("16:9");
      expect(admetPoseCourte(effet), effet.id).toBe(true); // une pose courte (≤ 2 s) est admissible
      expect(admetPoseLongue(effet), effet.id).toBe(true); // une pose longue aussi
    }
  });

  it("(h) le fichier neuf est pur : ids lus dans noms.ts, aucun service, aucune horloge, aucun hasard", () => {
    const source = readFileSync(FICHIER, "utf8");
    const code = source.split("\n").filter((l) => !/^\s*(\*|\/\*|\/\/)/.test(l)).join("\n");
    expect(code).not.toMatch(/["'`]rythme\./); // aucun identifiant de capacité écrit en dur
    for (const mot of [
      "@/services/", "studio-rendu", "node:", "process.",
      // Horloge, réseau, hasard et ordonnancement : la recherche littérale est complétée par les formes calculées
      // (`globalThis`, `performance`, minuteries) qu'un mutant pourrait préférer aux globaux directs.
      "Math.random", "Date", "fetch", "performance", "setTimeout", "setInterval", "queueMicrotask",
      "requestAnimationFrame", "crypto", "globalThis",
    ]) {
      expect(source.includes(mot), mot).toBe(false);
    }
    const imports = source.split("\n").filter((l) => /^\s*import\b/.test(l)).map((l) => l.match(/from\s+"([^"]+)"/)?.[1]);
    expect(imports).toEqual(["../noms", "./types"]);
  });

  it("(i) docs/bibliotheque-video.md (généré) cite les 21 ids", () => {
    const doc = readFileSync(join(RACINE, "docs/bibliotheque-video.md"), "utf8");
    for (const id of IDS_ATTENDUS) expect(doc, id).toContain(`\`${id}\``);
  });

  // Convention du fichier (chantiers 10 et 11, C11-C2-a) : la fiche ajoute ses noms EN FIN de table, d'un seul
  // bloc, dans l'ordre du catalogue. Sans cette garde, déplacer ou intercaler les 21 lignes ne casse rien :
  // noms.test.ts compare des ensembles, catalogue.test.ts aussi.
  it("(j) les 21 clés sont inscrites en fin de table `ID`, d'un bloc et dans l'ordre du catalogue du rythme", () => {
    expect(CLES_ATTENDUES).toHaveLength(21);
    expect(Object.keys(ID).slice(-21)).toEqual(CLES_ATTENDUES);
    expect(Object.keys(ID).filter((cle) => CLES_ATTENDUES.includes(cle))).toEqual(CLES_ATTENDUES);
  });
});
