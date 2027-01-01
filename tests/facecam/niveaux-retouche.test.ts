/**
 * C-02b : trois niveaux de retouche du visage. Interrupteur `visage.retoucheActive` : absent = rien ne change.
 * Doubles de simulation : aucun réseau.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";
import { STYLE_NEUTRE, schemaStyleVerrouille, type StyleVerrouille } from "@/domaine/facecam-style";
import {
  CORRESPONDANCE_RETOUCHE,
  demandeRetouche,
  niveauVoisin,
  parametresRetouche,
  retoucheDeLaCommande,
} from "@/domaine/retouche-visage";
import type { CommandeFabrication } from "@/domaine/types";
import { outilsHabillage } from "@/moteurs/montage-facecam/dependances";
import { recetteFacecam, RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { commandeEssai, passerCommande, scenarioComplet, type Scenario } from "./aide-chaine";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { retoucherImage } = await import("@/services/monteur-facecam");

const MDP = "essai-niveaux";
const NIVEAUX = ["aucun", "naturel", "soigne"] as const;

function style(retouche: StyleVerrouille["visage"]["retouche"], active?: unknown): StyleVerrouille {
  const s = structuredClone(STYLE_NEUTRE);
  s.visage.retouche = retouche;
  if (active !== undefined) (s.visage as { retoucheActive?: unknown }).retoucheActive = active;
  return s;
}

const avecStyle = (s: StyleVerrouille | undefined, c: CommandeFabrication = commandeEssai()): CommandeFabrication => ({
  ...c,
  styles: { ...c.styles, ...(s ? { styleVerrouille: s } : {}) },
});

describe("la table des niveaux", () => {
  it("les seules valeurs valables", () => {
    expect(parametresRetouche("aucun")).toEqual({ lissage: 0, mine: 0, lumiere: 0, cernesYeux: 0, dents: 0 });
    expect(parametresRetouche("naturel")).toEqual({ lissage: 0.25, mine: 0.6, lumiere: 0.5, cernesYeux: 0.5, dents: 0.7 });
    expect(parametresRetouche("soigne")).toEqual({ lissage: 0.5, mine: 1, lumiere: 1, cernesYeux: 1, dents: 1 });
  });

  it("la table n'est pas modifiable par celui qui la lit", () => {
    parametresRetouche("soigne").lissage = 9;
    expect(parametresRetouche("soigne").lissage).toBe(0.5);
  });

  it("anciens crans et voisins", () => {
    expect(CORRESPONDANCE_RETOUCHE).toEqual({ moins: "aucun", juste: "naturel", plus: "soigne" });
    expect(niveauVoisin("naturel", "moins")).toEqual({ niveau: "aucun", bute: false });
    expect(niveauVoisin("naturel", "plus")).toEqual({ niveau: "soigne", bute: false });
    expect(niveauVoisin("aucun", "moins")).toEqual({ niveau: "aucun", bute: true });
    expect(niveauVoisin("soigne", "plus")).toEqual({ niveau: "soigne", bute: true });
  });
});

describe("l'interrupteur", () => {
  it.each([undefined, false, "oui", 1])("retoucheActive = %s : éteint", (active) => {
    const c = avecStyle(style("soigne", active));
    expect(retoucheDeLaCommande(c)).toBeUndefined();
    expect(demandeRetouche(c)).toEqual({});
    expect(recetteFacecam(c)).toBe(RECETTE_COMPOSITION_FACECAM);
  });

  it("sans style : éteint ; le style neutre n'a pas le champ", () => {
    expect(retoucheDeLaCommande(avecStyle(undefined))).toBeUndefined();
    expect("retoucheActive" in STYLE_NEUTRE.visage).toBe(false);
  });

  it("allumé : le niveau du style", () => {
    const c = avecStyle(style("naturel", true));
    expect(retoucheDeLaCommande(c)).toEqual(parametresRetouche("naturel"));
    expect(demandeRetouche(c)).toEqual({ retouche: parametresRetouche("naturel") });
  });

  it("le schéma accepte le champ facultatif", () => {
    expect(schemaStyleVerrouille.safeParse(style("soigne", true)).success).toBe(true);
    expect(schemaStyleVerrouille.safeParse(style("soigne")).success).toBe(true);
  });

  it("changer le niveau refait l'image et l'habillage, rien d'autre", () => {
    const entrees = { facecam: { passages: [] } };
    const refait = partiesARefaire(signatureMontage(entrees, style("naturel", true)), signatureMontage(entrees, style("soigne", true)));
    expect([...refait].sort()).toEqual(["habillage", "image"]);
  });
});

describe("le grain de la composition", () => {
  it("Aucun allumé : copie sans grain ; sinon la recette elle-même", () => {
    const aucun = recetteFacecam(avecStyle(style("aucun", true)));
    expect(aucun.realisme).toEqual({ ...RECETTE_COMPOSITION_FACECAM.realisme, grainPct: 0 });
    expect({ ...aucun, realisme: RECETTE_COMPOSITION_FACECAM.realisme }).toEqual(RECETTE_COMPOSITION_FACECAM);
    expect(RECETTE_COMPOSITION_FACECAM.realisme.grainPct).toBe(2);
    for (const n of ["naturel", "soigne"] as const) expect(recetteFacecam(avecStyle(style(n, true)))).toBe(RECETTE_COMPOSITION_FACECAM);
  });

  it("les outils d'habillage reçoivent la recette", () => {
    const env = { STUDIO_RENDU_URL: "http://studio-rendu:4100", STUDIO_RENDU_CLE: "cle-essai" };
    const recette = recetteFacecam(avecStyle(style("aucun", true)));
    expect(outilsHabillage(env, recette)?.recette).toBe(recette);
    expect(outilsHabillage(env)?.recette).toBe(RECETTE_COMPOSITION_FACECAM);
  });
});

describe("la demande à l'aligneur", () => {
  type Passe = [string, string, { parametres: Record<string, unknown> }];
  async function passes(s: StyleVerrouille | undefined): Promise<{ sortie: string; passes: Record<string, unknown>[] }> {
    let demandes: unknown[] = [];
    const scenario: Scenario = () => {
      const m = scenarioComplet();
      demandes = m.demandes;
      return { ...m, commande: avecStyle(s, m.commande) };
    };
    const r = await passerCommande(scenario);
    const lues = (demandes as Passe[]).filter((d) => d[0] === "facecam" && d[2].parametres.etape === "passe");
    return { sortie: r.sortie, passes: lues.map((d) => d[2].parametres) };
  }

  let sans: Awaited<ReturnType<typeof passes>>;
  beforeEach(async () => {
    sans = await passes(undefined);
  });

  it("éteint, style neutre compris : demandes identiques", async () => {
    expect(sans.passes.length).toBeGreaterThan(0);
    for (const s of [structuredClone(STYLE_NEUTRE), style("soigne")]) {
      const r = await passes(s);
      expect(r.passes).toEqual(sans.passes);
      expect(r.passes.every((p) => !("retouche" in p))).toBe(true);
    }
  });

  it.each(NIVEAUX)("allumé (%s) : la passe du 9:16 et la passe élargie portent les cinq nombres", async (niveau) => {
    const r = await passes(style(niveau, true));
    expect(r.passes).toHaveLength(sans.passes.length);
    for (const p of r.passes) expect(p.retouche).toEqual(parametresRetouche(niveau));
  });
});

describe("Retoucher l'image : un cran inconnu est refusé", () => {
  const VIDEO = "v-04";
  beforeAll(async () => {
    await preparerMotDePasse(MDP);
  });
  beforeEach(async () => {
    reinitialiserDepots();
    reinitialiserRequete();
    await auth.seConnecter(MDP, false);
    const v = (await depots().videos.obtenir(VIDEO))!;
    const ver = (await depots().versions.obtenir(v.versionChoisieId!))!;
    await depots().videos.modifier(VIDEO, { formatId: "facecam", statut: "prete", ratios: ["9:16"] });
    await depots().versions.modifier(ver.id, { commande: { ...ver.commande, formatId: "facecam", ratios: ["9:16"], entrees: {} }, statut: "prete" });
  });

  it.each(["beaucoup", 2, null, ""])("%s : refusé avant toute version", async (valeur) => {
    const avant = (await depots().versions.lister()).length;
    await expect(retoucherImage(VIDEO, { lumiere: "plus", mine: valeur as never })).rejects.toMatchObject({
      code: "VALEUR_INCONNUE",
      message: "Ce réglage d'image n'existe pas.",
    });
    expect((await depots().versions.lister()).length).toBe(avant);
  });
});
