/** Fiche D-20d : « garder pour mes vidéos », le retour à un style d'avant, le teint. Dépôts en mémoire, aucun réseau. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import { niveauDeLaCommande } from "@/domaine/facecam-style/niveau-animation";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireStyle, lireStyleCourant, stylesPrecedents } = await import("@/services/style-facecam");
const { reglerVideoFacecam, vueReglagesVideo } = await import("@/services/monteur-facecam");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");

const MDP = "essai-mon-style";
const VIDEO = "v-04";
const CAPACITES = ["image.lumiere-stable", "image.peau-cible", "image.planche"];

const versions = async () => depots().versions.lister((v) => v.videoId === VIDEO);
const travaux = async () => depots().travaux.lister((t) => t.cibleId === VIDEO);
const compte = async () => [(await versions()).length, (await travaux()).length];
const enregistre = () => lireParametre<unknown>("facecam.styleVerrouille", null);

async function poserStyle(x: (s: StyleVerrouille) => void): Promise<StyleVerrouille> {
  const s = structuredClone(await lireStyleCourant());
  x(s);
  return ecrireStyle(s, s.numero);
}

type Commande = Awaited<ReturnType<typeof construireCommande>>;
async function preparerVersion(x: (c: Commande) => void = () => {}) {
  const c = await construireCommande(VIDEO);
  x(c);
  const base = { id: "ver-d20d", videoId: VIDEO, numero: 90, statut: "prete" as const, choisie: true, commande: c, creeLe: new Date().toISOString(), majLe: new Date().toISOString() };
  await depots().versions.enregistrer(base as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: base.id, statut: "prete" });
  return base.id;
}

/** La vidéo a choisi elle-même ces champs. */
const choisis = (x: (s: StyleVerrouille) => void, ...chemins: string[]) => (c: Commande) => {
  x(c.styles.styleVerrouille!);
  c.styles.styleOrigine = { ...c.styles.styleOrigine, ...Object.fromEntries(chemins.map((p) => [p, "video" as const])) };
};

const numero = async () => (await lireStyleCourant()).numero;
const garder = async (plus: Record<string, unknown> = {}) => reglerVideoFacecam(VIDEO, { garderPourMesVideos: true, numeroLu: await numero(), ...plus });

