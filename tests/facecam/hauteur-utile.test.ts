/** Hauteur utile : l'échelle de la passe image, calculée sur ce que la vidéo finie peut montrer. Module pur. */
import { describe, expect, it } from "vitest";
import { VERSION_FORMATS_FACECAM, type PlanFormat } from "@/briques/formats-facecam";
import type { CommandeFabrication } from "@/domaine/types";
import type { DemandeFacecam } from "@/fournisseurs/facecam";
import type { DependancesChaine, EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { avancerDeclinaisons } from "@/moteurs/montage-facecam/declinaisons";
import { echelleDeLaPasse, echelleInterdite, echelleSuffit, echelleUtile } from "@/moteurs/montage-facecam/hauteur-utile";

const VERTICALE_4K = { largeur: 2160, hauteur: 3840 };
const passe = (echelle?: unknown) => ({ id: "p", statut: "termine" as const, essais: 0, resultat: echelle === undefined ? {} : { echelle } });

describe("echelleUtile", () => {
  it("verticale 4K à 130 % : 2 496 px de haut", () => {
    const s = echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 130, cadresFormats: [] });
    expect(s).toBe(0.65);
    expect(s * 3840).toBeCloseTo(2496, 6);
  });
  it("suit la taille maximale, jamais les cadres réels du 9:16", () => {
    expect(echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 100, cadresFormats: [] })).toBe(0.5);
    expect(echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 115, cadresFormats: [] })).toBe(0.575);
  });
  it("une prise plus petite, ou à l'horizontale, n'est jamais agrandie ni réduite à 130 %", () => {
    for (const source of [{ largeur: 1080, hauteur: 1920 }, { largeur: 1920, hauteur: 1080 }, { largeur: 3840, hauteur: 2160 }])
      expect(echelleUtile({ source, tailleMaxPct: 130, cadresFormats: [] })).toBe(1);
  });
  it("un 16:9 tiré d'une prise verticale est borné par sa largeur", () => {
    const cadre = { x: 0, y: 1000, largeur: 2160, hauteur: 1214 };
    const s = echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 115, cadresFormats: [{ cadre, sortie: { largeur: 1920, hauteur: 1080 } }] });
    expect(s * 2160).toBeGreaterThanOrEqual(1920);
    expect(s).toBeLessThanOrEqual(1);
  });
  it("le cadre le plus étroit d'un format décide", () => {
    const sortie = { largeur: 1080, hauteur: 1080 };
    const cadresFormats = [2160, 1440].map((largeur) => ({ cadre: { x: 0, y: 0, largeur, hauteur: largeur }, sortie }));
    expect(echelleUtile({ source: VERTICALE_4K, tailleMaxPct: 100, cadresFormats })).toBe(0.75);
  });
  it("jamais sous 0,3 (borne de la passe image)", () => {
    expect(echelleUtile({ source: { largeur: 8640, hauteur: 15360 }, tailleMaxPct: 100, cadresFormats: [] })).toBe(0.3);
  });
});

describe("échelle d'une passe faite", () => {
  it("un ancien conteneur (sans echelle) vaut 1", () => {
    expect(echelleDeLaPasse(undefined)).toBe(1);
    expect(echelleDeLaPasse(passe())).toBe(1);
    for (const v of ["0.5", 0, -1, 2, Number.NaN]) expect(echelleDeLaPasse(passe(v))).toBe(1);
    expect(echelleDeLaPasse(passe(0.65))).toBe(0.65);
  });
  it("tolérance de 0,005 ; style passé de 115 à 130 : passe à refaire", () => {
    expect(echelleSuffit(0.6476, 0.65)).toBe(true);
    expect(echelleSuffit(1, 0.65)).toBe(true);
    expect(echelleSuffit(0.575, 0.65)).toBe(false);
  });
});

