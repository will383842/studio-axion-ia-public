import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { INDICATION_VOIX_TDB_CENTIMES, prixVoixCentimes, voixTableauDeBord } from "@/services/tableau-de-bord-voix";

const rendue = { audio: "a.mp3", dureeSec: 10, mots: [] };
const tarif = 0.03; // TARIF_VOIX_CENTIMES_PAR_CARACTERE (heygen 0,03 ¢/car, taux 1)
const texte = (n: number) => "a".repeat(n);
const faire = (o: { lecturesMax?: number } = {}) => {
  const lire = vi.fn(async () => rendue);
  const reserver = vi.fn(async () => {});
  const voix = voixTableauDeBord({ lire, reserver, lecturesMax: o.lecturesMax ?? 3, tarifCentimesParCaractere: tarif });
  return { lire, reserver, voix };
};

describe("voix du tableau de bord (G4-09c-a, éteinte)", () => {
  it("a) 156 mots × 7 caractères × 3 lectures = 99 centimes : passe, réservé UNE seule fois", async () => {
    const { lire, reserver, voix } = faire();
    const t = texte(156 * 7);
    expect(prixVoixCentimes(t.length, 3, tarif)).toBe(99);
    expect(await voix.lire(t)).toBe(rendue);
    await voix.lire(t); await voix.lire(t);
    expect(reserver).toHaveBeenCalledTimes(1);
    expect(reserver).toHaveBeenCalledWith({ caracteres: t.length * 3, lectures: 3, centimes: 99 });
    expect(lire).toHaveBeenCalledTimes(3);
  });

  it("b) AUCUN plafond codé (décision du 02/12) : 105 centimes passent, réservés puis lus, jamais refusés", async () => {
    const { lire, reserver, voix } = faire();
    const t = texte(1135); // ⌈1135 × 0,03⌉ = 35 → 105
    expect(prixVoixCentimes(t.length, 3, tarif)).toBe(105);
    await voix.lire(t);
    expect(reserver).toHaveBeenCalledWith({ caracteres: t.length * 3, lectures: 3, centimes: 105 });
    expect(lire).toHaveBeenCalledTimes(1);
  });

  it("c) une lecture de plus que lecturesMax, ou un texte plus long que le réservé : refusé sans lecture", async () => {
    const { lire, voix } = faire({ lecturesMax: 2 });
    await voix.lire(texte(100)); await voix.lire(texte(100));
    await expect(voix.lire(texte(100))).rejects.toThrow(/2 lectures/);
    expect(lire).toHaveBeenCalledTimes(2);
    const b = faire();
    await b.voix.lire(texte(100));
    await expect(b.voix.lire(texte(101))).rejects.toThrow(/plus long/);
    expect(b.lire).toHaveBeenCalledTimes(1);
  });

  it("d) réservation refusée : aucune lecture", async () => {
    const lire = vi.fn(async () => rendue);
    const voix = voixTableauDeBord({ lire, reserver: async () => { throw new Error("non"); }, lecturesMax: 1, tarifCentimesParCaractere: tarif });
    await expect(voix.lire("abc")).rejects.toThrow("non");
    expect(lire).not.toHaveBeenCalled();
  });

  it("g) tarif 0, -0, négatif, NaN, Infinity ; plafond NaN ou négatif ; lecturesMax NaN : refusé, ni lecture ni réservation, message sans montant", async () => {
    const cas: Array<Partial<{ tarif: number; lecturesMax: number }>> = [
      { tarif: 0 }, { tarif: -0 }, { tarif: -0.03 }, { tarif: Number.NaN }, { tarif: Number.POSITIVE_INFINITY },
      { lecturesMax: Number.NaN }, { lecturesMax: Number.POSITIVE_INFINITY },
    ];
    for (const c of cas) {
      const lire = vi.fn(async () => rendue);
      const reserver = vi.fn(async () => {});
      const voix = voixTableauDeBord({ lire, reserver, lecturesMax: c.lecturesMax ?? 3, tarifCentimesParCaractere: c.tarif ?? tarif });
      const erreur = await voix.lire(texte(5000)).then(() => null, (e: Error) => e);
      expect(erreur, JSON.stringify(c)).not.toBeNull();
      expect(erreur!.message).not.toMatch(/\d|centime/);
      expect(lire).not.toHaveBeenCalled();
      expect(reserver).not.toHaveBeenCalled();
    }
  });

  it("h) l'arrondi est au-dessus (⌈ ⌉) : 1 115 car. × 3 lectures = 102 (et non 99), calculé puis réservé tel quel", async () => {
    expect(prixVoixCentimes(1115, 3, tarif)).toBe(102); // 33,45 → 34 ; un arrondi au plus proche donnerait 33 → 99
    const { reserver, voix } = faire();
    await voix.lire(texte(1115));
    expect(reserver).toHaveBeenCalledWith({ caracteres: 1115 * 3, lectures: 3, centimes: 102 });
  });

  it("i) deux lire() simultanés : réservé une seule fois, lu deux fois", async () => {
    const { lire, reserver, voix } = faire();
    await Promise.all([voix.lire(texte(100)), voix.lire(texte(100))]);
    expect(reserver).toHaveBeenCalledTimes(1);
    expect(lire).toHaveBeenCalledTimes(2);
  });

  it("e) aucun plafond en euros codé : 100 centimes = simple indication d'orientation, rien ne la compare au prix", () => {
    expect(INDICATION_VOIX_TDB_CENTIMES).toBe(100);
    const source = readFileSync(join(__dirname, "..", "..", "src", "services", "tableau-de-bord-voix.ts"), "utf8");
    expect(source).toMatch(/AUCUN plafond en euros codé/);
    expect(source).not.toMatch(/plafondCentimes/);
  });

  it("f) éteint : aucun importeur ; le module ne lit aucun réglage, ne cite ni crédits, ni porte d'argent, ni montage-donnees", () => {
    const racine = join(__dirname, "..", "..", "src");
    const fichiers: string[] = [];
    const parcourir = (d: string) => { for (const n of readdirSync(d)) { const f = join(d, n); if (statSync(f).isDirectory()) parcourir(f); else if (/\.(ts|tsx)$/.test(n)) fichiers.push(f); } };
    parcourir(racine);
    expect(fichiers.filter((f) => !f.endsWith("tableau-de-bord-voix.ts") && readFileSync(f, "utf8").includes("tableau-de-bord-voix")).map((f) => f.slice(racine.length - 3))).toEqual(["src/services/tableau-de-bord-branchements.ts"]);
    const source = readFileSync(join(racine, "services", "tableau-de-bord-voix.ts"), "utf8");
    expect(source).not.toMatch(/lireParametre|credits|verifierEtReserver|verifierBudget|depenser|montage-donnees/);
    expect(source).not.toMatch(/^\s*import /m);
  });
});