function aligneurSait(capacites: string[]) {
  vi.stubEnv("STUDIO_ALIGNEUR_URL", "http://aligneur.invalid");
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ capacites })));
}

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("D-20d · garder pour mes vidéos", () => {
  it("premier enregistrement : le niveau d'animation et le volume du studio ne changent pas", async () => {
    await ecrireParametre("dosageMotion.defauts", { facecam: "sobre" });
    await ecrireParametre("facecam.bruitagesVolume", -3);
    await preparerVersion(choisis((s) => ((s.visage.dents = "claire"), (s.visage.dentsActives = true)), "visage.dents"));
    // L'interrupteur des dents est allumé dans le style courant, sans enregistrement de numéro (style neutre).
    await ecrireParametre("facecam.styleVerrouille", { courant: { ...STYLE_NEUTRE, visage: { ...STYLE_NEUTRE.visage, dentsActives: true } }, historique: [] });
    const r = await garder();
    expect(r).toMatchObject({ style: { numero: 1, phrase: "Gardé pour vos prochaines vidéos : dents claires. Les anciennes ne changent pas." } });
    const s = await lireStyleCourant();
    expect([s.animation.niveauParDefaut, s.bruitages.volume, s.visage.dents, s.visage.dentsActives]).toEqual(["sobre", -3, "claire", true]);
    expect(niveauDeLaCommande(await construireCommande(VIDEO))).toBe("sobre");
  });

  it("seuls les champs choisis dans cette vidéo sont gardés", async () => {
    await poserStyle((s) => (s.visage.retoucheActive = true));
    await preparerVersion(choisis((s) => ((s.visage.retouche = "soigne"), (s.coupes.rythmeCoupes = "pose"), (s.son.profilSon = "clair")), "visage.retouche"));
    const avant = await lireStyleCourant();
    const ancienne = JSON.stringify((await depots().versions.obtenir("ver-d20d"))!.commande);
    await garder();
    // Une vidéo déjà faite ne change pas, à l'octet.
    expect(JSON.stringify((await depots().versions.obtenir("ver-d20d"))!.commande)).toBe(ancienne);
    expect(await lireStyleCourant()).toEqual({ ...avant, numero: avant.numero + 1, visage: { ...avant.visage, retouche: "soigne" } });
  });

  it("aucun choix à elle : rien n'est écrit", async () => {
    await preparerVersion();
    const avant = await enregistre();
    expect(await garder()).toMatchObject({ phrase: "Cette vidéo n'a aucun choix à elle : rien à garder." });
    expect(await enregistre()).toEqual(avant);
  });

  it("numéro lu ancien : refus, style intact, aucune version", async () => {
    await poserStyle((s) => (s.visage.retoucheActive = true));
    await preparerVersion(choisis((s) => (s.visage.retouche = "soigne"), "visage.retouche"));
    const [avant, n] = [await enregistre(), await compte()];
    await expect(reglerVideoFacecam(VIDEO, { garderPourMesVideos: true, numeroLu: 0, retouche: "aucun" })).rejects.toMatchObject({ code: "STYLE_CHANGE" });
    expect([await enregistre(), await compte()]).toEqual([avant, n]);
  });

  it("trois choix et « garder » : le style, puis une seule version et un seul travail", async () => {
    await poserStyle((s) => (s.visage.retoucheActive = true));
    await ecrireParametre("facecam.sousTitresMaison", true);
    await preparerVersion();
    const n = await compte();
    const r = await garder({ niveauAnimation: "sobre", retouche: "soigne", placeSousTitres: "milieu" });
    expect(await compte()).toEqual([n[0] + 1, n[1] + 1]);
    expect(r).toMatchObject({ versionId: expect.any(String), style: { phrase: "Gardé pour vos prochaines vidéos : animations posé, visage soigné, sous-titres au milieu. Les anciennes ne changent pas." } });
    const s = await lireStyleCourant();
    expect([s.animation.niveauParDefaut, s.visage.retouche, s.sousTitres.position]).toEqual(["sobre", "soigne", "milieu"]);
  });

  it("« me montrer le visage » seul : écrit dans le style, aucune version, aucun travail", async () => {
    await ecrireParametre("facecam.ecranUnique", true);
    aligneurSait(CAPACITES);
    await preparerVersion();
    const [avant, n] = [(await depots().versions.obtenir("ver-d20d"))!.commande, await compte()];
    await reglerVideoFacecam(VIDEO, { montrerVisage: true });
    expect([(await lireStyleCourant()).visage.demanderValidation, await compte()]).toEqual([true, n]);
    expect((await depots().versions.obtenir("ver-d20d"))!.commande).toEqual(avant);
    expect((await vueReglagesVideo(VIDEO)).valeurs.montrerVisage).toBe(true);
  });
});

describe("D-20d · le teint", () => {
  const mesurer = async () => {
    const v = (await depots().versions.obtenir("ver-d20d"))!;
    const controles = { version: 2, visage: { peauLab: [60, 12, 16] } };
    await depots().versions.modifier(v.id, { projetMontage: { moteur: "montage-facecam", reprise: { version: 1, travaux: { cadrage: { resultat: { controles } } }, motsImportants: { source: "script", emphase: [] } } } } as never);
  };

  it("sans mesure : pas de bouton, et l'action refuse", async () => {
    await ecrireParametre("facecam.ecranUnique", true);
    aligneurSait(CAPACITES);
    await preparerVersion();
    expect((await vueReglagesVideo(VIDEO)).teintDisponible).toBeUndefined();
    await expect(reglerVideoFacecam(VIDEO, { garderCeTeint: true, numeroLu: await numero() })).rejects.toMatchObject({ code: "REGLAGES_INVALIDES" });
    expect(await enregistre()).toBeNull();
  });

  it("mesuré et capacité là : la cible est gardée, le journal ne dit aucune valeur", async () => {
    await ecrireParametre("facecam.ecranUnique", true);
    aligneurSait(CAPACITES);
    await preparerVersion();
    await mesurer();
    expect((await vueReglagesVideo(VIDEO)).teintDisponible).toBe(true);
    await reglerVideoFacecam(VIDEO, { garderCeTeint: true, numeroLu: 0 });
    expect((await lireStyleCourant()).visage.peauCible).toEqual({ L: 60, a: 12, b: 16, mesure: "apres-lut-bt709", version: 1 });
    const lignes = (await depots().evenements.lister()).filter((e) => e.message.startsWith("Style"));
    expect(lignes).toHaveLength(1);
    expect(lignes[0].message).not.toMatch(/60|12|16/);
  });

  it("capacité absente : refus", async () => {
    await preparerVersion();
    await mesurer();
    await expect(reglerVideoFacecam(VIDEO, { garderCeTeint: true, numeroLu: 0 })).rejects.toMatchObject({ code: "REGLAGES_INVALIDES" });
  });
});

