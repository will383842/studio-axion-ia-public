/**
 * X-27 : deux personnes, prise très longue. Enveloppe pure du fournisseur : ce qu'elle ajoute, et surtout ce qu'elle
 * n'ajoute pas. Aucun réseau.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CommandeFabrication } from "@/domaine/types";
import { creerFacecamSimule, type DemandeFacecam, type FournisseurFacecam, type RouteFacecam } from "@/fournisseurs/facecam";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { BUDGET_RETOUCHE_SEC_PAR_MINUTE, deuxPersonnesVues, facecamAvecCasLimites, versionCompleteDemandee } from "@/moteurs/montage-facecam/cas-limites";

vi.mock("server-only", () => ({}));

/** Les dépendances réelles de la chaîne, services branchés, sur des doublures. */
function demonterBranchements(): void {
  vi.doUnmock("@/fournisseurs");
  vi.doUnmock("@/fournisseurs/facecam");
  vi.doUnmock("@/services/capacites-conteneurs");
  vi.doUnmock("@/services/reglages-facecam");
  vi.resetModules();
}

async function monterBranchements(o: { reglages?: Record<string, unknown>; capacites?: string[] | "panne"; sansServices?: boolean } = {}) {
  vi.resetModules();
  delete (globalThis as Record<symbol, unknown>)[Symbol.for("studio-axion-ia.facecam-services")];
  const recues: DemandeFacecam[] = [];
  const annuler = vi.fn(async () => {});
  const fournisseur = {
    id: "studio-aligneur",
    mode: "reel",
    soumettre: async (_route: RouteFacecam, demande: DemandeFacecam) => void recues.push(demande),
    suivre: async () => ({ statut: "en_cours" as const, progression: 1 }),
    annuler,
  } as unknown as FournisseurFacecam;
  vi.doMock("@/fournisseurs", async (original) => ({
    ...(await original<object>()),
    resoudreFournisseur: () => ({ urlLecture: async () => "", urlDepotDuree: async (cle: string) => `https://depot.invalide/${cle}` }),
  }));
  vi.doMock("@/fournisseurs/facecam", async (original) => ({ ...(await original<object>()), fournisseurFacecam: () => fournisseur }));
  vi.doMock("@/services/capacites-conteneurs", () => ({
    capaciteDisponible: async (nom: string) => {
      if (o.capacites === "panne") throw new Error("aligneur muet");
      return { etat: (o.capacites ?? []).includes(nom) ? "disponible" : "indisponible" };
    },
  }));
  vi.doMock("@/services/reglages-facecam", async (original) => ({ ...(await original<object>()), lireReglageFacecam: async (cle: string) => o.reglages?.[cle] }));
  if (!o.sansServices) await import("@/services/facecam-branchements");
  const { dependancesChaineParDefaut } = await import("@/moteurs/montage-facecam/dependances");
  const commande = { entrees: { facecamAligneurReel: true }, styles: { styleVerrouille: structuredClone(STYLE_NEUTRE) } } as unknown as CommandeFabrication;
  const deps = dependancesChaineParDefaut(commande, { STUDIO_ALIGNEUR_URL: "http://aligneur.invalide" })!;
  const envoyer = async (route: RouteFacecam, demande: DemandeFacecam) => {
    await deps.facecam.soumettre(route, demande);
    return recues.at(-1)!;
  };
  return { deps, envoyer, annuler, facecam: deps.facecam as FournisseurFacecam & { annuler?: (r: RouteFacecam, id: string) => Promise<void> } };
}

const VISAGES: DemandeFacecam = { idTravail: "t-visages", source: "https://r2.exemple/lire/prise", parametres: { cles: { piste: "p" } } };
const PASSE: DemandeFacecam = { idTravail: "t-passe", source: "https://r2.exemple/lire/prise", parametres: { etape: "passe" } };

function espion() {
  const simule = creerFacecamSimule();
  const recues: DemandeFacecam[] = [];
  const annuler = vi.fn(async () => undefined);
  const f = { ...simule, annuler, soumettre: ((route, d) => (recues.push(d), simule.soumettre(route, d))) as FournisseurFacecam["soumettre"] };
  return { f, recues, annuler };
}

async function envoyer(route: RouteFacecam, demande: DemandeFacecam, o: Partial<Parameters<typeof facecamAvecCasLimites>[1]> = {}) {
  const { f, recues } = espion();
  await facecamAvecCasLimites(f, { allume: async () => true, versionComplete: false, dureePriseSec: 600, ...o }).soumettre(route, demande);
  return recues[0];
}

describe("éteint ou illisible : le même objet part", () => {
  it.each([
    ["éteint", async () => false],
    ["illisible", async () => Promise.reject(new Error("panne"))],
  ])("%s", async (_cas, allume) => {
    for (const [route, demande] of [["visages", VISAGES], ["image", PASSE]] as const) expect(await envoyer(route, demande, { allume, budgetParMinute: 240 })).toBe(demande);
  });

  it("allumé, les autres routes et les autres étapes de l'image ne changent pas", async () => {
    for (const etape of ["cadrage", "images"]) {
      const d: DemandeFacecam = { ...PASSE, parametres: { etape } };
      expect(await envoyer("image", d, { budgetParMinute: 240 })).toBe(d);
    }
    expect(await envoyer("transcrire", VISAGES)).toBe(VISAGES);
  });
});

