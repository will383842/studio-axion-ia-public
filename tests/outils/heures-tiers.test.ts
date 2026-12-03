// [TIERS-L1] Heures pleines DeepSeek, prix et choix du fournisseur. Dates UTC fixes, aucun réseau.
import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  estPleine, deepseekAutorise, prochaineFenetre, prixDeepseek, prixDeepinfra, coutEstime, soldeOk, choisir,
  JOURS_PLEINS_EXTRA, MARGE_CODER, MARGE_PR, MODELES_DEEPINFRA_PERMIS, PROFIL_DEFAUT, PRIX_DEEPSEEK_REPLI,
  RAISONS_PERMISES, anneeCouverte, MODELES_DEEPSEEK_PERMIS, PLEINES, PRIX_DEEPSEEK, COUT_PREVU,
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
    expect(V.choisir.length).toBeGreaterThan(70);
    for (const c of V.choisir) {
      const r = choisir(c.entree);
      const a = c.attendu;
      expect([c.nom, r.decision, r.fournisseur, r.raison, r.modele, r.relecteur]).toEqual([c.nom, a.decision, a.fournisseur, a.raison, a.modele, a.relecteur]);
      if (r.raison) expect(RAISONS_PERMISES).toContain(r.raison);
    }
  });
  it("choisir : modele et relecteur en sortie appartiennent toujours à une énumération fermée", () => {
    const modeles = ["", ...MODELES_DEEPSEEK_PERMIS, ...MODELES_DEEPINFRA_PERMIS];
    const relecteurs = ["", ...MODELES_DEEPSEEK_PERMIS, ...MODELES_DEEPINFRA_PERMIS];
    const hostiles = ["", "kimi", "deepseek-reasoner", "deepseek-V4-PRO", "x\nfournisseur=deepinfra", "deepseek-flash\n", MODELES_DEEPINFRA_PERMIS[0] + ":flex", ...MODELES_DEEPSEEK_PERMIS, ...MODELES_DEEPINFRA_PERMIS];
    const nb = { ok: 0, refus: 0, reporte: 0 };
    for (const fournisseur of ["auto", "deepseek", "deepinfra", "kimi", "inconnu"])
      for (const gamme of ["flash", "pro"])
        for (const modele of hostiles)
          for (const relecteur of hostiles)
            for (const pr of ["", "7"])
              for (const maintenant of ["2026-12-01T07:00:00Z", "2026-12-01T12:00:00Z"]) {
                const r = choisir({ fournisseur, modele, gamme, relecteur, pr, maintenant: D(maintenant), soldeDS: { etat: "ok", usd: 9 }, soldeDI: { etat: "ok", usd: 9 }, prixDI: null, profil: null });
                expect(modeles).toContain(r.modele);
                expect(relecteurs).toContain(r.relecteur);
                expect(["ok", "reporte", "refus"]).toContain(r.decision);
                expect(["deepseek", "deepinfra", "aucun"]).toContain(r.fournisseur);
                if (r.decision === "ok" && r.fournisseur === "deepinfra") expect(r.modele).toBe(MODELES_DEEPINFRA_PERMIS[0]);
                if (r.decision === "ok" && r.fournisseur === "deepseek") expect(MODELES_DEEPSEEK_PERMIS).toContain(r.modele);
                if (r.decision !== "ok") expect([r.modele, r.relecteur]).toEqual(["", ""]);
                nb[r.decision as "ok"]++;
              }
    expect(nb.ok).toBeGreaterThan(0);
    expect(nb.refus).toBeGreaterThan(0);
  });
  it("jamais de sortie kimi ni de DeepInfra en Pro, quelles que soient les entrées", () => {
    for (const fournisseur of ["auto", "deepseek", "deepinfra", "kimi"])
      for (const modele of ["deepseek-flash", "deepseek-v4-pro", MODELES_DEEPINFRA_PERMIS[0]])
        for (const gamme of ["flash", "pro"])
          for (const maintenant of ["2026-12-01T07:00:00Z", "2026-12-01T12:00:00Z", "2026-12-05T12:00:00Z"]) {
            const r = choisir({ fournisseur, modele, gamme, relecteur: "", pr: "", maintenant: D(maintenant), soldeDS: { etat: "ok", usd: 9 }, soldeDI: { etat: "ok", usd: 9 } });
            expect(r.fournisseur).not.toBe("kimi");
            if (gamme === "pro" || modele === "deepseek-v4-pro") expect(r.fournisseur).not.toBe("deepinfra");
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
    expect(soldeOk({ etat: "inconnu", usd: null }, 0.4)).toBe(true);
    expect(soldeOk({ etat: "inconnu", usd: 0 }, 0.4)).toBe(true);
    expect(soldeOk({ etat: "autre", usd: 9 }, 0.4)).toBe(false);
    expect(soldeOk({ etat: "ok", usd: null }, 0.4)).toBe(false);
    expect(soldeOk(null as never, 0.4)).toBe(false);
  });
});

describe("listes blanches et constantes gelées", () => {
  it("une seule entrée DeepInfra, égalité stricte", () => {
    expect(MODELES_DEEPINFRA_PERMIS).toEqual(["deepseek-ai/DeepSeek-V4.1-Flash"]);
  });
  it("liste DeepSeek fermée", () => {
    expect(MODELES_DEEPSEEK_PERMIS).toEqual(["deepseek-flash", "deepseek-v4-pro"]);
  });
  it("gel en profondeur", () => {
    for (const o of [MODELES_DEEPINFRA_PERMIS, MODELES_DEEPSEEK_PERMIS, PLEINES, PLEINES[0], PLEINES[1], PRIX_DEEPSEEK, PRIX_DEEPSEEK.flash, PRIX_DEEPSEEK.pro, PROFIL_DEFAUT, COUT_PREVU, RAISONS_PERMISES, PRIX_DEEPSEEK_REPLI, PRIX_DEEPSEEK_REPLI.flash])
      expect(Object.isFrozen(o)).toBe(true);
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
