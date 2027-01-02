/**
 * Fiche X-36 : vos mots dans la transcription face caméra. Fonctions pures et enveloppe du fournisseur ; mots inventés,
 * aucun réseau.
 */
import { describe, expect, it, vi } from "vitest";
import { glossaireAvecVosMots, lireVosMots, motsAVerifier, MOTS_MAX, PART_PERSONNELLE, refusDuMot, type MotPersonnel } from "@/domaine/vos-mots";
import { facecamAvecVosMots } from "@/moteurs/montage-facecam/vos-mots-fournisseur";
import { GLOSSAIRE_FACECAM } from "@/moteurs/montage-facecam/glossaire";
import { creerFacecamSimule, ROUTES_FACECAM, type DemandeFacecam } from "@/fournisseurs/facecam";

const le = (j: number) => new Date(Date.UTC(2027, 0, 1) + j * 86_400_000).toISOString();
const m = (mot: string, j = 0): MotPersonnel => ({ mot, ajouteLe: le(j) });
const cent = Array.from({ length: MOTS_MAX }, (_, i) => m(`Zorblex${String(i).padStart(3, "0")}`, 100 - i));

/** La règle de l'outil (`invite_glossaire`) : les termes dans l'ordre, ceux qui dépassent 200 caractères sautés. */
function gardesParLOutil(glossaire: string[]): string[] {
  const termes: string[] = [];
  for (const t of glossaire) if (!termes.includes(t) && termes.reduce((s, x) => s + x.length + 2, 0) + t.length <= 200) termes.push(t);
  return termes;
}

describe("lireVosMots", () => {
  it("écarte l'illisible, met le plus récent d'abord, sans doublon (casse et accents ignorés)", () => {
    const brut = [m("Zorblex", 1), null, 3, { mot: "" }, { mot: "a".repeat(41), ajouteLe: le(2) }, m("Quivra", 5), m("zorbléx", 3), { mot: "Pluvio" }];
    expect(lireVosMots(brut).map((x) => x.mot)).toEqual(["Quivra", "zorbléx"]);
    expect(lireVosMots("rien")).toEqual([]);
    expect(lireVosMots(undefined)).toEqual([]);
  });

  it("garde 100 mots au plus", () => {
    expect(lireVosMots([...cent, m("Quivra", 500)])).toHaveLength(MOTS_MAX);
  });
});

describe("refusDuMot", () => {
  it("dit pourquoi", () => {
    for (const mauvais of ["", "   ", "a", "a".repeat(41), "un deux trois quatre cinq", "Zorblex!", "---"]) expect(refusDuMot(mauvais, []), mauvais).toBeTruthy();
    expect(refusDuMot("zorblex", [m("Zorblex")])).toMatch(/déjà/);
    expect(refusDuMot("Quivra", cent)).toBe("100 mots au plus : retirez-en un.");
    for (const bon of ["Zorblex", "R&D Zorb", "L'Atelier Quivra", "Zorb-IA 2.0"]) expect(refusDuMot(bon, []), bon).toBeNull();
  });
});

describe("glossaireAvecVosMots", () => {
  const vos = lireVosMots(cent);

  it("le plus récent en premier, 140 caractères au plus pour vous, aucun mot coupé", () => {
    const g = glossaireAvecVosMots(GLOSSAIRE_FACECAM, vos);
    expect(g[0]).toBe("Zorblex000");
    const miens = g.filter((t) => t.startsWith("Zorblex"));
    expect(miens.join(", ").length).toBeLessThanOrEqual(PART_PERSONNELLE);
    for (const t of miens) expect(vos.map((x) => x.mot)).toContain(t);
    expect(gardesParLOutil(g).join(" ").length).toBeLessThanOrEqual(200);
  });

  it("liste pleine : « Axion-IA » et « OPCO » restent dans ce que l'outil garde", () => {
    const gardes = gardesParLOutil(glossaireAvecVosMots(GLOSSAIRE_FACECAM, vos));
    expect(gardes).toEqual(expect.arrayContaining(["Axion-IA", "OPCO", "CPF"]));
  });

  it("un mot déjà dans la liste maison n'est donné qu'une fois, avec votre écriture", () => {
    const g = glossaireAvecVosMots(GLOSSAIRE_FACECAM, [m("Opco")]);
    expect(g.filter((t) => t.toLowerCase() === "opco")).toEqual(["Opco"]);
  });
});