describe("allumé", () => {
  it("les visages sont demandés à deux, le reste gardé", async () => {
    const recue = await envoyer("visages", VISAGES);
    expect(recue.parametres).toEqual({ cles: { piste: "p" }, deuxVisages: true });
    expect(VISAGES.parametres).not.toHaveProperty("deuxVisages");
  });

  it("le budget est `null` à la livraison : aucune vidéo n'est privée de retouche", async () => {
    expect(BUDGET_RETOUCHE_SEC_PAR_MINUTE).toBeNull();
    expect(await envoyer("image", PASSE)).toBe(PASSE);
  });

  it("un budget fabriqué part avec la passe, au prorata de la prise", async () => {
    expect((await envoyer("image", PASSE, { budgetParMinute: 240 })).parametres).toEqual({ etape: "passe", budgetRetoucheSec: 2400 });
  });

  it("la version complète n'est jamais écourtée", async () => {
    expect(await envoyer("image", PASSE, { budgetParMinute: 240, versionComplete: true })).toBe(PASSE);
  });

  it("l'annulation et le suivi traversent l'enveloppe", async () => {
    const { f, annuler } = espion();
    const e = facecamAvecCasLimites(f, { allume: async () => true, versionComplete: false, dureePriseSec: 30 }) as FournisseurFacecam & { annuler?: (route: string, id: string) => Promise<unknown> };
    await e.annuler?.("visages", "t-visages");
    expect(annuler).toHaveBeenCalledWith("visages", "t-visages");
    await e.soumettre("visages", VISAGES);
    expect((await e.suivre("visages", "t-visages")).statut).toBe("termine");
  });

  it("sans annulation chez le fournisseur, aucune n'est inventée", () => {
    const sansAnnulation = { ...creerFacecamSimule(), annuler: undefined };
    const enveloppe = facecamAvecCasLimites(sansAnnulation, { allume: async () => true, versionComplete: false, dureePriseSec: 30 });
    expect(enveloppe.annuler).toBeUndefined();
  });
});

describe("version complète et seconde personne", () => {
  it("demandée seulement par `facecamVersionComplete: true` dans les entrées", () => {
    const c = (entrees: Record<string, unknown>) => ({ entrees }) as unknown as CommandeFabrication;
    expect(versionCompleteDemandee(c({ facecamVersionComplete: true }))).toBe(true);
    for (const e of [{}, { facecamVersionComplete: "oui" }, { facecamVersionComplete: false }]) expect(versionCompleteDemandee(c(e))).toBe(false);
  });

  it("un passant n'est pas une seconde personne : dès 5 % des images seulement", () => {
    expect([undefined, 2, 4.9].map(deuxPersonnesVues)).toEqual([false, false, false]);
    expect([5, 100].map(deuxPersonnesVues)).toEqual([true, true]);
  });
});

describe("posée par `dependancesChaineParDefaut`, à l'extérieur des autres enveloppes", () => {
  afterEach(demonterBranchements);
  const visages = (): DemandeFacecam => ({ idTravail: "t", source: "s", depots: {}, parametres: { cles: { piste: "p" } } });

  it("réglage allumé et conteneur capable : deux visages demandés, « Arrêter » relayé", async () => {
    const { envoyer, facecam, annuler } = await monterBranchements({ reglages: { "facecam.casLimites": true }, capacites: ["visages.deux-visages"] });
    expect((await envoyer("visages", visages())).parametres).toEqual({ cles: { piste: "p" }, deuxVisages: true });
    // Budget encore `null` : la passe image part telle quelle.
    const passe: DemandeFacecam = { ...visages(), parametres: { etape: "passe" } };
    expect(await envoyer("image", passe)).toBe(passe);
    await facecam.annuler!("visages", "t");
    expect(annuler).toHaveBeenCalledWith("visages", "t");
  });

  it.each([
    ["réglage éteint", { capacites: ["visages.deux-visages"] }],
    ["réglage « oui » en toutes lettres", { reglages: { "facecam.casLimites": "oui" }, capacites: ["visages.deux-visages"] }],
    ["capacité absente", { reglages: { "facecam.casLimites": true } }],
    ["capacité illisible", { reglages: { "facecam.casLimites": true }, capacites: "panne" as const }],
    ["aucun service branché", { reglages: { "facecam.casLimites": true }, capacites: ["visages.deux-visages"], sansServices: true }],
  ])("%s : le même objet part", async (_nom, options) => {
    const { envoyer } = await monterBranchements(options);
    const demande = visages();
    expect(await envoyer("visages", demande)).toBe(demande);
  });
});

describe("réglage `facecam.hauteurUtile`, remis à la chaîne", () => {
  afterEach(demonterBranchements);
  const lire = async (options: Parameters<typeof monterBranchements>[0]) => {
    const { deps } = await monterBranchements(options);
    return (deps as { hauteurUtile?: () => Promise<boolean> }).hauteurUtile;
  };

  it("seul `true` exact allume", async () => {
    expect(await (await lire({ reglages: { "facecam.hauteurUtile": true } }))!()).toBe(true);
    for (const valeur of [undefined, false, "oui", 1]) expect(await (await lire({ reglages: { "facecam.hauteurUtile": valeur } }))!()).toBe(false);
  });

  it("aucun service branché : rien n'est remis", async () => {
    expect(await lire({ sansServices: true })).toBeUndefined();
  });
});
