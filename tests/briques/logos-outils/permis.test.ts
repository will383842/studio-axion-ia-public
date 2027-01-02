/** D-12 : les trois verrous d'un logo. Logo d'essai inventé, aucun vrai logo. */
import { describe, expect, it } from "vitest";
import { controlerEntreeLogo, type EntreeLogoOutil } from "@/briques/motion/logos-outils/manifeste";
import { formeEmpreinte, lireDecisions, logoPermis, type DecisionLogo } from "@/briques/motion/logos-outils/permis";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";

const DESSIN: DessinLogo = { vue: [0, 0, 24, 24], noeuds: [["path", { d: "M2 2L22 12L2 22Z", fill: "#1B5E9E" }]] };
const EMPREINTE = "a".repeat(64);
const entree = (plus: Partial<EntreeLogoOutil> = {}): EntreeLogoOutil => ({
  id: "outil-essai", nature: "outil", outil: "notion", source: "essai", adresse: "https://exemple.invalid/logo", adresseCharte: "https://exemple.invalid/charte",
  dateRecuperation: "2027-01-01", versionSource: "1", licenceFichier: "essai", reglesCharte: "essai", charte: {}, preuve: "essai", empreinteSha256: EMPREINTE, risque: "aucun", statut: "a-valider", ...plus,
});
const decision = (d: "oui" | "non", empreinte = EMPREINTE): DecisionLogo => ({ outil: "notion", empreinte, decision: d, le: "2027-01-01", auteur: "proprietaire" });
const juger = (plus: Partial<Parameters<typeof logoPermis>[0]> & { entree?: EntreeLogoOutil } = {}) => {
  const e = "entree" in plus ? plus.entree : entree();
  return logoPermis({ outil: "notion", dessin: DESSIN, empreinte: EMPREINTE, decisions: [decision("oui")], dejaAcceptes: [], ...plus, entree: e, fautes: e ? controlerEntreeLogo(e) : [] });
};

describe("D-12 · permis", () => {
  it("les trois verrous ouverts : le logo sort", () => {
    expect(juger()).toEqual({ ok: true });
    expect(juger({ decisions: [], dejaAcceptes: ["notion"] })).toEqual({ ok: true });
  });

  it("une raison par verrou", () => {
    expect(juger({ dessin: null })).toEqual({ ok: false, raison: "sans-logo" });
    expect(juger({ entree: undefined, decisions: [], dejaAcceptes: ["notion"] })).toEqual({ ok: false, raison: "conditions-inconnues" });
    expect(juger({ entree: entree({ nature: "client" as never }) })).toEqual({ ok: false, raison: "conditions-inconnues" });
    for (const statut of ["interdit", "texte-seul"] as const) expect(juger({ entree: entree({ statut }) })).toEqual({ ok: false, raison: "conditions-interdites" });
    expect(juger({ decisions: [decision("oui"), decision("non")] })).toEqual({ ok: false, raison: "refuse" });
    expect(juger({ decisions: [decision("non"), decision("oui")] })).toEqual({ ok: true });
    expect(juger({ decisions: [] })).toEqual({ ok: false, raison: "a-valider" });
    expect(juger({ empreinte: "b".repeat(64) })).toEqual({ ok: false, raison: "empreinte-changee" });
    expect(juger({ decisions: [decision("oui", "b".repeat(64))] })).toEqual({ ok: false, raison: "empreinte-changee" });
  });

  it("l'empreinte change au moindre caractère du tracé, pas à l'ordre des attributs", () => {
    const autre: DessinLogo = { vue: [0, 0, 24, 24], noeuds: [["path", { d: "M2 2L22 13L2 22Z", fill: "#1B5E9E" }]] };
    const memes: DessinLogo = { vue: [0, 0, 24, 24], noeuds: [["path", { fill: "#1B5E9E", d: "M2 2L22 12L2 22Z" }]] };
    expect(formeEmpreinte(autre)).not.toBe(formeEmpreinte(DESSIN));
    expect(formeEmpreinte(memes)).toBe(formeEmpreinte(DESSIN));
  });

  it("décisions : la dernière par outil ; illisible : écartée", () => {
    expect(lireDecisions("n'importe quoi")).toEqual([]);
    expect(lireDecisions([null, 3, { outil: "notion" }, decision("oui"), { ...decision("non"), auteur: "autre" }])).toEqual([decision("oui")]);
    expect(lireDecisions([decision("oui"), decision("non")])).toEqual([decision("non")]);
  });
});
