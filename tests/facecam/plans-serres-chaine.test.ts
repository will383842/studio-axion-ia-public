/**
 * C-11, C-12, C-04 : ce que la chaîne passe à la réalisation et à la passe image. Tout est simulé ; les fonctions de
 * réalisation sont les vraies, seulement observées.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as realisation from "@/briques/realisation";
import { STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import type { CommandeFabrication } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { commandeEssai } from "./aide-chaine";

vi.mock("@/briques/realisation", async (original) => {
  const m = await original<typeof realisation>();
  return { ...m, realiser: vi.fn(m.realiser), appliquerZooms: vi.fn(m.appliquerZooms) };
});

const PISTE = {
  largeurSource: 3840,
  hauteurSource: 2160,
  echantillons: Array.from({ length: 300 }, (_, i) => ({ t: i / 5, yeuxX: 0.5, yeuxY: 0.4, x: 0.42, y: 0.3, l: 0.16, h: 0.3 })),
  mains: [],
};

function commande(style?: Partial<{ [K in keyof StyleVerrouille]: Partial<StyleVerrouille[K]> }>): CommandeFabrication {
  const c = commandeEssai();
  if (!style) return c;
  const s = structuredClone(STYLE_NEUTRE) as unknown as Record<string, Record<string, unknown>>;
  for (const [k, v] of Object.entries(style)) s[k] = { ...s[k], ...(v as Record<string, unknown>) };
  return { ...c, styles: { ...c.styles, styleVerrouille: s as unknown as StyleVerrouille } };
}

async function passer(c: CommandeFabrication, mode: "reel" | "simulation" = "simulation"): Promise<{ etat: EtatChaine; passe: Record<string, unknown> }> {
  const facecam = creerFacecamSimule();
  const deps: DependancesChaine = { facecam: { ...facecam, mode }, maintenant: () => 0, lireJsonGz: async (cle) => (cle.includes("visage") ? PISTE : null) };
  let etat = etatChaineInitial();
  for (let i = 0; i < 40 && !etat.fini && !etat.echec; i++) etat = await avancerChaine(etat, c, { travailId: "t-1", versionId: "ver-1" }, deps);
  expect(etat.fini).toBe(true);
  return { etat, passe: facecam.soumises.find((s) => s.demande.parametres?.etape === "passe")!.demande.parametres! };
}

const realiser = vi.mocked(realisation.realiser);
const zooms = vi.mocked(realisation.appliquerZooms);

beforeEach(() => {
  realiser.mockClear();
  zooms.mockClear();
});

describe("réglages éteints", () => {
  it("style neutre : la même demande et les mêmes plans que sans style", async () => {
    const sans = await passer(commande());
    const a = [realiser.mock.calls[0][0], zooms.mock.calls[0].slice(1)];
    realiser.mockClear();
    zooms.mockClear();
    const neutre = await passer(commande({}));
    expect(realiser.mock.calls[0][0]).toStrictEqual(a[0]);
    expect(realiser.mock.calls[0][0]).not.toHaveProperty("agrandissementMaxPct");
    expect(realiser.mock.calls[0][0]).not.toHaveProperty("regles");
    expect(zooms.mock.calls[0].slice(1)).toStrictEqual(a[1]);
    expect(zooms.mock.calls[0]).toHaveLength(3);
    expect(neutre.etat.plans).toStrictEqual(sans.etat.plans);
    expect(neutre.passe).not.toHaveProperty("stabiliserLumiere");
    expect(neutre.etat).not.toHaveProperty("cadence");
  });
});

describe("C-11 : agrandissement demandé par le style", () => {
  it("130 : passé à la réalisation, et aux zooms avec la piste du visage", async () => {
    // La piste n'est lue qu'en service réel.
    await passer(commande({ plans: { agrandissementMaxPct: 130 } }), "reel");
    expect(realiser.mock.calls[0][0].agrandissementMaxPct).toBe(130);
    const [, , , ratio, taille, piste] = zooms.mock.calls[0];
    expect([ratio, taille]).toStrictEqual([9 / 16, 130]);
    expect(piste).toStrictEqual(PISTE);
  });
});

describe("C-12 : plans au bon moment", () => {
  it("les règles du style arrivent à la réalisation", async () => {
    await passer(commande({ plans: { auBonMoment: true, densite: "vif" } }));
    expect(realiser.mock.calls[0][0].regles).toMatchObject({ densite: "vif" });
  });
});

describe("C-04 : lumière stable", () => {
  it("allumée : la passe porte la demande", async () => {
    const { passe } = await passer(commande({ visage: { stabiliserLumiere: true } }));
    expect(passe.stabiliserLumiere).toBe(true);
  });
});
