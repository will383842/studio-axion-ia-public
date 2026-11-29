// [TIERS-L1] Heures pleines DeepSeek, prix et choix du fournisseur. Dates UTC fixes, aucun réseau.
import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  estPleine, deepseekAutorise, prochaineFenetre, prixDeepseek, prixDeepinfra, coutEstime, soldeOk, choisir,
  JOURS_PLEINS_EXTRA, MARGE_CODER, MARGE_PR, MODELES_DEEPINFRA_PERMIS, PROFIL_DEFAUT, PRIX_DEEPSEEK_REPLI,
  RAISONS_PERMISES, anneeCouverte,
} from "../../outils/gardes/heures-tiers.mjs";

const SOURCE = path.resolve(__dirname, "../../outils/gardes/heures-tiers.mjs");
const V = JSON.parse(fs.readFileSync(path.resolve(__dirname, "heures-tiers.vecteurs.json"), "utf8"));
const D = (s: string) => new Date(s);

describe("vecteurs communs", () => {
  it("estPleine : bornes", () => {
    for (const [d, v] of V.estPleine) expect([d, estPleine(D(d))]).toEqual([d, v]);
  });
  it("deepseekAutorise sur 85 minutes", () => {
    for (const [d, m, v] of V.deepseekAutorise_85) expect([d, m, deepseekAutorise(D(d), m)]).toEqual([d, m, v]);
  });
  it("deepseekAutorise sur MARGE_CODER", () => {
    expect(MARGE_CODER).toBe(90);
    for (const [d, m, v] of V.deepseekAutorise_90) expect([d, m, deepseekAutorise(D(d), m)]).toEqual([d, m, v]);
  });
  it("prochaineFenetre", () => {
    for (const [d, m, r] of V.prochaineFenetre_90) expect([d, prochaineFenetre(D(d), m)?.toISOString().replace(".000", "")]).toEqual([d, r]);
  });
  it("changements d'heure : le dimanche est creux toute la journée, le lundi suivant 01:00 est plein", () => {
    for (const j of V.changementsHeure) {
      for (let h = 0; h < 24; h++) for (const mn of [0, 30, 59]) expect(estPleine(D(`${j.dimanche}T${String(h).padStart(2, "0")}:${String(mn).padStart(2, "0")}:00Z`))).toBe(false);
      expect(estPleine(D(j.lundi01))).toBe(true);
    }
  });
  it("prixDeepinfra", () => {
    for (const c of V.prixDeepinfra) {
      const r = prixDeepinfra(c.json);
      if (c.attendu === null) expect([c.nom, r]).toEqual([c.nom, null]);
      else {
        expect(r).not.toBeNull();
        expect(r!.entree).toBeCloseTo(c.attendu.entree, 9);
        expect(r!.cache).toBeCloseTo(c.attendu.cache, 9);
        expect(r!.sortie).toBeCloseTo(c.attendu.sortie, 9);
      }
    }
  });
  it("choisir : tous les cas", () => {
    expect(V.choisir.length).toBeGreaterThan(40);
    for (const c of V.choisir) {
      const r = choisir(c.entree);
      expect([c.nom, r.decision, r.fournisseur, r.raison]).toEqual([c.nom, c.attendu.decision, c.attendu.fournisseur, c.attendu.raison]);
      if (r.raison) expect(RAISONS_PERMISES).toContain(r.raison);
    }
  });
});

