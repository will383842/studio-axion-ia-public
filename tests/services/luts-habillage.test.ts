/**
 * C6-H9 — inscription des 3 LUT Axion supplémentaires validées sur planche (Q12), par un bouton éteint par défaut.
 * Dépôts en mémoire, aucun accès réseau : on vérifie qu'éteint rien ne s'écrit, qu'allumé les 3 entrent sans jamais
 * écraser un fichier ou un élément existant, et que le second passage ne change rien.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { lutsSupplementairesActives, inscrireLutsSupplementaires } = await import("@/services/luts-habillage");
const { LUTS_AXION_SUPPLEMENTAIRES } = await import("@/donnees/luts-axion-supplementaires");
const { idFichierLut } = await import("@/donnees/luts-axion");
const { REGLAGE_LUTS_SUPPLEMENTAIRES } = await import("@/services/luts-habillage");

const DATE = "2026-11-29T10:00:00.000Z";

beforeEach(() => {
  vi.restoreAllMocks();
  reinitialiserDepots();
});

async function poserReglage(valeur: unknown) {
  await depots().parametres.enregistrer({ id: REGLAGE_LUTS_SUPPLEMENTAIRES, valeur, creeLe: DATE, modifieLe: DATE });
}

describe("lutsSupplementairesActives", () => {
  it("absent, false, \"true\" ou 1 : éteint ; seul true allume", async () => {
    expect(await lutsSupplementairesActives()).toBe(false); // absent
    for (const valeur of [false, "true", 1, "oui", 0, null]) {
      await poserReglage(valeur);
      expect(await lutsSupplementairesActives()).toBe(false);
    }
    await poserReglage(true);
    expect(await lutsSupplementairesActives()).toBe(true);
  });

  it("une lecture en échec vaut éteint", async () => {
    vi.spyOn(depots().parametres, "obtenir").mockRejectedValue(new Error("base indisponible"));
    expect(await lutsSupplementairesActives()).toBe(false);
    expect(await inscrireLutsSupplementaires(DATE)).toEqual({ inscrites: [] });
  });
});

describe("inscrireLutsSupplementaires", () => {
  it("éteint : aucun appel d'écriture", async () => {
    const d = depots();
    const ecrireFichier = vi.spyOn(d.fichiers, "enregistrer");
    const ecrireElement = vi.spyOn(d.elements, "enregistrer");
    for (const valeur of [undefined, false, "true", 1]) {
      if (valeur !== undefined) await poserReglage(valeur);
      expect(await inscrireLutsSupplementaires(DATE)).toEqual({ inscrites: [] });
    }
    expect(ecrireFichier).not.toHaveBeenCalled();
    expect(ecrireElement).not.toHaveBeenCalled();
  });

  it("allumé : les 3 LUT retenues entrent, en `lut` avec `formats: []` et leur `.cube`", async () => {
    await poserReglage(true);
    const r = await inscrireLutsSupplementaires(DATE);
    expect([...r.inscrites].sort()).toEqual(LUTS_AXION_SUPPLEMENTAIRES.map((l) => l.id).sort());
    for (const def of LUTS_AXION_SUPPLEMENTAIRES) {
      const element = await depots().elements.obtenir(def.id);
      expect(element).toMatchObject({
        id: def.id,
        type: "lut",
        nom: def.nom,
        motsCles: def.motsCles,
        formatsParDefaut: [],
        fichierId: idFichierLut(def),
        creeLe: DATE,
        modifieLe: DATE,
      });
      expect(element?.valeur).toMatchObject({ type: "lut", formatFichier: "cube", tailleCube: 65, intensiteParDefaut: def.intensiteParDefaut });
      const fichier = await depots().fichiers.obtenir(idFichierLut(def));
      expect(fichier).toMatchObject({ cleStockage: `/luts/${def.fichier}`, nom: def.fichier, mime: "application/octet-stream", origine: "demo", statut: "pret", creeLe: DATE, modifieLe: DATE });
    }
    // Aucune n'est le défaut d'un format.
    for (const def of LUTS_AXION_SUPPLEMENTAIRES) expect((await depots().elements.obtenir(def.id))?.formatsParDefaut).toEqual([]);
  });

  it("second passage : aucun changement, rien de réinscrit", async () => {
    await poserReglage(true);
    await inscrireLutsSupplementaires(DATE);
    const elementsAvant = await Promise.all(LUTS_AXION_SUPPLEMENTAIRES.map((l) => depots().elements.obtenir(l.id)));
    const fichiersAvant = await Promise.all(LUTS_AXION_SUPPLEMENTAIRES.map((l) => depots().fichiers.obtenir(idFichierLut(l))));
    const r = await inscrireLutsSupplementaires("2027-01-01T00:00:00.000Z");
    expect(r).toEqual({ inscrites: [] });
    expect(await Promise.all(LUTS_AXION_SUPPLEMENTAIRES.map((l) => depots().elements.obtenir(l.id)))).toEqual(elementsAvant);
    expect(await Promise.all(LUTS_AXION_SUPPLEMENTAIRES.map((l) => depots().fichiers.obtenir(idFichierLut(l))))).toEqual(fichiersAvant);
  });

  it("un élément (ou fichier) déjà présent, modifié à la main, reste intact", async () => {
    const def = LUTS_AXION_SUPPLEMENTAIRES[0];
    const manuel = { id: def.id, type: "lut" as const, nom: "Ma LUT à moi", motsCles: ["perso"], valeur: { type: "lut" as const, formatFichier: "cube" as const, tailleCube: 65, intensiteParDefaut: 42 }, licence: { type: "propriete" as const, usageCommercial: true, reseaux: [] }, formatsParDefaut: ["avocat"], marqueId: "marque-axion", creeLe: "2026-01-01T00:00:00.000Z", modifieLe: "2026-01-02T00:00:00.000Z" };
    const fichierManuel = { id: idFichierLut(def), cleStockage: "/luts/mien.cube", nom: "mien.cube", mime: "application/octet-stream", taille: 1, origine: "depot" as const, statut: "pret" as const, creeLe: "2026-01-01T00:00:00.000Z", modifieLe: "2026-01-02T00:00:00.000Z" };
    await depots().elements.enregistrer(manuel);
    await depots().fichiers.enregistrer(fichierManuel);
    await poserReglage(true);
    const r = await inscrireLutsSupplementaires(DATE);
    expect(r.inscrites).not.toContain(def.id);
    expect(r.inscrites).toHaveLength(LUTS_AXION_SUPPLEMENTAIRES.length - 1);
    expect(await depots().elements.obtenir(def.id)).toEqual(manuel);
    expect(await depots().fichiers.obtenir(idFichierLut(def))).toEqual(fichierManuel);
  });
});
