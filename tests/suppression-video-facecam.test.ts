/**
 * X-18a : la suppression définitive voulue par la personne emporte aussi le dossier `facecam/<vidéo>/`, réglage
 * `facecam.suppressionComplete` allumé (éteint par défaut). Aucun appel réel : stockage simulé en mémoire.
 */
import { hash } from "@node-rs/argon2";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "./helpers/next-mocks";
import { dossierFacecamValide, dossierPropreValide, prefixeFacecam, prefixesDeVideo } from "@/domaine/dossiers-video";
import { creerStockageR2 } from "@/fournisseurs/r2/stockage";
import { cleResultat } from "@/moteurs/montage-facecam/chaine";
import { restesFacecam } from "../outils/restes-facecam/relever.mjs";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const videos = await import("@/services/videos");
const corbeille = await import("@/services/corbeille");
const suppression = await import("@/services/suppression-video");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const { deposerObjetSimule, objetsSimulesRestants, viderObjetsSimules, stockageSimulation } = await import("@/fournisseurs/simulation/autres");
const { outilsHabillage } = await import("@/moteurs/montage-facecam/dependances");

const ID = "v-01";
const MDP = "essai-facecam-123";
const REGLAGE = "facecam.suppressionComplete";

const PARTENT = [`facecam/${ID}/ver-1/son.flac`, `facecam/${ID}/ver-1/transcription.json.gz`, `facecam/${ID}/cartes/p1.json.gz`, `facecam/${ID}/apercus/effet-0.jpg`];
const RESTENT = [`facecam/${ID}2/ver-1/son.flac`, "facecam/v-03/ver-1/son.flac", "facecam/cartes/p1.json", `demo-facecam/${ID}/ver-1/son.flac`];

const deposer = (cles: string[]) => cles.forEach(deposerObjetSimule);
const restants = () => objetsSimulesRestants();
const allumer = (valeur: unknown = true) => ecrireParametre(REGLAGE, valeur);
const video = async () => (await depots().videos.obtenir(ID))!;
const dossiersDeMaster = (env: "prod" | "dev" = "dev") => prefixesDeVideo(env, ID);
/** Le dossier face caméra ne part qu'en production (même source que les préfixes `studio/<env>/…`). */
const enProduction = () => vi.stubEnv("NODE_ENV", "production");

