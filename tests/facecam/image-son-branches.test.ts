/**
 * C-05, C-03, B-13a, B-13b, B-11a : les enveloppes du fournisseur face caméra, posées par `dependancesChaineParDefaut`.
 * Réglages éteints ou service absent : la demande part telle quelle (le même objet). Aucun réseau.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CommandeFabrication } from "@/domaine/types";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { DemandeFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam";

vi.mock("server-only", () => ({}));

const ENV = { STUDIO_ALIGNEUR_URL: "http://aligneur.invalide" };

afterEach(() => {
  vi.doUnmock("@/fournisseurs");
  vi.doUnmock("@/fournisseurs/facecam");
  vi.doUnmock("@/services/capacites-conteneurs");
  vi.doUnmock("@/services/reglages-facecam");
  vi.resetModules();
});

type Style = typeof STYLE_NEUTRE;

async function monter(o: { reglageGardes?: unknown; capacites?: string[] | "panne"; style?: (s: Style) => void; sansServices?: boolean } = {}) {
  vi.resetModules();
  delete (globalThis as Record<symbol, unknown>)[Symbol.for("studio-axion-ia.facecam-services")];
  const recues: { route: RouteFacecam; demande: DemandeFacecam }[] = [];
  const annuler = vi.fn(async () => {});
  const fournisseur = {
    id: "studio-aligneur",
    mode: "reel",
    soumettre: async (route: RouteFacecam, demande: DemandeFacecam) => void recues.push({ route, demande }),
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
  vi.doMock("@/services/reglages-facecam", async (original) => ({
    ...(await original<object>()),
    lireReglageFacecam: async (cle: string) => (cle === "facecam.gardesVisage" ? o.reglageGardes : undefined),
  }));
  if (!o.sansServices) await import("@/services/facecam-branchements");
  const { dependancesChaineParDefaut } = await import("@/moteurs/montage-facecam/dependances");
  const style = structuredClone(STYLE_NEUTRE);
  o.style?.(style);
  const commande = { entrees: { facecamAligneurReel: true }, styles: { styleVerrouille: style } } as unknown as CommandeFabrication;
  const { facecam } = dependancesChaineParDefaut(commande, ENV)!;
  const envoyer = async (route: RouteFacecam, demande: DemandeFacecam) => {
    await facecam.soumettre(route, demande);
    return recues.at(-1)!.demande;
  };
  return { facecam: facecam as FournisseurFacecam & { annuler?: (r: RouteFacecam, id: string) => Promise<void> }, envoyer, annuler };
}

const passe = (): DemandeFacecam => ({ idTravail: "t", source: "s", depots: {}, parametres: { etape: "passe", lookWill: { peauLab: [60, 12, 16], murLab: [70, 1, 4] } } }) as unknown as DemandeFacecam;
const son = (): DemandeFacecam => ({ idTravail: "t", source: "s", depots: {}, parametres: {} }) as unknown as DemandeFacecam;
const transcrire = (): DemandeFacecam => ({ idTravail: "t", source: "s", depots: {}, parametres: { cles: { transcription: "facecam/v/1/transcription.json.gz" } } }) as unknown as DemandeFacecam;

const TOUTES = ["image.gardes-visage", "image.peau-cible", "son.profil", "son.profils"];
const toutAllume = (s: Style) => {
  s.visage.peauCible = { L: 62, a: 14, b: 19, mesure: "apres-lut-bt709", version: 1 };
  s.son.profilSon = "clair";
  s.coupes.niveauxDeConfiance = true;
};

describe("réglages éteints ou service absent : l'ancien chemin", () => {
  it.each([
    ["réglages éteints, style neutre", { capacites: TOUTES }],
    ["aucun service branché", { sansServices: true, reglageGardes: true, capacites: TOUTES }],
  ])("%s : la demande part telle quelle (même objet)", async (_nom, options) => {
    const { envoyer } = await monter(options);
    for (const [route, fabriquer] of [["image", passe], ["son", son], ["transcrire", transcrire]] as const) {
      const demande = fabriquer();
      expect(await envoyer(route, demande)).toBe(demande);
    }
  });
});

describe("capacité absente : le réglage est sans effet", () => {
  it.each([["absente", []], ["illisible", "panne"]] as const)("capacité %s", async (_nom, capacites) => {
    const { envoyer } = await monter({ reglageGardes: true, capacites: capacites as string[] | "panne", style: toutAllume });
    const image = passe();
    expect(await envoyer("image", image)).toBe(image);
    const voix = son();
    expect(await envoyer("son", voix)).toBe(voix);
  });
});

describe("allumé et capable", () => {
  it("C-05 et C-03 : la passe image reçoit les gardes et la peau visée", async () => {
    const { envoyer } = await monter({ reglageGardes: true, capacites: TOUTES, style: toutAllume });
    const p = (await envoyer("image", passe())).parametres as Record<string, unknown>;
    expect(p.gardesVisage).toBe(true);
    expect(p.peauCible).toEqual({ L: 62, a: 14, b: 19 });
    expect(p.lookWill).toEqual({ murLab: [70, 1, 4] });
  });

  it("C-05 : seul `true` exact allume les gardes", async () => {
    const { envoyer } = await monter({ reglageGardes: "oui", capacites: TOUTES });
    const image = passe();
    expect(await envoyer("image", image)).toBe(image);
  });

  it.each([
    ["clair", "son.profil"],
    ["naturel", "son.profils"],
    ["aucun", "son.profils"],
  ] as const)("B-13 : le profil %s part avec la capacité %s, pas sans elle", async (profil, capacite) => {
    const style = (s: Style) => void (s.son.profilSon = profil);
    const avec = await monter({ capacites: [capacite], style });
    expect((await avec.envoyer("son", son())).parametres).toMatchObject({ profil });
    const sans = await monter({ capacites: TOUTES.filter((c) => c !== capacite), style });
    const demande = son();
    expect(await sans.envoyer("son", demande)).toBe(demande);
  });

  it("B-11a : la transcription reçoit le dépôt du son léger", async () => {
    const { envoyer } = await monter({ style: toutAllume });
    const d = await envoyer("transcrire", transcrire());
    expect((d.depots as Record<string, string>).sonLeger).toBe("https://depot.invalide/facecam/v/1/son-leger.m4a");
  });

  it("l'annulation d'un travail reste possible à travers les enveloppes (X-07a)", async () => {
    const { facecam, annuler } = await monter({ reglageGardes: true, capacites: TOUTES, style: toutAllume });
    await facecam.annuler!("image", "t");
    expect(annuler).toHaveBeenCalledWith("image", "t");
  });
});
