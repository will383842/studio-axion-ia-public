/** T11 PR2 : relecture IA et réécritures bornées, avec IA simulée (aucun réseau). */
import { describe, expect, it } from "vitest";
import { relireGuide, MAX_REECRITURES } from "@/domaine/guides-pdf/relecture-guide";

const sec = (titre: string, texte: string) => ({ titre, paragraphes: [texte], puces: [] as string[] });
const SAIN = {
  titre: "Bien préparer sa facture",
  sections: [
    sec("Les mentions utiles", "Une facture claire évite surtout des relances : relisez chaque ligne."),
    sec("Le bon réflexe", "L'équipe comptable vérifie la date, le numéro et le destinataire avant l'envoi."),
    sec("Après l'envoi", "Notez la date d'envoi et prévoyez un rappel poli si besoin."),
  ],
};
const MAUVAIS = { ...SAIN, sections: [...SAIN.sections, sec("Offre", "Cet accompagnement coûte 1500 euros par mois.")] };
const OK = JSON.stringify({ ok: true, defauts: [] });
const KO = JSON.stringify({ ok: false, defauts: ["Ton trop familier."] });

function faux(relectures: string[], reecritures: unknown[]) {
  const n = { relire: 0, reecrire: 0 };
  return {
    n,
    deps: {
      relire: async () => relectures[Math.min(n.relire++, relectures.length - 1)],
      reecrire: async () => {
        const r = reecritures[Math.min(n.reecrire++, reecritures.length - 1)];
        return typeof r === "string" ? r : JSON.stringify(r);
      },
    },
  };
}

describe("relireGuide", () => {
  it("valide du premier coup", async () => {
    const f = faux([OK], [SAIN]);
    const r = await relireGuide(SAIN, f.deps);
    expect(r.etat).toBe("valide");
    expect(f.n).toEqual({ relire: 1, reecrire: 0 });
  });

  it("une réécriture puis valide", async () => {
    const f = faux([KO, OK], [SAIN]);
    const r = await relireGuide(SAIN, f.deps);
    expect(r).toMatchObject({ etat: "valide", reecritures: 1 });
    expect(f.n).toEqual({ relire: 2, reecrire: 1 });
  });

  it("contrôle pur KO corrigé par une réécriture", async () => {
    const f = faux([OK], [SAIN]);
    const r = await relireGuide(MAUVAIS, f.deps);
    expect(r).toMatchObject({ etat: "valide", reecritures: 1 });
  });

  it("deux réécritures puis alerte, jamais une troisième", async () => {
    const f = faux([KO], [SAIN]);
    const r = await relireGuide(SAIN, f.deps);
    expect(r.etat).toBe("alerte");
    expect(f.n.reecrire).toBe(MAX_REECRITURES);
    expect(f.n.reecrire).toBe(2);
    expect(f.n.relire).toBe(3);
    if (r.etat === "alerte") expect(r.raisons.length).toBeGreaterThan(0);
  });

  it("relecteur à JSON cassé : alerte, pas de plantage", async () => {
    const f = faux(["pas du json {"], [SAIN]);
    const r = await relireGuide(SAIN, f.deps);
    expect(r.etat).toBe("alerte");
    expect(f.n.reecrire).toBe(0);
  });

  it("relecteur qui lève : indisponible", async () => {
    const r = await relireGuide(SAIN, { relire: async () => { throw new Error("panne"); }, reecrire: async () => "{}" });
    expect(r.etat).toBe("indisponible");
  });

  it("contrôle pur KO même si l'IA dit OK : pas valide", async () => {
    const f = faux([OK], [MAUVAIS]);
    const r = await relireGuide(MAUVAIS, f.deps);
    expect(r.etat).toBe("alerte");
    expect(f.n.reecrire).toBe(2);
    expect(f.n.relire).toBe(0);
  });

  it("réécriture illisible : alerte", async () => {
    const f = faux([KO], ["n'importe quoi"]);
    const r = await relireGuide(SAIN, f.deps);
    expect(r.etat).toBe("alerte");
  });

  const jamaisValide = (r: { etat: string }) => expect(r.etat).toBe("alerte");
  const indisponible = (r: { etat: string }) => expect(r.etat).toBe("indisponible");

  it("réécriture qui lève : indisponible (pas un verdict)", async () => {
    const r = await relireGuide(SAIN, { relire: async () => KO, reecrire: async () => { throw new Error("panne"); } });
    indisponible(r);
  });

  it("relecture qui lève après une réécriture : indisponible", async () => {
    let n = 0;
    const r = await relireGuide(SAIN, {
      relire: async () => { if (n++ === 0) return KO; throw new Error("panne"); },
      reecrire: async () => JSON.stringify(SAIN),
    });
    indisponible(r);
    expect(n).toBe(2);
  });

  it("réponse du relecteur non chaîne : alerte", async () => {
    const r = await relireGuide(SAIN, { relire: async () => 42 as unknown as string, reecrire: async () => "{}" });
    jamaisValide(r);
  });

  it("ok:false avec defauts vide : alerte, jamais valide", async () => {
    const f = faux([JSON.stringify({ ok: false, defauts: [] })], [SAIN]);
    jamaisValide(await relireGuide(SAIN, f.deps));
  });

  it("ok:true avec défauts : jamais valide", async () => {
    const f = faux([JSON.stringify({ ok: true, defauts: ["Ton familier."] })], [SAIN]);
    jamaisValide(await relireGuide(SAIN, f.deps));
  });

  it("défauts non chaînes ou vides : illisible, alerte sans réécriture", async () => {
    for (const defauts of [[1, 2], [""], ["  "], ["ok", null]]) {
      const f = faux([JSON.stringify({ ok: true, defauts })], [SAIN]);
      jamaisValide(await relireGuide(SAIN, f.deps));
      expect(f.n.reecrire).toBe(0);
    }
  });

  it("JSON de réécriture hors schéma : alerte", async () => {
    const f = faux([KO], [{ titre: 3, sections: "x" }]);
    jamaisValide(await relireGuide(SAIN, f.deps));
  });

  it("réécriture qui renvoie encore un guide KO aux contrôles purs : jamais valide", async () => {
    const f = faux([OK], [MAUVAIS]);
    const r = await relireGuide(SAIN, { relire: async () => KO, reecrire: f.deps.reecrire });
    jamaisValide(r);
  });
});
