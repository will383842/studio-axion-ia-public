/**
 * C-06 : dents un peu moins jaunes. Interrupteur `visage.dentsActives` : absent = la passe d'aujourd'hui, même demande.
 * Doubles de simulation : aucun réseau.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import { STYLE_NEUTRE, schemaStyleVerrouille, type StyleVerrouille } from "@/domaine/facecam-style";
import { demandeRetouche, dentsDeLaCommande, parametresRetouche } from "@/domaine/retouche-visage";
import type { CommandeFabrication } from "@/domaine/types";
import { partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { commandeEssai, passerCommande, scenarioComplet, type Scenario } from "./aide-chaine";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const NATURELLE = { jaune: 0.35, clarte: 4 };

function style(dents: StyleVerrouille["visage"]["dents"], active?: unknown, retouche?: boolean): StyleVerrouille {
  const s = structuredClone(STYLE_NEUTRE);
  s.visage.dents = dents;
  if (active !== undefined) (s.visage as { dentsActives?: unknown }).dentsActives = active;
  if (retouche) s.visage.retoucheActive = true;
  return s;
}

const avecStyle = (s: StyleVerrouille | undefined, c: CommandeFabrication = commandeEssai()): CommandeFabrication => ({
  ...c,
  styles: { ...c.styles, ...(s ? { styleVerrouille: s } : {}) },
});

describe("C-06 : la table et l'interrupteur", () => {
  it.each([
    ["aucune", { jaune: 0, clarte: 0 }],
    ["naturelle", NATURELLE],
    ["claire", { jaune: 0.4, clarte: 7 }],
  ] as const)("allumé, %s", (dents, attendu) => {
    const c = avecStyle(style(dents, true));
    expect(dentsDeLaCommande(c)).toEqual(attendu);
    expect(demandeRetouche(c)).toEqual({ dents: attendu });
  });

  it.each([undefined, false, "oui", 1])("dentsActives = %s : éteint", (active) => {
    const c = avecStyle(style("claire", active));
    expect(dentsDeLaCommande(c)).toBeUndefined();
    expect(demandeRetouche(c)).toEqual({});
  });

  it("le style neutre n'allume rien", () => {
    expect("dentsActives" in STYLE_NEUTRE.visage).toBe(false);
    expect(demandeRetouche(avecStyle(structuredClone(STYLE_NEUTRE)))).toEqual({});
    expect(demandeRetouche(avecStyle(undefined))).toEqual({});
  });

  it("retouche par niveaux seule : ancien calcul, pas de clé `dents`", () => {
    expect(demandeRetouche(avecStyle(style("naturelle", undefined, true)))).toEqual({ retouche: parametresRetouche("naturel") });
    expect(demandeRetouche(avecStyle(style("naturelle", true, true)))).toEqual({ retouche: parametresRetouche("naturel"), dents: NATURELLE });
  });

  it("la table n'est pas modifiable par celui qui la lit", () => {
    const c = avecStyle(style("naturelle", true));
    dentsDeLaCommande(c)!.jaune = 9;
    expect(dentsDeLaCommande(c)).toEqual(NATURELLE);
  });

  it("le schéma accepte le champ facultatif, et lui seul à `true`", () => {
    expect(schemaStyleVerrouille.safeParse(style("claire", true)).success).toBe(true);
    expect(schemaStyleVerrouille.safeParse(style("claire", false)).success).toBe(false);
  });

  it("l'allumer refait l'image et l'habillage, rien d'autre", () => {
    const entrees = { facecam: { passages: [] } };
    const refait = partiesARefaire(signatureMontage(entrees, style("naturelle")), signatureMontage(entrees, style("naturelle", true)));
    expect([...refait].sort()).toEqual(["habillage", "image"]);
  });
});

describe("C-06 : la demande à l'aligneur", () => {
  type Passe = [string, string, { parametres: Record<string, unknown> }];
  async function passes(s: StyleVerrouille | undefined): Promise<Record<string, unknown>[]> {
    let demandes: unknown[] = [];
    const scenario: Scenario = () => {
      const m = scenarioComplet();
      demandes = m.demandes;
      return { ...m, commande: avecStyle(s, m.commande) };
    };
    await passerCommande(scenario);
    return (demandes as Passe[]).filter((d) => d[0] === "facecam" && d[2].parametres.etape === "passe").map((d) => d[2].parametres);
  }

  let sans: Record<string, unknown>[];
  beforeEach(async () => {
    sans = await passes(undefined);
  });

  it("éteint, style neutre compris : demandes identiques", async () => {
    expect(sans.length).toBeGreaterThan(0);
    for (const s of [structuredClone(STYLE_NEUTRE), style("claire")]) expect(await passes(s)).toEqual(sans);
  });

  it("allumé : la passe du 9:16 et la passe élargie portent la même clé", async () => {
    const avec = await passes(style("naturelle", true));
    expect(avec).toHaveLength(sans.length);
    for (const p of avec) expect(p.dents).toEqual(NATURELLE);
    expect(avec.map((p) => Object.fromEntries(Object.entries(p).filter(([cle]) => cle !== "dents")))).toEqual(sans);
  });
});