describe("heures pleines", () => {
  afterEach(() => { JOURS_PLEINS_EXTRA[2026] = []; });
  it("un samedi ouvré injecté est traité comme un lundi-vendredi", () => {
    expect(estPleine(D("2026-12-05T07:00:00Z"))).toBe(false);
    JOURS_PLEINS_EXTRA[2026] = ["2026-12-05"];
    expect(estPleine(D("2026-12-05T07:00:00Z"))).toBe(true);
    expect(estPleine(D("2026-12-05T11:00:00Z"))).toBe(false);
  });
  it("les listes livrées sont vides (rien de deviné) et les années 2026 et 2027 sont couvertes", () => {
    expect(JOURS_PLEINS_EXTRA[2027]).toEqual([]);
    expect(anneeCouverte(D("2027-05-01T00:00:00Z"))).toBe(true);
    expect(anneeCouverte(D("2028-05-01T00:00:00Z"))).toBe(false);
  });
  it("une année non couverte garde des week-ends creux", () => {
    expect(estPleine(D("2028-01-01T07:00:00Z"))).toBe(false);
  });
  it("prixDeepseek double en heures pleines", () => {
    expect(prixDeepseek("flash", D("2026-12-01T12:00:00Z"))).toEqual({ entree: 0.15, cache: 0.003, sortie: 0.6 });
    const p = prixDeepseek("pro", D("2026-12-01T07:00:00Z"))!;
    expect(p.entree).toBeCloseTo(1.32, 9);
    expect(prixDeepseek("autre", D("2026-12-01T07:00:00Z"))).toBeNull();
    expect(PRIX_DEEPSEEK_REPLI.flash.sortie).toBeCloseTo(1.2, 9);
  });
  it("MARGE_PR vaut 50", () => { expect(MARGE_PR).toBe(50); });
});

describe("coût et solde", () => {
  it("coutEstime : mélange A, DeepInfra 0,392 contre DeepSeek 0,420", () => {
    const A = { entree: 1, cache: 30, sortie: 0.3 };
    expect(coutEstime({ entree: 0.14, cache: 0.0042, sortie: 0.42 }, A)).toBeCloseTo(0.392, 6);
    expect(coutEstime({ entree: 0.15, cache: 0.003, sortie: 0.6 }, A)).toBeCloseTo(0.42, 6);
  });
  it("coutEstime : mélange B, DeepInfra 0,686 contre DeepSeek 0,630", () => {
    const B = { entree: 1, cache: 100, sortie: 0.3 };
    expect(coutEstime({ entree: 0.14, cache: 0.0042, sortie: 0.42 }, B)).toBeCloseTo(0.686, 6);
    expect(coutEstime({ entree: 0.15, cache: 0.003, sortie: 0.6 }, B)).toBeCloseTo(0.63, 6);
  });
  it("coutEstime sans profil utilise PROFIL_DEFAUT", () => {
    const p = { entree: 0.14, cache: 0.0042, sortie: 0.42 };
    expect(coutEstime(p)).toBeCloseTo(coutEstime(p, PROFIL_DEFAUT), 12);
    expect(PROFIL_DEFAUT.cache).toBeGreaterThan(0);
  });
  it("soldeOk", () => {
    expect(soldeOk({ etat: "ok", usd: 0.4 }, 0.4)).toBe(true);
    expect(soldeOk({ etat: "ok", usd: 0.3 }, 0.4)).toBe(false);
    expect(soldeOk({ etat: "vide", usd: 9 }, 0.4)).toBe(false);
    expect(soldeOk({ etat: "inconnu", usd: null }, 0.4)).toBe(false);
    expect(soldeOk({ etat: "ok", usd: null }, 0.4)).toBe(false);
    expect(soldeOk(null as never, 0.4)).toBe(false);
  });
});

describe("liste blanche DeepInfra", () => {
  it("une seule entrée, égalité stricte", () => {
    expect(MODELES_DEEPINFRA_PERMIS).toEqual(["deepseek-ai/DeepSeek-V4.1-Flash"]);
  });
});

describe("source du module", () => {
  const src = fs.readFileSync(SOURCE, "utf8");
  it("n'utilise que des méthodes UTC", () => {
    expect(src).not.toMatch(/getHours|getDay\(|getMinutes|getDate\(|getMonth|getFullYear|toLocale/);
  });
  it("aucun mot interdit par les gardes", () => {
    expect(src).not.toMatch(/haiku|purg|push|buffer/i);
  });
  it("aucun réseau ni accès disque", () => {
    expect(src).not.toMatch(/\bimport\b|\brequire\(|fetch\(|child_process|node:fs/);
  });
  it("aucune option de niveau de service", () => {
    expect(src).not.toMatch(/service_tier|flex/i);
  });
});