beforeAll(async () => {
  process.env.SESSION_SECRET = "s".repeat(48);
  const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  viderObjetsSimules();
  await auth.seConnecter(MDP, false);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("geste de la personne, réglage allumé, en production", () => {
  beforeEach(() => {
    enProduction();
  });

  it("le dossier de la vidéo est vidé ; les voisins et les cartes partagées restent", async () => {
    await allumer();
    deposer([...PARTENT, ...RESTENT]);
    await videos.supprimerVideoDefinitivement(ID);
    expect(restants().filter((c) => c.startsWith(`facecam/${ID}/`))).toEqual([]);
    expect(restants()).toEqual(expect.arrayContaining(RESTENT));
  });

  it("vider la corbeille compte aussi", async () => {
    await allumer();
    deposer([...PARTENT, ...RESTENT]);
    await corbeille.mettreALaCorbeille([ID]);
    await corbeille.viderCorbeille([ID]);
    expect(restants()).toEqual([...RESTENT].sort());
  });

  it("un fichier du dossier cité par un document qui reste est gardé", async () => {
    await allumer();
    const citees = [PARTENT[0], PARTENT[1]];
    deposer(PARTENT);
    const publiee = (await depots().publications.lister((p) => p.videoId === ID && p.statut === "publiee"))[0];
    expect(publiee).toBeDefined();
    await depots().publications.enregistrer({ ...publiee, texte: citees[0] } as typeof publiee);
    const autre = (await depots().videos.obtenir("v-03"))!;
    await depots().videos.enregistrer({ ...autre, entrees: { ...autre.entrees, reprise: citees[1] } });
    await videos.supprimerVideoDefinitivement(ID);
    expect(restants()).toEqual([...citees].sort());
  });

  it("stockage en panne : la vidéo est supprimée, le journal dit un nombre, jamais la clé d'un fichier", async () => {
    await allumer();
    deposer(PARTENT);
    const journal = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(stockageSimulation, "supprimer").mockRejectedValue(new Error("panne"));
    await videos.supprimerVideoDefinitivement(ID);
    expect(await depots().videos.obtenir(ID)).toBeNull();
    const ecrit = JSON.stringify(journal.mock.calls);
    for (const k of PARTENT) expect(ecrit).not.toContain(k);
    expect(journal).toHaveBeenCalledWith(expect.stringContaining("face caméra"), `facecam/${ID}/`, PARTENT.length);
  });

  it("liste en panne : la suppression est faite, l'erreur est au journal", async () => {
    await allumer();
    deposer(PARTENT);
    const journal = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(stockageSimulation, "listerPrefixe").mockRejectedValue(new Error("panne"));
    await videos.supprimerVideoDefinitivement(ID);
    expect(await depots().videos.obtenir(ID)).toBeNull();
    expect(journal).toHaveBeenCalledWith(expect.stringContaining("non listé"), `facecam/${ID}/`, expect.anything());
    expect(restants()).toEqual([...PARTENT].sort());
  });
});

describe("sans les deux conditions, rien ne change", () => {
  it("réglage éteint, absent ou autre que `true` : le plan est celui d'aujourd'hui", async () => {
    enProduction();
    const geste = { decideParWilliams: true };
    expect((await suppression.planifierSuppression(await video(), geste)).dossiers).toEqual(dossiersDeMaster("prod"));
    for (const v of [false, "true", 1, null, {}]) {
      await allumer(v);
      expect((await suppression.planifierSuppression(await video(), geste)).dossiers, String(v)).toEqual(dossiersDeMaster("prod"));
    }
  });

  it("allumé sans geste de la personne : le plan est celui d'aujourd'hui ; avec : un dossier de plus", async () => {
    enProduction();
    await allumer();
    expect((await suppression.planifierSuppression(await video())).dossiers).toEqual(dossiersDeMaster("prod"));
    expect((await suppression.planifierSuppression(await video(), { decideParWilliams: true })).dossiers).toEqual([...dossiersDeMaster("prod"), `facecam/${ID}/`]);
  });

  it("hors production : jamais de dossier face caméra, geste et réglage allumé ; en production : il part", async () => {
    await allumer();
    const geste = { decideParWilliams: true };
    for (const env of ["development", "test"]) {
      vi.stubEnv("NODE_ENV", env);
      expect((await suppression.planifierSuppression(await video(), geste)).dossiers, env).toEqual(dossiersDeMaster());
    }
    enProduction();
    expect((await suppression.planifierSuppression(await video(), geste)).dossiers).toContain(`facecam/${ID}/`);
  });

  it("hors production : la suppression définitive laisse le dossier, réglage allumé", async () => {
    await allumer();
    deposer(PARTENT);
    await videos.supprimerVideoDefinitivement(ID);
    expect(restants()).toEqual([...PARTENT].sort());
  });

  it("réglage éteint : la suppression définitive laisse le dossier", async () => {
    enProduction();
    deposer(PARTENT);
    await videos.supprimerVideoDefinitivement(ID);
    expect(restants()).toEqual([...PARTENT].sort());
  });

  it("nettoyage automatique des 30 jours : dossier intact, réglage allumé", async () => {
    enProduction();
    await allumer();
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.now();
    deposer(PARTENT);
    await corbeille.mettreALaCorbeille([ID]);
    vi.setSystemTime(t0 + 31 * 86_400_000);
    expect((await corbeille.purgerCorbeille()).supprimees).toBe(1);
    expect(restants()).toEqual([...PARTENT].sort());
  });

  it("mise à la corbeille puis restauration : dossier intact", async () => {
    enProduction();
    await allumer();
    deposer(PARTENT);
    await corbeille.mettreALaCorbeille([ID]);
    await corbeille.restaurerDeLaCorbeille([ID]);
    expect(restants()).toEqual([...PARTENT].sort());
  });
});

describe("garde du dossier face caméra", () => {
  const REFUSES = ["facecam/", "facecam", "facecam/v-01", "facecam/v-01/x/", "/facecam/v-01/", "demo-facecam/v-01/", "facecam/cartes/", "facecam/../", "facecam/v 01/", "facecam//", ""];

  it("prefixeFacecam : un dossier, ou une erreur", () => {
    expect(prefixeFacecam(ID)).toBe("facecam/v-01/");
    for (const id of ["", "..", ".", "v/01", "v-01/../v-03", "v 01", "cartes"]) expect(() => prefixeFacecam(id), id).toThrow();
  });

  it("dossierFacecamValide refuse tout le reste ; la garde d'avant n'est pas élargie", () => {
    expect(dossierFacecamValide("facecam/v_01/")).toBe(true);
    for (const p of REFUSES) expect(dossierFacecamValide(p), p).toBe(false);
    expect(dossierPropreValide("facecam/v-01/")).toBe(false);
  });

  it("effacerDuStockage : un préfixe refusé n'efface rien", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    deposer([...PARTENT, ...RESTENT]);
    const avant = restants();
    await suppression.effacerDuStockage(REFUSES.filter((p) => p.endsWith("/")));
    expect(restants()).toEqual(avant);
  });

  it("les deux stockages listent le dossier d'une vidéo et refusent les autres, sans réseau", async () => {
    let appels = 0;
    const xml = "<ListBucketResult><Key>facecam/v-01/a</Key><Key>facecam/v-012/b</Key><IsTruncated>false</IsTruncated></ListBucketResult>";
    const r2 = creerStockageR2(
      { compte: "c", cleAcces: "CLE", secret: "SECRET", seau: "seau", hote: "c.r2.cloudflarestorage.com", env: "dev" },
      { fetch: (async () => (appels++, new Response(xml))) as unknown as typeof fetch },
    );
    deposer(["facecam/v-01/a", "facecam/v-012/b"]);
    for (const s of [r2, stockageSimulation]) {
      for (const p of REFUSES) await expect(s.listerPrefixe!(p), p).rejects.toThrow();
    }
    expect(appels).toBe(0);
    for (const s of [r2, stockageSimulation]) expect(await s.listerPrefixe!("facecam/v-01/")).toEqual(["facecam/v-01/a"]);
  });
});

describe("rangement des clés écrites par la chaîne", () => {
  it("cleResultat et la clé de l'habillage sont sous le dossier de la vidéo", () => {
    const c = { videoId: ID };
    const outils = outilsHabillage({ STUDIO_RENDU_URL: "https://rendu.invalid" })!;
    expect(outils).toBeDefined();
    for (const cle of [cleResultat(c, "ver-1", "son.flac"), outils.cle(c as Parameters<typeof outils.cle>[0], "finale.mp4")]) {
      expect(cle.startsWith(prefixeFacecam(ID)), cle).toBe(true);
    }
  });
});

describe("relevé des anciens restes (lecture seule)", () => {
  it("compte les fichiers des dossiers dont la vidéo n'existe plus", () => {
    const cles = ["facecam/v-01/a", "facecam/v-09/a", "facecam/v-09/x/b", "facecam/cartes/p.json", "studio/dev/videos/v-09/a", "facecam/v-09", ""];
    expect(restesFacecam(cles, ["v-01"])).toEqual({ "v-09": 2 });
    expect(restesFacecam(cles, ["v-01", "v-09"])).toEqual({});
  });
});

describe("X-19b · les réglages propres à la vidéo partent avec elle", () => {
  it("les remarques et le fil de cette vidéo sont effacés, ceux d'une autre restent", async () => {
    const autre = `${ID}2`;
    for (const cle of [`facecam.remarques.${ID}`, `facecam.fil.${ID}`, `facecam.remarques.${autre}`]) await ecrireParametre(cle, [{ texte: "essai" }]);
    await videos.supprimerVideoDefinitivement(ID);
    expect(await lireParametre(`facecam.remarques.${ID}`, null)).toBeNull();
    expect(await lireParametre(`facecam.fil.${ID}`, null)).toBeNull();
    expect(await lireParametre(`facecam.remarques.${autre}`, null)).not.toBeNull();
  });
});
