/**
 * Fiche D-20b (étapes 1 à 3) : le rythme des coupes et le son parmi les réglages d'une vidéo.
 * Dépôts en mémoire, moteur simulé, aligneur doublé (faux `fetch`) : aucun réseau.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE, schemaStyleVerrouille, type StyleVerrouille } from "@/domaine/facecam-style";
import { appliquerReglages, champsOuverts, lireReglages, phraseReglages } from "@/domaine/reglages-facecam-ecran";
import { partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireStyle, lireStyleCourant, ouvertureDesReglages } = await import("@/services/style-facecam");
const { reglerVideoFacecam, vueReglagesVideo } = await import("@/services/monteur-facecam");
const { ecrireParametre } = await import("@/services/_commun");

const style = (x: (s: StyleVerrouille) => void = () => {}): StyleVerrouille => {
  const s = structuredClone(STYLE_NEUTRE);
  x(s);
  return s;
};

describe("D-20b · schéma", () => {
  it("le rythme et le son sont lus par liste fermée", () => {
    expect(lireReglages({ rythmeCoupes: "serre", profilSon: "clair" })).toEqual({ valeurs: { rythmeCoupes: "serre", profilSon: "clair" }, erreurs: {} });
    expect(lireReglages({ rythmeCoupes: "tres-serre", profilSon: 12 }).erreurs).toEqual({ rythmeCoupes: "Valeur non permise.", profilSon: "Valeur non permise." });
  });

  it("le rythme demande le recalcul des coupes ET la coupe au creux ; le son, la capacité", () => {
    const creux = style((s) => (s.coupes.coupeAuCreux = true));
    const ouverts = (s: StyleVerrouille, reglages: Record<string, unknown>) => champsOuverts({ style: s, reglages }).filter((c) => c === "rythmeCoupes" || c === "profilSon");
    expect(ouverts(creux, {})).toEqual([]);
    expect(ouverts(style(), { "facecam.recalculCoupes": true })).toEqual([]);
    expect(ouverts(creux, { "facecam.recalculCoupes": true })).toEqual(["rythmeCoupes"]);
    expect(ouverts(style(), { "capacite.son.profils": true })).toEqual(["profilSon"]);
  });

  it("la phrase dit les valeurs", () => {
    expect(phraseReglages({ rythmeCoupes: "serre", profilSon: "clair" })).toBe("Coupes : plus serrées ; son : clair.");
    expect(phraseReglages({ rythmeCoupes: "actuel", profilSon: "aucun" })).toBe("Coupes : comme d'habitude ; son : ma voix telle quelle.");
  });

  it("la coupe au creux du style courant est recopiée avec le rythme, jamais avec le son seul", () => {
    const courant = style((s) => (s.coupes.coupeAuCreux = true));
    const styles = { lut: null, styleVerrouille: style((s) => (s.numero = 3)) } as Parameters<typeof appliquerReglages>[0]["styles"];
    const avant = structuredClone(styles);
    const r = appliquerReglages({ styles, valeurs: { rythmeCoupes: "serre" }, courant });
    expect([r.styleVerrouille!.coupes.rythmeCoupes, r.styleVerrouille!.coupes.coupeAuCreux]).toEqual(["serre", true]);
    expect(r.styleOrigine).toMatchObject({ "coupes.rythmeCoupes": "video" });
    expect(schemaStyleVerrouille.safeParse(r.styleVerrouille).success).toBe(true);
    const son = appliquerReglages({ styles, valeurs: { profilSon: "naturel" }, courant });
    expect([son.styleVerrouille!.son.profilSon, son.styleVerrouille!.coupes.coupeAuCreux]).toEqual(["naturel", false]);
    expect(son.styleOrigine).toMatchObject({ "son.profilSon": "video" });
    expect(styles).toEqual(avant);
  });

  it("un autre rythme ou un autre son fait refaire le montage, pas seulement l'habillage", () => {
    const signature = (s: StyleVerrouille) => signatureMontage({}, s);
    for (const change of [style((s) => (s.coupes.rythmeCoupes = "serre")), style((s) => (s.son.profilSon = "clair"))]) {
      const parties = [...partiesARefaire(signature(style()), signature(change))];
      expect(parties.some((p) => p !== "habillage")).toBe(true);
    }
  });
});

const MDP = "essai-coupes-son";
const VIDEO = "v-04";
const appels = vi.fn();
let sante: () => Promise<Response>;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
  appels.mockClear();
  sante = async () => Response.json({ capacites: ["son.profils"] });
  vi.stubEnv("STUDIO_ALIGNEUR_URL", "http://aligneur.essai");
  vi.stubGlobal("fetch", (url: string) => (appels(url), sante()));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function ouvrir() {
  await ecrireStyle(style((s) => (s.coupes.coupeAuCreux = true)), (await lireStyleCourant()).numero);
  await ecrireParametre("facecam.recalculCoupes", true);
  await ecrireParametre("facecam.ecranUnique", true);
}
async function preparerVersion() {
  const c = await construireCommande(VIDEO);
  const t = new Date().toISOString();
  await depots().versions.enregistrer({ id: "ver-d20b", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande: c, creeLe: t, majLe: t } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-d20b", statut: "prete" });
}
const versions = async () => depots().versions.lister((v) => v.videoId === VIDEO);
const travaux = async () => depots().travaux.lister((t) => t.cibleId === VIDEO);
const commandeDe = async (id: string) => (await depots().versions.obtenir(id))!.commande;

describe("D-20b · ouverture", () => {
  const ouverts = async () => (await ouvertureDesReglages()).ouverts;

  it("écran unique éteint : aucun appel à l'aligneur, son fermé", async () => {
    expect(await ouverts()).not.toContain("profilSon");
    expect(appels).not.toHaveBeenCalled();
  });

  it("un seul appel par lecture ; capacité absente, aligneur muet ou réponse illisible : champ fermé", async () => {
    await ouvrir();
    expect(await ouverts()).toEqual(expect.arrayContaining(["rythmeCoupes", "profilSon"]));
    expect(appels).toHaveBeenCalledTimes(1);
    for (const panne of [async () => Response.json({ capacites: [] }), async () => Promise.reject(new Error("muet")), async () => new Response("?")]) {
      sante = panne;
      expect(await ouverts()).not.toContain("profilSon");
    }
  });

  it("recalcul des coupes éteint : rythme caché ET refusé par l'action", async () => {
    await ouvrir();
    await ecrireParametre("facecam.recalculCoupes", false);
    await preparerVersion();
    expect((await vueReglagesVideo(VIDEO)).ouverts).not.toContain("rythmeCoupes");
    const n = (await versions()).length;
    await expect(reglerVideoFacecam(VIDEO, { rythmeCoupes: "serre" })).rejects.toMatchObject({ code: "REGLAGES_INVALIDES" });
    expect((await versions()).length).toBe(n);
  });
});

describe("D-20b · un seul travail", () => {
  it("niveau, visage, rythme et son : une version, un travail ; le style enregistré ne bouge pas", async () => {
    await ecrireStyle(style((s) => ((s.coupes.coupeAuCreux = true), (s.visage.retoucheActive = true))), (await lireStyleCourant()).numero);
    await ecrireParametre("facecam.recalculCoupes", true);
    await ecrireParametre("facecam.ecranUnique", true);
    await preparerVersion();
    const enregistre = await lireStyleCourant();
    const n = [(await versions()).length, (await travaux()).length];
    const r = (await reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre", retouche: "soigne", rythmeCoupes: "serre", profilSon: "clair" })) as { versionId: string };
    expect([(await versions()).length, (await travaux()).length]).toEqual([n[0] + 1, n[1] + 1]);
    const s = (await commandeDe(r.versionId)).styles.styleVerrouille!;
    expect([s.coupes.rythmeCoupes, s.son.profilSon, s.visage.retouche]).toEqual(["serre", "clair", "soigne"]);
    expect(await lireStyleCourant()).toEqual(enregistre);
    // Vidéo suivante : le choix lui est proposé, pas imposé.
    await depots().videos.modifier("v-05", { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
    const t = new Date().toISOString();
    await depots().versions.enregistrer({ id: "ver-suivante", videoId: "v-05", numero: 1, statut: "prete", choisie: true, commande: await construireCommande("v-05"), creeLe: t, majLe: t } as never);
    await depots().videos.modifier("v-05", { versionChoisieId: "ver-suivante" });
    // La version réglée est finie et choisie.
    await depots().videos.modifier(VIDEO, { creeLe: t, versionChoisieId: r.versionId } as Partial<Video>);
    const suivante = await vueReglagesVideo("v-05");
    expect(suivante.valeurs).toMatchObject({ rythmeCoupes: "actuel", profilSon: "actuel" });
    expect(suivante.derniers).toMatchObject({ rythmeCoupes: "serre", profilSon: "clair" });
  });

  it("le second choix, fait pendant la fabrication, n'efface pas le premier", async () => {
    await ouvrir();
    await preparerVersion();
    await reglerVideoFacecam(VIDEO, { rythmeCoupes: "serre" });
    const b = (await reglerVideoFacecam(VIDEO, { profilSon: "clair" })) as { versionId: string };
    const s = (await commandeDe(b.versionId)).styles.styleVerrouille!;
    expect([s.coupes.rythmeCoupes, s.son.profilSon]).toEqual(["serre", "clair"]);
  });
});