describe("motsAVerifier", () => {
  const dit = (...mots: [string, number?][]) => mots.map(([mot, proba], i) => ({ mot, debutSec: i, finSec: i + 0.5, ...(proba === undefined ? {} : { proba }) }));
  const vos = [m("Zorblex"), m("audit"), m("IA"), m("Quivra Plume")];

  it("un mot peu sûr et proche est signalé, avec son instant", () => {
    expect(motsAVerifier(dit(["avec", 0.9], ["Zorblecs,", 0.4]), vos)).toEqual([{ lu: "Zorblecs", propose: "Zorblex", debutSec: 1 }]);
  });

  it("sûr, identique ou sans probabilité : rien", () => {
    expect(motsAVerifier(dit(["Zorblecs", 0.9]), vos)).toEqual([]);
    expect(motsAVerifier(dit(["Zorblex", 0.2]), vos)).toEqual([]);
    expect(motsAVerifier(dit(["de", 0.2], ["zorblex.", 0.9]), vos)).toEqual([]);
    expect(motsAVerifier(dit(["l'audit", 0.2]), vos)).toEqual([]);
    expect(motsAVerifier(dit(["Zorblecs"]), vos)).toEqual([]);
  });

  it("« audio » : rien s'il est bien entendu, signalé s'il est mal entendu, jamais changé", () => {
    const mots = dit(["audio", 0.9]);
    expect(motsAVerifier(mots, vos)).toEqual([]);
    const doute = dit(["audio", 0.4]);
    expect(motsAVerifier(doute, vos)).toEqual([{ lu: "audio", propose: "audit", debutSec: 0 }]);
    expect(doute[0].mot).toBe("audio");
  });

  it("mots de moins de quatre lettres : jamais ; plusieurs mots lus collés ; cinq au plus", () => {
    expect(motsAVerifier(dit(["IO", 0.1]), vos)).toEqual([]);
    expect(motsAVerifier(dit(["Quivra", 0.9], ["Plum", 0.3]), vos)).toEqual([{ lu: "Quivra Plum", propose: "Quivra Plume", debutSec: 0 }]);
    expect(motsAVerifier(dit(...Array.from({ length: 8 }, () => ["Zorblecs", 0.1] as [string, number])), vos)).toHaveLength(5);
  });
});

describe("enveloppe du fournisseur", () => {
  const demande = (): DemandeFacecam => ({ idTravail: "t1", source: "https://exemple.invalid/p", depots: {}, parametres: { glossaire: GLOSSAIRE_FACECAM, cles: {} } });
  const monter = (lire: () => Promise<string[]>) => {
    const simule = creerFacecamSimule();
    const soumettre = vi.spyOn(simule, "soumettre");
    return { soumettre, f: facecamAvecVosMots(simule, lire) };
  };
  const envoyee = (s: ReturnType<typeof monter>["soumettre"]) => s.mock.calls[0][1];

  it("ajoute vos mots à la transcription, sans toucher à la demande reçue", async () => {
    const { f, soumettre } = monter(async () => ["Zorblex"]);
    const d = demande();
    await f.soumettre("transcrire", d);
    expect((envoyee(soumettre).parametres as { glossaire: string[] }).glossaire[0]).toBe("Zorblex");
    expect(d.parametres).toEqual(demande().parametres);
    expect(f.mode).toBe("simulation");
  });

  it("liste vide ou éteint : le MÊME objet repart", async () => {
    const { f, soumettre } = monter(async () => []);
    const d = demande();
    await f.soumettre("transcrire", d);
    expect(envoyee(soumettre)).toBe(d);
  });

  it("les autres routes ne lisent même pas la liste", async () => {
    for (const route of ROUTES_FACECAM.filter((r) => r !== "transcrire")) {
      const lire = vi.fn(async () => ["Zorblex"]);
      const { f, soumettre } = monter(lire);
      const d = demande();
      await f.soumettre(route, d);
      expect(envoyee(soumettre)).toBe(d);
      expect(lire).not.toHaveBeenCalled();
    }
  });

  it("lecture en panne : la demande d'aujourd'hui, une ligne au journal sans aucun mot", async () => {
    const journal = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { f, soumettre } = monter(async () => {
      throw new Error("Zorblex illisible");
    });
    const d = demande();
    await f.soumettre("transcrire", d);
    expect(envoyee(soumettre)).toBe(d);
    expect(journal).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(journal.mock.calls)).not.toContain("Zorblex");
    journal.mockRestore();
  });
});