describe("echelleInterdite", () => {
  const effet = { type: "effetRealisteIA", id: "e1", consigneVideo: "x", debutPriseSec: 1, finPriseSec: 3 };
  it("rien de demandé : permise", () => {
    expect(echelleInterdite({ entrees: {} })).toBe(false);
  });
  it("décor demandé : interdite", () => {
    expect(echelleInterdite({ entrees: { facecamDecorIa: true } })).toBe(true);
  });
  it("effet réaliste demandé : interdite", () => {
    expect(echelleInterdite({ entrees: { facecam: { passages: [{ id: "p1", type: "effet", debutSec: 1, finSec: 3, operation: effet }] } } })).toBe(true);
  });
});

describe("formats ajoutés (`declinaisons.ts`)", () => {
  // Prise verticale 4K : le format carré la montre sur toute sa largeur (2 160 px → 1 080, soit 0,5).
  const cadre = { x: 0, y: 840, largeur: 2160, hauteur: 2160 };
  const plan = { debutSec: 0, finSec: 4, priseDebutSec: 0, priseFinSec: 4, taille: 100, yeuxHauteur: 0.34, cadre } as unknown as PlanFormat;
  const ctx = { travailId: "trav", versionId: "ver" };
  const commande = (entrees: Record<string, unknown> = {}) => ({ videoId: "v", ratios: ["9:16", "1:1"], entrees, styles: {}, briques: {}, prises: [{ partie: "version", cle: "prise.mov", dureeSec: 4 }] }) as unknown as CommandeFabrication;

  async function soumise(o: { echellePasse?: number; allume?: unknown; entrees?: Record<string, unknown>; bande?: { x: number; largeur: number } } = {}) {
    const soumises: DemandeFacecam[] = [];
    const deps = {
      facecam: { id: "studio-aligneur", mode: "simulation", soumettre: async (_r: string, d: DemandeFacecam) => (soumises.push(d), { statut: "en_file" }), suivre: async () => ({ statut: "en_file" }) },
      ...(o.allume === undefined ? {} : { hauteurUtile: async () => o.allume }),
    } as unknown as DependancesChaine;
    const resultat = { fichierCle: "image.mp4", bande: o.bande ?? { x: 0, largeur: 2160 }, ...(o.echellePasse ? { echelle: o.echellePasse } : {}) };
    const etat = {
      plans: [plan],
      travaux: { son: { id: "s", statut: "termine", essais: 0, resultat: { fichierCle: "son.flac" } }, passe: { id: "p", statut: "termine", essais: 0, resultat } },
      declinaisons: { version: VERSION_FORMATS_FACECAM, ratios: ["1:1"], imposes: ["1:1"], source: VERTICALE_4K, plans: { "1:1": [plan] }, cadrages: {} },
    } as unknown as EtatChaine;
    await avancerDeclinaisons(etat, commande(o.entrees), ctx, deps);
    return soumises[0].parametres as { etape: string; echelle?: number };
  }

  it("passe pleine taille : aucune échelle, que le réglage soit absent ou allumé", async () => {
    for (const allume of [undefined, true]) {
      const p = await soumise({ allume });
      expect(p.etape).toBe("cadrage");
      expect(p).not.toHaveProperty("echelle");
    }
  });

  it("passe réduite et suffisante : le cadrage reçoit l'échelle RENDUE", async () => {
    expect(await soumise({ echellePasse: 0.65 })).toMatchObject({ etape: "cadrage", echelle: 0.65 });
  });

  it("passe trop réduite pour le format : elle est refaite ; éteint, en pleine taille", async () => {
    const p = await soumise({ echellePasse: 0.4 });
    expect(p.etape).toBe("passe");
    expect(p).not.toHaveProperty("echelle");
  });

  it("passe élargie, réglage allumé : réduite, jamais sous ce que demande chaque format", async () => {
    const p = await soumise({ allume: true, echellePasse: 0.4 });
    expect(p.etape).toBe("passe");
    expect(p.echelle).toBeGreaterThanOrEqual(0.65);
    expect(p.echelle).toBeLessThan(1);
  });

  it.each([["éteint", false, {}], ["« oui » en toutes lettres", "oui", {}], ["décor demandé", true, { facecamDecorIa: true }]])("%s : passe élargie sans échelle", async (_nom, allume, entrees) => {
    const p = await soumise({ allume, entrees, echellePasse: 0.4 });
    expect(p.etape).toBe("passe");
    expect(p).not.toHaveProperty("echelle");
  });
});
