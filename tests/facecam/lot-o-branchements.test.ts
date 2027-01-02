/** LOT-O : ce qu'AN3 et AN4 ont livré sans appelant, branché dans la chaîne. Tout est simulé. */
import { describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import { bilanDeLaChaine } from "@/moteurs/montage-facecam/controle-fin";
import { consigneChoix } from "@/moteurs/montage-facecam/choix-animations-consigne";
import { jusquAuBout, scenarioAnime } from "./animation-chaine.test";

const disposer = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("@/moteurs/montage-facecam/disposition-carte", async (original) => {
  const vrai = await original<typeof import("@/moteurs/montage-facecam/disposition-carte")>();
  return { ...vrai, disposer: (...a: Parameters<typeof vrai.disposer>) => (disposer(a[1]), vrai.disposer(...a)) };
});

type Scenario = ReturnType<typeof scenarioAnime>;
const marque = (plus: Record<string, unknown> = {}) => ({ facecamAnimation: { etape: 1, ...plus } });
const rendu = (s: Scenario) => s.rendus.find((r) => r.operation === "facecam-animation")!;
const discrets = (s: Scenario) => (s.commande.styles.styleVerrouille!.bruitages = { niveau: "discrets", volume: 0 });
const bruitages = (e: Awaited<ReturnType<typeof jusquAuBout>>) => e.habillage!.base.bruitages ?? [];

describe("D-06 · Claude choisit les moments", () => {
  it("la chaîne envoie la consigne du choix et pose le choix de Claude, avec sa raison", async () => {
    const s = scenarioAnime();
    const systemes: string[] = [];
    const choix = [{ modele: "EtiquetteTete", mot: 25, motFin: 28, mots: ["formation"], idee: "outil", raison: "Le sujet se retient écrit." }];
    s.deps.animation = { appeler: async (r) => (systemes.push(r.systeme), { ok: true as const, donnees: { choix } }) };
    const etat = await jusquAuBout(s);
    expect(systemes).toEqual([consigneChoix()]);
    expect(etat.animation!.bloc!.plaquettes).toMatchObject([{ modele: "EtiquetteTete", motDebut: 25, raison: "Le sujet se retient écrit." }]);
    expect(etat.animation!.statut).toBe("fait");
  });
});

describe("D-08 · incrustation", () => {
  it("sans la marque, rien n'est disposé ; avec elle, avant le partage posées / réserve", async () => {
    disposer.mockClear();
    await jusquAuBout(scenarioAnime());
    expect(disposer).not.toHaveBeenCalled();
    await jusquAuBout(scenarioAnime({ entrees: marque({ incrustation: 1 }) }));
    expect(disposer).toHaveBeenCalled();
  });
});

describe("D-11 · bruitages au mixage", () => {
  it("les animations sortent muettes ; sans la marque aucun son, avec elle les sons rejoignent le mixage", async () => {
    const sans = scenarioAnime();
    discrets(sans);
    expect(bruitages(await jusquAuBout(sans))).toEqual([]);
    const avec = scenarioAnime({ entrees: { facecamBruitages: 1 } });
    discrets(avec);
    const etat = await jusquAuBout(avec);
    expect(bruitages(etat).length).toBeGreaterThan(0);
    expect(rendu(avec).parametres).not.toHaveProperty("bruitages");
    expect(bilanDeLaChaine(etat, { sousTitresDemandes: true }).lignes.find((l) => l.cle === "animation")?.message).toMatch(/bruitages? posés?\./);
  });
});

describe("D-10 · captures", () => {
  const captures = async () => [{ id: "cap_1", fichierId: "f", nom: "Tableau", phrase: "grands groupes", largeur: 800, hauteur: 600, rienACacher: true, zonesCachees: 0, valideLe: "2027-01-01", cle: "facecam/essai/c.png" }];

  it("sans la marque, la capture ne part pas ; avec elle, plaquette sur sa phrase, fichier signé, ligne au bilan", async () => {
    const sans = scenarioAnime();
    sans.deps.animation = { ...sans.deps.animation!, captures };
    await jusquAuBout(sans);
    expect(JSON.stringify(rendu(sans))).not.toContain("capture");
    const avec = scenarioAnime({ entrees: marque({ captures: 1 }) });
    avec.deps.animation = { ...avec.deps.animation!, captures };
    const etat = await jusquAuBout(avec);
    expect(etat.animation!.bloc!.plaquettes.map((p) => p.modele)).toContain("capture-inclinee");
    expect(rendu(avec).entrees["capture:cap_1.png"]).toContain("facecam/essai/c.png");
    expect(bilanDeLaChaine(etat, { sousTitresDemandes: true }).lignes.find((l) => l.cle === "animation")?.message).toContain("1 capture montrée.");
  });
});