describe("D-20d · revenir à un style d'avant", () => {
  it("cinq styles avant, six après : une copie du n° 2, sans rallumer un interrupteur", async () => {
    await poserStyle((s) => (s.visage.dentsActives = true));
    await poserStyle((s) => ((s.visage.dents = "claire"), (s.coupes.rythmeCoupes = "pose")));
    await poserStyle((s) => (s.visage.dents = "aucune"));
    await poserStyle((s) => delete s.visage.dentsActives);
    await poserStyle((s) => (s.coupes.rythmeCoupes = "serre"));
    await preparerVersion();
    expect((await stylesPrecedents()).courant.numero).toBe(5);
    const r = await reglerVideoFacecam(VIDEO, { reprendreStyle: 2, numeroLu: 5 }).catch((e) => e);
    // Aucune version demandée : le geste ne dépend que du style.
    expect(r).toMatchObject({ style: { numero: 6 } });
    const s = await lireStyleCourant();
    expect([s.visage.dents, s.coupes.rythmeCoupes, s.visage.dentsActives]).toEqual(["claire", "pose", undefined]);
    expect((await stylesPrecedents()).precedents.map((p) => p.numero)).toEqual([5, 4, 3, 2, 1, 0]);
  });

  it("la ligne d'un style dit les couleurs et « visage avant / après »", async () => {
    await poserStyle((s) => (s.couleurs = { lutId: "lut-axion-doux", intensite: 40 }));
    await poserStyle((s) => ((s.couleurs = { lutId: "lut-axion-naturel", intensite: 40 }), (s.visage.demanderValidation = true)));
    await poserStyle(() => {});
    const [naturel, doux] = (await stylesPrecedents()).precedents.map((p) => p.phrase);
    expect(doux).toContain("couleurs : intérieur");
    expect(doux).toContain("visage avant / après : non montré");
    expect(naturel).toContain("couleurs : extérieur");
    expect(naturel).toContain("visage avant / après : montré");
  });

  it("le n° 0 dit les défauts du studio, ceux que « revenir » applique", async () => {
    await ecrireParametre("dosageMotion.defauts", { facecam: "sobre" });
    await ecrireParametre("facecam.bruitagesVolume", -3);
    await poserStyle(() => {});
    const zero = (await stylesPrecedents()).precedents.find((p) => p.numero === 0)!.phrase;
    expect(zero).toContain("Animations : posé");
    expect(zero).toContain("bruitages : ");
    expect(zero).toBe((await stylesPrecedents()).precedents.find((p) => p.numero === 0)!.phrase);
    await preparerVersion();
    await reglerVideoFacecam(VIDEO, { reprendreStyle: 0, numeroLu: 1 });
    await poserStyle(() => {});
    expect((await stylesPrecedents()).precedents[0].phrase).toBe(zero);
  });

  it("un style illisible ne bloque pas la liste, dix au plus", async () => {
    for (let i = 0; i < 12; i++) await poserStyle(() => {});
    const brut = (await enregistre()) as { courant: unknown; historique: unknown[] };
    await ecrireParametre("facecam.styleVerrouille", { ...brut, historique: ["illisible", ...brut.historique] });
    expect((await stylesPrecedents()).precedents.map((p) => p.numero)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  });

  it("numéro inconnu, « vert », « Arial » : refus, rien d'écrit", async () => {
    await preparerVersion();
    for (const brut of [{ reprendreStyle: 9, numeroLu: 0 }, { couleurAccent: "vert" }, { police: "Arial" }, { look: "vert" }])
      await expect(reglerVideoFacecam(VIDEO, brut)).rejects.toBeTruthy();
    expect(await enregistre()).toBeNull();
  });

  it("sans session : refus pour les trois gestes", async () => {
    await preparerVersion();
    reinitialiserRequete();
    for (const geste of [{ garderPourMesVideos: true }, { garderCeTeint: true }, { reprendreStyle: 0 }])
      await expect(reglerVideoFacecam(VIDEO, { ...geste, numeroLu: 0 })).rejects.toBeTruthy();
    expect(await enregistre()).toBeNull();
  });
});
