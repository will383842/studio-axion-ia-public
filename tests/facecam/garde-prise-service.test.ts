/**
 * X-18b : le service de garde des prises. Aucun appel réel : `fetch` est doublé par deux seaux en mémoire, et chaque
 * DELETE est compté. Horloge avancée à la main.
 */
import { hash } from "@node-rs/argon2";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
// Le premier chargement des services de fabrication dépasse le délai par défaut.
vi.setConfig({ testTimeout: 30_000 });

// La boucle d'effacement n'est pas encore branchée : les essais du mode réel la supposent branchée.
const boucle = vi.hoisted(() => ({ branchee: true }));
vi.mock("@/services/garde-prise-boucle", () => ({ boucleGardeBranchee: () => boucle.branchee }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const service = await import("@/services/garde-prise-facecam");

const MDP = "essai-facecam-123";
const JOUR = 86_400_000;
const DEBUT = Date.parse("2027-01-01T08:00:00.000Z");
const PRINCIPAL = "principal-essai";
const SECOURS = "secours-essai";

let env: "dev" | "prod" = "dev";
const cle = (video: string, nom = "prise", e = env) => `studio/${e}/rush/var-${video}/fic-${video}-${nom}.mov`;
const fini = (video: string) => `facecam/${video}/ver-${video}/montage.mov`;

/* --- Les deux seaux, en mémoire ------------------------------------- */

const seaux = new Map<string, Set<string>>();
const appels: { methode: string; seau: string; cle: string }[] = [];
let panne: (methode: string, seau: string, cle: string) => number | "coupe" | null = () => null;
const deletes = () => appels.filter((a) => a.methode === "DELETE");
const contenu = () => ({ principal: [...seaux.get(PRINCIPAL)!].sort(), secours: [...seaux.get(SECOURS)!].sort() });

const fauxR2 = async (url: unknown, init?: RequestInit) => {
  const [, seau, ...reste] = decodeURIComponent(new URL(String(url)).pathname).split("/");
  const k = reste.join("/");
  const methode = init?.method ?? "GET";
  appels.push({ methode, seau, cle: k });
  const p = panne(methode, seau, k);
  if (p === "coupe") throw new Error("TimeoutError");
  if (p) return new Response(null, { status: p });
  const objets = seaux.get(seau);
  if (!objets) return new Response(null, { status: 404 });
  if (methode === "DELETE") {
    objets.delete(k);
    return new Response(null, { status: 204 });
  }
  return objets.has(k) ? new Response(null, { status: 200, headers: { "content-length": "4200000000" } }) : new Response(null, { status: 404 });
};

/* --- Une vidéo face caméra prête, avec sa prise --------------------- */

const h = () => ({ creeLe: new Date().toISOString(), modifieLe: new Date().toISOString() });

interface Options {
  prises?: { nom: string; partie?: string; ratee?: boolean; cle?: string }[];
  formatId?: string;
  statut?: string;
  sansFini?: boolean;
}

async function poser(video: string, o: Options = {}) {
  const d = depots();
  const prises = o.prises ?? [{ nom: "prise" }];
  const cles: string[] = [];
  const entrees: Record<string, unknown>[] = [];
  for (const p of prises) {
    const k = p.cle ?? cle(video, p.nom);
    cles.push(k);
    await d.fichiers.enregistrer({ id: `fic-${video}-${p.nom}`, cleStockage: k, nom: "prise.mov", mime: "video/quicktime", taille: 4_200_000_000, origine: "upload", statut: "pret", ...h() } as never);
    entrees.push({ rushId: `rush-${video}-${p.nom}`, fichierId: `fic-${video}-${p.nom}`, dureeSec: 30, le: h().creeLe, ...(p.partie ? { partie: p.partie } : {}), ...(p.ratee ? { ratee: true } : {}) });
    seaux.get(PRINCIPAL)!.add(k);
    seaux.get(SECOURS)!.add(k);
  }
  const base = (await d.videos.obtenir("v-01"))!;
  await d.videos.enregistrer({ ...base, id: video, titre: `Titre ${video}`, formatId: o.formatId ?? "facecam", statut: (o.statut ?? "prete") as never, versionChoisieId: `ver-${video}`, entrees: { origine: "tournage", prises: entrees }, ...h() });
  await d.versions.enregistrer({ id: `ver-${video}`, videoId: video, numero: 1, statut: "prete", choisie: true, commande: { videoId: video, formatId: o.formatId ?? "facecam", entrees: {}, prises: cles.map((k, i) => ({ id: String(entrees[i].rushId), partie: "version", cle: k, mime: "video/quicktime", dureeSec: 30, segmentIds: [] })) }, ...h() } as never);
  await d.fichiers.enregistrer({ id: `fini-${video}`, cleStockage: fini(video), nom: "montage.mov", mime: "video/quicktime", taille: 1000, origine: "fournisseur", statut: "pret", ...h() } as never);
  await d.sorties.enregistrer({ id: `sortie-${video}`, videoId: video, versionId: `ver-${video}`, ratio: "9:16", fichierId: `fini-${video}`, vignetteFichierId: `fini-${video}`, ...h() } as never);
  await d.travaux.enregistrer({ id: `trav-${video}`, type: "fabrication", cibleId: video, versionId: `ver-${video}`, titre: "Fabrication", etapes: [], statut: "termine", progression: 100, tentatives: 0, cleIdempotence: `trav-${video}`, fournisseurUtilise: "simulation", termineLe: h().creeLe, ...h() } as never);
  if (!o.sansFini) seaux.get(PRINCIPAL)!.add(fini(video));
  return cles;
}

const etat = (video: string) => lireParametre<Record<string, unknown> | null>(`gardePriseFacecam.${video}`, null);
const notifications = async (video: string) => (await depots().notifications.lister((n) => n.lien === `/videos/${video}`)).map((n) => n.message ?? n.titre);
const avancer = (jours: number) => vi.setSystemTime(Date.now() + jours * JOUR);
const tour = () => service.avancerGardePrises();

/** L'horloge avancée fait expirer la session : la personne se reconnecte avant de répondre. */
async function connecter() {
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
}

/** Avis, puis question : la carte est montrée. */
async function jusquAlaQuestion(video: string) {
  avancer(23);
  await tour();
  avancer(7);
  await tour();
  expect((await etat(video))?.statut).toBe("demandee");
  await connecter();
}

const enProduction = () => {
  env = "prod";
  vi.stubEnv("NODE_ENV", "production");
};
const modeReelAllume = () => ecrireParametre("facecam.gardeJours.mode", "reel");

beforeAll(async () => {
  process.env.SESSION_SECRET = "s".repeat(48);
  const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
});

beforeEach(async () => {
  env = "dev";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(DEBUT);
  vi.stubEnv("R2_ACCOUNT_ID", "compte");
  vi.stubEnv("R2_ACCESS_KEY_ID", "acces");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
  vi.stubEnv("R2_BUCKET", PRINCIPAL);
  vi.stubEnv("R2_BUCKET_SECOURS", SECOURS);
  vi.stubGlobal("fetch", fauxR2);
  seaux.clear();
  seaux.set(PRINCIPAL, new Set());
  seaux.set(SECOURS, new Set());
  appels.length = 0;
  panne = () => null;
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await ecrireParametre("facecam.gardeJours.prises", 30);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("le silence ne vaut jamais oui", () => {
  it("60 puis 365 jours sans réponse, mode réel en production : les deux seaux sont intacts", async () => {
    enProduction();
    await modeReelAllume();
    await poser("v-a");
    const avant = contenu();
    await tour();
    for (let i = 0; i < 15; i++) {
      avancer(i < 2 ? 30 : 25);
      await tour();
    }
    expect(Date.now() - DEBUT).toBeGreaterThan(365 * JOUR);
    expect(deletes()).toEqual([]);
    expect(contenu()).toEqual(avant);
    expect((await etat("v-a"))?.statut).toBe("demandee");
    expect(await notifications("v-a")).toHaveLength(2); // l'avis et la question, plus aucune relance
  });

  it("durée absente ou hors bornes : rien n'est proposé, rien n'est appelé", async () => {
    await poser("v-a");
    for (const v of [null, 6, 366, "30"]) {
      await ecrireParametre("facecam.gardeJours.prises", v);
      avancer(100);
      await tour();
    }
    expect(await etat("v-a")).toBeNull();
    expect(appels).toEqual([]);
  });
});

describe("avis puis question", () => {
  it("rien avant, l'avis 7 jours avant, la question au jour dit", async () => {
    await poser("v-a");
    avancer(22);
    await tour();
    expect(await notifications("v-a")).toEqual([]);
    avancer(1);
    await tour();
    await tour();
    expect(await notifications("v-a")).toEqual(["Dans 7 jours, le studio vous demandera s'il peut effacer la prise de « Titre v-a ». Rien ne part sans votre oui."]);
    expect(await etat("v-a")).toBeNull();
    avancer(7);
    await tour();
    expect((await etat("v-a"))?.statut).toBe("demandee");
    expect(await notifications("v-a")).toHaveLength(2);
  });

  it("durée allumée sur une vieille vidéo : l'avis garde ses 7 jours d'avance", async () => {
    await poser("v-a");
    avancer(200);
    await tour();
    expect(await etat("v-a")).toBeNull();
    avancer(7);
    await tour();
    expect((await etat("v-a"))?.statut).toBe("demandee");
  });

  it("une retouche réussie repousse l'échéance", async () => {
    await poser("v-a");
    avancer(20);
    const t = (await depots().travaux.obtenir("trav-v-a"))!;
    await depots().travaux.enregistrer({ ...t, id: "trav-v-a-2", type: "retouche", termineLe: new Date().toISOString() });
    avancer(15);
    await tour();
    expect(await etat("v-a")).toBeNull();
    expect(await notifications("v-a")).toEqual([]);
  });

  it.each([
    ["autre format", { formatId: "avocat" }],
    ["pas prête", { statut: "en_fabrication" }],
    ["à la corbeille ou archivée", { statut: "archivee" }],
    ["vidéo finie manquante", { sansFini: true }],
  ])("%s : pas de question, pas d'effacement", async (_n, options) => {
    await poser("v-a", options);
    avancer(60);
    await tour();
    avancer(7);
    await tour();
    expect(await etat("v-a")).toBeNull();
    expect(deletes()).toEqual([]);
  });

  it("un travail en cours : pas de question", async () => {
    await poser("v-a");
    const t = (await depots().travaux.obtenir("trav-v-a"))!;
    await depots().travaux.enregistrer({ ...t, id: "trav-v-a-2", statut: "en_cours", termineLe: undefined });
    avancer(60);
    await tour();
    expect(await etat("v-a")).toBeNull();
  });

  it("prise déjà absente des deux seaux : « effacée », aucune question", async () => {
    const [k] = await poser("v-a");
    seaux.get(PRINCIPAL)!.delete(k);
    seaux.get(SECOURS)!.delete(k);
    avancer(30);
    await tour();
    avancer(7);
    await tour();
    expect((await etat("v-a"))?.statut).toBe("effacee");
    expect(await notifications("v-a")).toEqual([]); // ni avis ni question : il n'y a plus rien à effacer
  });
});

describe("l'inventaire", () => {
  it("lecture seule ; chaque prise, ratée comprise, une fois", async () => {
    await poser("v-a", { prises: [{ nom: "une", ratee: true }, { nom: "deux" }] });
    const avant = contenu();
    const i = await service.inventorierPrise("v-a");
    expect(i.aEffacer.map((x) => x.cle)).toEqual([cle("v-a", "une"), cle("v-a", "deux")]);
    expect(i.aEffacer[0]).toMatchObject({ octets: 4_200_000_000, principal: "present", secours: "present" });
    expect(i.gardees).toEqual([]);
    expect(appels.every((a) => a.methode === "HEAD")).toBe(true);
    expect(contenu()).toEqual(avant);
  });

  it("prise filmée par parties : gardée", async () => {
    await poser("v-a", { prises: [{ nom: "corps", partie: "corps" }, { nom: "debut", partie: "debut" }, { nom: "fin", partie: "fin" }] });
    expect(await service.inventorierPrise("v-a")).toEqual({ aEffacer: [], gardees: [{ raison: "par-parties", nombre: 3 }] });
  });

  it.each([
    "",
    "studio/dev/rush/",
    "studio/dev/rush/a/../b.mov",
    "facecam/v-a/x.mp4",
    "studio/dev/elements/a/b.mov",
    "studio/sauvegardes/base.sql",
    "studio/prod/rush/var-v-a/fic.mov", // `prod` hors production : jamais mêlé
  ])("clé %j : hors convention, rien n'est effacé", async (k) => {
    await poser("v-a", { prises: [{ nom: "prise", cle: k }] });
    expect((await service.inventorierPrise("v-a")).aEffacer).toEqual([]);
  });

  it("en production, une clé `studio/dev/` n'est jamais effacée", async () => {
    enProduction();
    await poser("v-a", { prises: [{ nom: "prise", cle: "studio/dev/rush/var-v-a/fic.mov" }] });
    expect((await service.inventorierPrise("v-a")).aEffacer).toEqual([]);
  });

  it("v-01 et v-012 : chacune sa prise ; un fichier partagé est gardé", async () => {
    await poser("v-b1");
    await poser("v-b12");
    expect((await service.inventorierPrise("v-b1")).aEffacer.map((x) => x.cle)).toEqual([cle("v-b1")]);
  });

  it.each([
    ["une autre vidéo", async () => {
      const v = (await depots().videos.obtenir("v-b12"))!;
      await depots().videos.enregistrer({ ...v, entrees: { ...v.entrees, reprise: "fic-v-a-prise" } });
    }],
    ["la version d'une autre vidéo", async () => {
      const ver = (await depots().versions.obtenir("ver-v-b12"))!;
      await depots().versions.enregistrer({ ...ver, commande: { ...ver.commande, prises: [{ id: "x", partie: "version", cle: cle("v-a"), mime: "video/quicktime", dureeSec: 1, segmentIds: [] }] } });
    }],
    ["un élément (fiche d'extraits)", async () => {
      const e = (await depots().elements.lister())[0];
      await depots().elements.enregistrer({ ...e, id: "el-essai", valeur: { type: "source-extraits", fiche: { videoId: "v-a", famille: [], source: cle("v-a") } } } as never);
    }],
    ["une séance", async () => {
      await depots().sessionsTournage.enregistrer({ id: "ses-1", varianteIds: [], prises: [], etat: "terminee", note: "rush-v-a-prise", ...h() } as never);
    }],
  ])("prise citée par %s : gardée, et dit", async (_n, citer) => {
    await poser("v-a");
    await poser("v-b12");
    await citer();
    expect(await service.inventorierPrise("v-a")).toEqual({ aEffacer: [], gardees: [{ raison: "partagee", nombre: 1 }] });
  });
});

describe("la liste des copies Drive", () => {
  const ligne = (entiteId: string) => ({ id: "drv-1", typeEntite: "rush", entiteId, fichierId: "fic-v-a-prise", cle: cle("v-a"), statut: "termine" });

  async function importer(entiteId: (v: { varianteId: string }) => string) {
    await poser("v-a");
    const v = (await depots().videos.obtenir("v-a"))!;
    await depots().videos.enregistrer({ ...v, varianteId: "var-v-a" });
    await ecrireParametre("googleDrive.imports", [ligne(entiteId({ varianteId: "var-v-a" }))]);
    return service.inventorierPrise("v-a");
  }

  it("la ligne de la même vidéo ne retient pas la prise", async () => {
    expect((await importer((v) => v.varianteId)).aEffacer.map((x) => x.cle)).toEqual([cle("v-a")]);
  });

  it("la ligne d'une autre vidéo la retient", async () => {
    expect(await importer(() => "var-autre")).toEqual({ aEffacer: [], gardees: [{ raison: "partagee", nombre: 1 }] });
  });
});

describe("à blanc (le mode par défaut)", () => {
  async function ouiABlanc() {
    await poser("v-a");
    await jusquAlaQuestion("v-a");
    const avant = contenu();
    const r = await service.repondreEffacementPrise("v-a", "oui");
    for (let i = 0; i < 4; i++) {
      avancer(2);
      await tour();
    }
    expect(deletes()).toEqual([]);
    expect(contenu()).toEqual(avant);
    return r;
  }

  it("le oui interroge les deux seaux, dit ce qui serait parti, n'efface rien", async () => {
    const r = await ouiABlanc();
    expect(r).toMatchObject({ statut: "demandee", aBlanc: { aEffacer: [{ cle: cle("v-a"), principal: "present", secours: "present" }], gardees: [] } });
  });

  it.each(["Reel", "REEL", true, 1, "oui"])("mode mal écrit %j, en production : à blanc, zéro DELETE", async (mode) => {
    enProduction();
    await ecrireParametre("facecam.gardeJours.mode", mode);
    expect((await ouiABlanc()).statut).toBe("demandee");
  });

  it("hors production : à blanc même en mode « reel »", async () => {
    await modeReelAllume();
    expect((await ouiABlanc()).statut).toBe("demandee");
  });

  it("secours non configuré : le mode réel est interdit, rien n'est effacé, la carte le dit", async () => {
    enProduction();
    await modeReelAllume();
    vi.stubEnv("R2_BUCKET_SECOURS", "");
    const [k] = await poser("v-a");
    await jusquAlaQuestion("v-a");
    const r = await service.repondreEffacementPrise("v-a", "oui");
    await tour();
    expect(r).toMatchObject({ statut: "demandee", aBlanc: { aEffacer: [{ cle: k, secours: "inconnu" }] } });
    expect((await service.vueGardePrise("v-a"))?.secoursAbsent).toBe(true);
    expect(deletes()).toEqual([]);
  });

  it("un oui à blanc ne devient pas un effacement quand le mode réel s'allume", async () => {
    enProduction();
    await poser("v-a");
    await jusquAlaQuestion("v-a");
    await service.repondreEffacementPrise("v-a", "oui");
    await modeReelAllume();
    await tour();
    expect(deletes()).toEqual([]);
  });

  it.each([
    ["mode coupé", () => ecrireParametre("facecam.gardeJours.mode", null), () => modeReelAllume()],
    ["durée vidée", () => ecrireParametre("facecam.gardeJours.prises", null), () => ecrireParametre("facecam.gardeJours.prises", 30)],
    ["secours absent", async () => void vi.stubEnv("R2_BUCKET_SECOURS", ""), async () => void vi.stubEnv("R2_BUCKET_SECOURS", SECOURS)],
    ["hors production", async () => void vi.stubEnv("NODE_ENV", "test"), async () => void vi.stubEnv("NODE_ENV", "production")],
  ])("oui, puis %s, rallumé 200 jours après : aucun DELETE sans un nouveau oui", async (_n, couper, rallumer) => {
    enProduction();
    await modeReelAllume();
    await poser("v-a");
    await jusquAlaQuestion("v-a");
    await service.repondreEffacementPrise("v-a", "oui");
    await couper();
    await tour();
    expect(deletes()).toEqual([]);
    expect((await etat("v-a"))?.statut).toBe("demandee");
    avancer(200);
    await rallumer();
    await tour();
    await tour();
    expect(deletes()).toEqual([]);
    expect((await notifications("v-a")).at(-1)).toContain("nouveau oui");
    await connecter();
    await service.repondreEffacementPrise("v-a", "oui");
    await tour();
    expect(deletes()).toHaveLength(2);
  });
});

describe("le oui se retire tant qu'aucune clé n'est partie", () => {
  beforeEach(async () => {
    enProduction();
    await modeReelAllume();
  });

  async function oui(options: Options = {}) {
    const cles = await poser("v-a", options);
    await jusquAlaQuestion("v-a");
    await service.repondreEffacementPrise("v-a", "oui");
    return cles;
  }

  const retraits = [
    ["« Non »", () => service.repondreEffacementPrise("v-a", "non")],
    ["« garde ma prise »", () => service.demandeDePriseAuChat("v-a", "garde ma prise")],
  ] as const;

  it.each(retraits)("%s après le oui : gardée, zéro DELETE", async (_n, retirer) => {
    await oui();
    await retirer();
    await tour();
    expect((await etat("v-a"))?.statut).toBe("gardee");
    expect(deletes()).toEqual([]);
  });

  it.each(retraits)("%s après un refus du stockage (rien n'est parti) : accepté", async (_n, retirer) => {
    await oui();
    panne = (m) => (m === "DELETE" ? 403 : null);
    await tour();
    await retirer();
    expect((await etat("v-a"))?.statut).toBe("gardee");
  });

  it.each([
    ["le secours refuse", () => (panne = (m, s) => (m === "DELETE" && s === SECOURS ? 403 : null))],
    ["le principal ne répond plus après le DELETE", () => {
      let parti = false;
      panne = (m, s) => {
        if (m === "DELETE" && s === PRINCIPAL) parti = true;
        return m === "HEAD" && s === PRINCIPAL && parti ? 500 : null;
      };
    }],
  ])("%s : une clé est peut-être partie, « Non » est refusé, même après « echec »", async (_n, casser) => {
    await oui();
    casser();
    for (let i = 0; i < 3; i++) {
      await tour();
      await expect(service.repondreEffacementPrise("v-a", "non")).rejects.toMatchObject({ code: "TROP_TARD" });
      expect(await service.demandeDePriseAuChat("v-a", "garde ma prise")).toContain("déjà");
    }
  });

  it("mode coupé : la retouche ne dit pas « effacée » d'une prise intacte", async () => {
    await oui();
    await expect(service.exigerPrise("v-a")).rejects.toThrow("en cours");
    await expect(service.exigerPrise("v-a")).rejects.not.toThrow("a été effacée");
    await ecrireParametre("facecam.gardeJours.mode", null);
    await expect(service.exigerPrise("v-a")).resolves.toBeUndefined();
  });
});

describe("mode réel : après un oui seulement", () => {
  beforeEach(async () => {
    enProduction();
    await modeReelAllume();
  });

  async function direOui(video = "v-a", options: Options = {}) {
    const cles = await poser(video, options);
    await jusquAlaQuestion(video);
    const r = await service.repondreEffacementPrise(video, "oui");
    return { cles, r };
  }

  describe("tant que la boucle n'est pas branchée", () => {
    beforeEach(() => void (boucle.branchee = false));
    afterEach(() => void (boucle.branchee = true));

    it("le oui réel est refusé clairement : rien n'est mis en attente, rien ne bloque", async () => {
      await expect(direOui()).rejects.toMatchObject({ code: "EFFACEMENT_INDISPONIBLE" });
      expect(await etat("v-a")).toMatchObject({ statut: "demandee" });
      expect(deletes()).toEqual([]);
      await expect(service.exigerPrise("v-a")).resolves.toBeUndefined();
      expect(await service.repondreEffacementPrise("v-a", "non")).toMatchObject({ statut: "gardee" });
    });
  });

  it("rien dans la requête de l'écran ; la boucle efface le principal PUIS le secours, et rien d'autre", async () => {
    await poser("v-b12");
    const { r } = await direOui();
    expect(r).toMatchObject({ statut: "a-effacer", cles: [cle("v-a")] });
    expect(deletes()).toEqual([]);
    await tour();
    expect(deletes()).toEqual([
      { methode: "DELETE", seau: PRINCIPAL, cle: cle("v-a") },
      { methode: "DELETE", seau: SECOURS, cle: cle("v-a") },
    ]);
    expect(contenu()).toEqual({ principal: [cle("v-b12"), fini("v-a"), fini("v-b12")].sort(), secours: [cle("v-b12")] });
    expect(await etat("v-a")).toMatchObject({ statut: "effacee", cles: [cle("v-a")] });
    const f = (await depots().fichiers.obtenir("fic-v-a-prise"))!;
    expect([f.statut, f.cleStockage]).toEqual(["refuse", cle("v-a")]);
    const journal = (await depots().evenements.lister((e) => e.type === "garde-prise")).map((e) => e.message).join("\n");
    expect(journal).toContain("v-a");
    expect(journal).not.toContain("studio/");
    expect(journal).not.toContain("https:");
  });

  it("studio arrêté plus de 7 jours après le oui : rien ne part, la question est reposée", async () => {
    await direOui();
    avancer(8);
    await tour();
    expect(deletes()).toEqual([]);
    expect(await etat("v-a")).toMatchObject({ statut: "demandee" });
    // Un oui neuf, lui, s'exécute.
    await connecter();
    await service.repondreEffacementPrise("v-a", "oui");
    await tour();
    expect((await etat("v-a"))?.statut).toBe("effacee");
  });

  it.each([
    ["illisible", "pas une date"],
    ["absente", undefined],
    ["future", "2031-01-01T00:00:00.000Z"],
  ])("date du oui %s : le oui est refusé, la question est reposée", async (_n, ouiLe) => {
    await direOui();
    await ecrireParametre("gardePriseFacecam.v-a", { ...(await etat("v-a")), ouiLe });
    await tour();
    expect(deletes()).toEqual([]);
    expect(await etat("v-a")).toMatchObject({ statut: "demandee" });
  });

  it.each([
    ["8 jours après", undefined],
    ["à date illisible", "pas une date"],
    // Des fonctions : l'horloge simulée n'est posée qu'au début de l'essai. Les 8 jours passés, la date reste devant.
    ["à date future proche", () => new Date(Date.now() + 8 * 86_400_000 + 3_600_000).toISOString()],
    ["à date future lointaine", () => "2031-01-01T00:00:00.000Z"],
  ])("revue remise en route %s : la copie de secours est gardée, « revu »", async (_n, le) => {
    await direOui();
    await tour();
    seaux.get(SECOURS)!.add(cle("v-a"));
    appels.length = 0;
    if (le) await ecrireParametre("gardePriseFacecam.v-a", { ...(await etat("v-a")), le: typeof le === "function" ? le() : le });
    avancer(8);
    await tour();
    expect(deletes()).toEqual([]);
    expect(contenu().secours).toContain(cle("v-a"));
    expect(await etat("v-a")).toMatchObject({ statut: "effacee", revu: true });
  });

  it("partagée entre le oui et l'effacement : gardée, et dit", async () => {
    await poser("v-b12");
    await direOui();
    const v = (await depots().videos.obtenir("v-b12"))!;
    await depots().videos.enregistrer({ ...v, entrees: { ...v.entrees, reprise: "fic-v-a-prise" } });
    await tour();
    expect(deletes()).toEqual([]);
    expect(await etat("v-a")).toMatchObject({ statut: "gardee" });
  });

  it("la vidéo finie disparaît après le oui : rien n'est effacé", async () => {
    await direOui();
    seaux.get(PRINCIPAL)!.delete(fini("v-a"));
    await tour();
    expect(deletes()).toEqual([]);
    expect((await etat("v-a"))?.statut).toBe("a-effacer");
  });

  it.each([
    ["500", 500 as const],
    ["délai dépassé", "coupe" as const],
    ["refus", 403 as const],
  ])("le principal répond %s : restes, jamais « effacée », secours intact, « echec » au 3e essai", async (_n, reponse) => {
    const { cles } = await direOui();
    panne = (m, s) => (m === "DELETE" && s === PRINCIPAL ? reponse : null);
    await tour();
    expect(await etat("v-a")).toMatchObject({ statut: "a-effacer", essais: 1, restes: cles });
    await tour();
    await tour();
    await tour();
    expect(await etat("v-a")).toMatchObject({ statut: "echec", restes: cles });
    expect(deletes().filter((a) => a.seau === SECOURS)).toEqual([]);
    expect(deletes()).toHaveLength(3);
    // « Réessayer » : la panne passée, tout part.
    panne = () => null;
    await service.repondreEffacementPrise("v-a", "oui");
    await tour();
    expect((await etat("v-a"))?.statut).toBe("effacee");
  });

  it("après le DELETE, « pas de réponse » n'est pas « absent »", async () => {
    await direOui();
    let efface = false;
    panne = (m, s) => {
      if (m === "DELETE" && s === SECOURS) efface = true;
      return m === "HEAD" && s === SECOURS && efface ? 500 : null;
    };
    await tour();
    expect(await etat("v-a")).toMatchObject({ statut: "a-effacer", restes: [cle("v-a")] });
  });

  it("redémarrage au milieu : seules les clés restantes sont reprises", async () => {
    const { cles } = await direOui("v-a", { prises: [{ nom: "une" }, { nom: "deux" }] });
    panne = (m, _s, k) => (m === "DELETE" && k === cles[1] ? "coupe" : null);
    await tour();
    expect(await etat("v-a")).toMatchObject({ statut: "a-effacer", restes: [cles[1]] });
    panne = () => null;
    appels.length = 0;
    await tour();
    expect(deletes().map((a) => a.cle)).toEqual([cles[1], cles[1]]);
    expect(await etat("v-a")).toMatchObject({ statut: "effacee", cles });
  });

  it("deux oui à la fois : un seul effacement", async () => {
    await poser("v-a");
    await jusquAlaQuestion("v-a");
    const [a, b] = await Promise.all([service.repondreEffacementPrise("v-a", "oui"), service.repondreEffacementPrise("v-a", "oui")]);
    expect([a.statut, b.statut]).toEqual(["a-effacer", "a-effacer"]);
    await Promise.all([tour(), tour()]);
    expect(deletes()).toHaveLength(2);
  });

  it("présente à nouveau dans le secours 36 h après : effacée une fois de plus, puis « revu »", async () => {
    await direOui();
    await tour();
    seaux.get(SECOURS)!.add(cle("v-a"));
    appels.length = 0;
    vi.setSystemTime(Date.now() + 35 * 3_600_000);
    await tour();
    expect(deletes()).toEqual([]);
    vi.setSystemTime(Date.now() + 3_600_000);
    await tour();
    expect(deletes()).toEqual([{ methode: "DELETE", seau: SECOURS, cle: cle("v-a") }]);
    expect(await etat("v-a")).toMatchObject({ statut: "effacee", revu: true });
    seaux.get(SECOURS)!.add(cle("v-a"));
    avancer(5);
    await tour();
    expect(deletes()).toHaveLength(1);
  });

  it("une vidéo à la fois", async () => {
    await poser("v-a");
    await poser("v-b12");
    await jusquAlaQuestion("v-a");
    await service.repondreEffacementPrise("v-a", "oui");
    await service.repondreEffacementPrise("v-b12", "oui");
    await tour();
    expect(new Set(deletes().map((a) => a.cle))).toEqual(new Set([cle("v-a")]));
    await tour();
    expect(deletes()).toHaveLength(4);
  });
});

describe("la réponse « non » et le chat", () => {
  it("non : question reposée après la même durée", async () => {
    await poser("v-a");
    await jusquAlaQuestion("v-a");
    const r = await service.repondreEffacementPrise("v-a", "non");
    expect(r).toEqual({ statut: "gardee", jusquAu: new Date(Date.now() + 30 * JOUR).toISOString() });
    avancer(22);
    await tour();
    expect((await etat("v-a"))?.statut).toBe("gardee");
    avancer(1);
    await tour();
    avancer(7);
    await tour();
    expect((await etat("v-a"))?.statut).toBe("demandee");
  });

  it("« garde ma prise » vaut « non » ; « efface ma prise » n'efface pas, montre la carte, et n'appelle pas Claude", async () => {
    enProduction();
    await modeReelAllume();
    await poser("v-a");
    expect(await service.demandeDePriseAuChat("v-a", "efface ma prise")).toBe("Touchez « Oui, effacer » sur la page de la vidéo.");
    expect((await etat("v-a"))?.statut).toBe("demandee");
    await tour();
    expect(deletes()).toEqual([]);
    expect(await service.demandeDePriseAuChat("v-a", "garde ma prise")).toContain("gard");
    expect((await etat("v-a"))?.statut).toBe("gardee");
    expect(await service.demandeDePriseAuChat("v-a", "change la musique")).toBeNull();
    expect(appels.filter((a) => a.seau !== PRINCIPAL && a.seau !== SECOURS)).toEqual([]);
  });
});

describe("refus", () => {
  it("sans session : refus", async () => {
    await poser("v-a");
    await jusquAlaQuestion("v-a");
    reinitialiserRequete();
    await expect(service.repondreEffacementPrise("v-a", "oui")).rejects.toThrow();
    expect((await etat("v-a"))?.statut).toBe("demandee");
  });

  it("autre format, ou aucune question posée : refus", async () => {
    await poser("v-a", { formatId: "avocat" });
    await poser("v-b12");
    await expect(service.repondreEffacementPrise("v-a", "oui")).rejects.toThrow();
    await expect(service.repondreEffacementPrise("v-b12", "oui")).rejects.toThrow();
    expect(deletes()).toEqual([]);
  });
});

describe("exigerPrise : une retouche ne part pas sans prise", () => {
  const MESSAGE = "La prise a été effacée : renvoyez-la pour changer les coupes, le son, l'image ou les formats.";

  /** La version choisie porte la reprise (signature) de son montage. */
  async function prete() {
    const { signatureMontage } = await import("@/moteurs/montage-facecam/retouche");
    await poser("v-a");
    const ver = (await depots().versions.obtenir("ver-v-a"))!;
    await depots().versions.enregistrer({ ...ver, projetMontage: { moteur: "montage-facecam", reprise: { version: 1, signature: signatureMontage(ver.commande.entrees), travaux: {}, dureeSec: 30 } } });
    return ver.commande.entrees;
  }

  const effacee = () => ecrireParametre("gardePriseFacecam.v-a", { statut: "effacee", le: new Date().toISOString(), cles: [cle("v-a")] });

  it("prise là : tout passe", async () => {
    await prete();
    await expect(service.exigerPrise("v-a")).resolves.toBeUndefined();
  });

  it.each([
    ["coupes", { facecam: { coupes: { auto: [{ debutSec: 1, finSec: 2 }] } } }],
    ["son", { facecamMonteur: { son: { musique: "autre" } } }],
    ["image", { facecam: { image: { lumiere: "plus" } } }],
    ["format (sans nouvelles entrées)", undefined],
  ])("%s : refus", async (_n, entrees) => {
    await prete();
    await effacee();
    const { signatureMontage, partiesARefaire } = await import("@/moteurs/montage-facecam/retouche");
    if (entrees) expect(partiesARefaire(signatureMontage({}), signatureMontage(entrees)).size).toBeGreaterThan(1);
    await expect(service.exigerPrise("v-a", entrees)).rejects.toMatchObject({ code: "PRISE_EFFACEE", message: MESSAGE });
  });

  it("carte et sous-titre (habillage seul) : acceptés", async () => {
    const entrees = await prete();
    await effacee();
    await expect(service.exigerPrise("v-a", entrees)).resolves.toBeUndefined();
  });

  it("effacement en attente : refus aussi ; prise renvoyée : tout repasse", async () => {
    enProduction();
    await modeReelAllume();
    await prete();
    await ecrireParametre("gardePriseFacecam.v-a", { statut: "a-effacer", ouiLe: new Date().toISOString(), cles: [cle("v-a")], essais: 0 });
    await expect(service.exigerPrise("v-a")).rejects.toMatchObject({ code: "PRISE_EFFACEE" });
    await effacee();
    const ver = (await depots().versions.obtenir("ver-v-a"))!;
    await depots().versions.enregistrer({ ...ver, commande: { ...ver.commande, prises: [{ id: "r2", partie: "version", cle: cle("v-a", "neuve"), mime: "video/quicktime", dureeSec: 30, segmentIds: [] }] } });
    await expect(service.exigerPrise("v-a")).resolves.toBeUndefined();
  });
});

describe("relecture", () => {
  it("principal effacé puis « Non, garder » refusé sur un échec : la retouche reste refusée", async () => {
    enProduction();
    await modeReelAllume();
    await poser("v-a");
    await jusquAlaQuestion("v-a");
    await service.repondreEffacementPrise("v-a", "oui");
    panne = (m, s) => (m === "DELETE" && s === SECOURS ? 500 : null);
    await tour();
    await tour();
    await tour();
    expect((await etat("v-a"))?.statut).toBe("echec");
    await expect(service.repondreEffacementPrise("v-a", "non")).rejects.toMatchObject({ code: "TROP_TARD" });
    await expect(service.exigerPrise("v-a")).rejects.toMatchObject({ code: "PRISE_EFFACEE" });
  });

  it("prise déjà absente : notée une fois, le stockage n'est plus interrogé", async () => {
    const [k] = await poser("v-a");
    seaux.get(PRINCIPAL)!.delete(k);
    seaux.get(SECOURS)!.delete(k);
    avancer(30);
    await tour();
    expect(await etat("v-a")).toMatchObject({ statut: "effacee", cles: [k] });
    appels.length = 0;
    avancer(1);
    await tour();
    expect(appels).toEqual([]);
  });

  it("rien d'effaçable : la boucle ne réinterroge qu'une fois par heure", async () => {
    await poser("v-a", { prises: [{ nom: "corps", partie: "corps" }] });
    avancer(30);
    await tour();
    expect(appels.length).toBeGreaterThan(0);
    appels.length = 0;
    await tour();
    expect(appels).toEqual([]);
  });
});

describe("la ligne des réglages", () => {
  it("durée et mode effectifs", async () => {
    expect(await service.reglagesGardePrises()).toEqual({ jours: 30, reel: false });
    await modeReelAllume();
    expect((await service.reglagesGardePrises()).reel).toBe(false);
    enProduction();
    expect(await service.reglagesGardePrises()).toEqual({ jours: 30, reel: true });
  });
});

describe("le retrait branché : SIMULATION seulement", () => {
  const dire = async () => (await import("@/services/suppression-video")).direRetraitPrises();
  const dits = () => vi.mocked(console.info).mock.calls.map((c) => String(c[0])).filter((m) => m.includes("serait retirée"));

  it("sans durée réglée : aucun appel au stockage, aucune écriture", async () => {
    await ecrireParametre("facecam.gardeJours.prises", null);
    await poser("v-a");
    avancer(400);
    const avant = JSON.stringify(await depots().parametres.lister());
    expect(await dire()).toEqual([]);
    expect(appels).toEqual([]);
    expect(JSON.stringify(await depots().parametres.lister())).toBe(avant);
  });

  it("au terme, dit ce qu'il retirerait ; avant le terme ou prise gardée, rien", async () => {
    await poser("v-a");
    avancer(29);
    expect(await dire()).toEqual([]);
    avancer(2);
    expect(await dire()).toEqual([expect.stringContaining("v-a : 1 fichier(s), 4,2 Go")]);
    await ecrireParametre("gardePriseFacecam.v-a", { statut: "gardee", jusquAu: new Date(Date.now() + 10 * JOUR).toISOString() });
    avancer(1);
    expect(await dire()).toEqual([]);
  });

  it("vidéo finie manquante : rien n'est annoncé", async () => {
    await poser("v-a", { sansFini: true });
    avancer(31);
    expect(await dire()).toEqual([]);
  });

  it("tout allumé, oui en attente compris : la boucle le dit et n'appelle JAMAIS l'effacement", async () => {
    enProduction();
    await modeReelAllume();
    const [k] = await poser("v-a");
    await ecrireParametre("gardePriseFacecam.v-a", { statut: "a-effacer", ouiLe: new Date(Date.now() + 31 * JOUR).toISOString(), cles: [k], essais: 0 });
    avancer(31);
    const avant = contenu();
    const { contenuDuTour } = await import("@/services/boucle");
    await contenuDuTour();
    await vi.waitFor(() => expect(dits().length).toBe(1));
    expect(deletes()).toEqual([]);
    expect(contenu()).toEqual(avant);
    expect(dits()[0]).not.toContain(k);
  });

  it("l'état de la garde part avec la vidéo supprimée", async () => {
    await poser("v-a");
    await ecrireParametre("gardePriseFacecam.v-a", { statut: "demandee", le: new Date().toISOString() });
    await ecrireParametre("gardePriseFacecam.avis.v-a", { pour: "x", le: "x" });
    const { appliquerSuppression } = await import("@/services/suppression-video");
    await appliquerSuppression((await depots().videos.obtenir("v-a"))!);
    expect(await etat("v-a")).toBeNull();
    expect(await lireParametre("gardePriseFacecam.avis.v-a", null)).toBeNull();
    expect(deletes()).toEqual([]);
  });
});

describe("la boucle branchée, effacement réel impossible (lot Q1)", () => {
  const vraieGarde = async () => (await vi.importActual<typeof import("@/services/garde-prise-boucle")>("@/services/garde-prise-boucle")).boucleGardeBranchee();

  async function tourDeFond() {
    const b = await import("@/services/boucle");
    await b.contenuDuTour();
    await Promise.all(b.annexesEnVol().values());
  }

  it("un tour de la boucle de fond pose l'avis, puis la question", async () => {
    await poser("v-a");
    avancer(23);
    await tourDeFond();
    expect(await notifications("v-a")).toEqual([expect.stringContaining("Dans 7 jours")]);
    avancer(7);
    await tourDeFond();
    expect((await etat("v-a"))?.statut).toBe("demandee");
    expect(deletes()).toEqual([]);
  });

  it("en production, ni le mode par défaut ni « reel » n'efface quoi que ce soit", async () => {
    // La vraie réponse de `garde-prise-boucle`, pas celle que les autres essais supposent.
    boucle.branchee = await vraieGarde();
    expect(boucle.branchee).toBe(false);
    enProduction();
    await poser("v-a");
    await jusquAlaQuestion("v-a");
    const avant = contenu();
    // Mode absent : essai à blanc.
    await service.repondreEffacementPrise("v-a", "oui");
    // Mode « reel » : le oui est refusé.
    await modeReelAllume();
    await expect(service.repondreEffacementPrise("v-a", "oui")).rejects.toThrow("pas encore disponible");
    for (let i = 0; i < 5; i++) {
      avancer(2);
      await tourDeFond();
    }
    expect((await etat("v-a"))?.statut).toBe("demandee");
    expect(deletes()).toEqual([]);
    expect(contenu()).toEqual(avant);
    boucle.branchee = true;
  });

  it("durée non réglée : la boucle n'écrit rien et n'appelle pas le stockage", async () => {
    await ecrireParametre("facecam.gardeJours.prises", null);
    await poser("v-a");
    avancer(400);
    const avant = JSON.stringify([await depots().parametres.lister(), await depots().notifications.lister()]);
    await service.proposerGardePrises();
    expect(JSON.stringify([await depots().parametres.lister(), await depots().notifications.lister()])).toBe(avant);
    expect(appels).toEqual([]);
  });
});

describe("étape 9 : la retouche, les formats et la reprise refusent avant toute réservation", () => {
  const CODE = { code: "PRISE_EFFACEE", message: "La prise a été effacée : renvoyez-la pour changer les coupes, le son, l'image ou les formats." };

  async function prete(effacee = true, entrees: Record<string, unknown> = {}) {
    const { signatureMontage } = await import("@/moteurs/montage-facecam/retouche");
    await poser("v-a");
    await depots().videos.modifier("v-a", { estDemo: true });
    const ver = (await depots().versions.obtenir("ver-v-a"))!;
    await depots().versions.enregistrer({
      ...ver,
      commande: { ...ver.commande, entrees, briques: {}, styles: {}, reglages: {} } as never,
      projetMontage: { moteur: "montage-facecam", reprise: { version: 1, signature: signatureMontage(entrees), travaux: {}, dureeSec: 30 } },
    });
    if (effacee) await ecrireParametre("gardePriseFacecam.v-a", { statut: "effacee", le: new Date().toISOString(), cles: [cle("v-a")] });
    await connecter();
  }

  const compte = async () => ({
    travaux: (await depots().travaux.lister((t) => t.cibleId === "v-a")).length,
    versions: (await depots().versions.lister((v) => v.videoId === "v-a")).length,
    reservations: (await depots().reservations.lister()).length,
    commande: JSON.stringify((await depots().versions.obtenir("ver-v-a"))!.commande),
  });

  /** Code d'erreur rendu, ou « autre » : seul le refus de la garde nous intéresse. */
  const codeDe = (p: Promise<unknown>) => p.then(() => "aucun", (e: { code?: string }) => e.code ?? "autre");

  const echec = (type: "retouche" | "reexport" | "recalque-sous-titres", versionId = "ver-v-a") =>
    depots().travaux.enregistrer({ id: "trav-echec", type, cibleId: "v-a", versionId, titre: "x", etapes: [], statut: "echec", progression: 0, tentatives: 0, cleIdempotence: "trav-echec", fournisseurUtilise: "simulation", parametres: {}, ...h() } as never);

  it("retouche des coupes : refusée, rien n'est créé ni réservé", async () => {
    await prete();
    const { lancerRetouche } = await import("@/services/fabrication");
    const avant = await compte();
    await expect(lancerRetouche("v-a", [], "coupe", { entrees: { facecam: { coupes: { auto: [{ debutSec: 1, finSec: 2 }] } } } })).rejects.toMatchObject(CODE);
    expect(await compte()).toEqual(avant);
  });

  it("retouche qui ajoute un format : refusée ; habillage seul : pas refusée par la garde", async () => {
    await prete();
    const { lancerRetouche } = await import("@/services/fabrication");
    const { entreesAvecFormats } = await import("@/briques/formats-facecam");
    await expect(lancerRetouche("v-a", [], "formats", { entrees: entreesAvecFormats({}, ["1:1"]) })).rejects.toMatchObject(CODE);
    expect(await codeDe(lancerRetouche("v-a", [], "texte", { entrees: {} }))).not.toBe("PRISE_EFFACEE");
  });

  it("format ajouté : refusé sans rien changer ; format retiré : accepté", async () => {
    await prete();
    const { changerFormatsFacecam } = await import("@/services/formats-facecam");
    const avant = await compte();
    await expect(changerFormatsFacecam("v-a", ["1:1"])).rejects.toMatchObject(CODE);
    expect(await compte()).toEqual(avant);
    await expect(changerFormatsFacecam("v-a", [])).resolves.toMatchObject({ travaux: [] });
  });

  it("« Ce format » : refusé avant toute réservation", async () => {
    await prete();
    const { reexporter } = await import("@/services/fabrication");
    const avant = await compte();
    await expect(reexporter("v-a", "1:1")).rejects.toMatchObject(CODE);
    expect(await compte()).toEqual(avant);
  });

  it.each(["retouche", "reexport"] as const)("reprise d'un travail %s en échec : refusée, il reste en échec", async (type) => {
    await prete(true, { facecam: {} });
    const ver = (await depots().versions.obtenir("ver-v-a"))!;
    await depots().versions.enregistrer({ ...ver, id: "ver-2", numero: 2, commande: { ...ver.commande, entrees: { facecam: { image: { lumiere: "plus" } } } } });
    await echec(type, "ver-2");
    const { reessayerTravail } = await import("@/services/travaux");
    const avant = await compte();
    await expect(reessayerTravail("trav-echec")).rejects.toMatchObject(CODE);
    expect((await depots().travaux.obtenir("trav-echec"))!.statut).toBe("echec");
    expect(await compte()).toEqual(avant);
  });

  /** Version de la reprise en échec : la commande de « ver-v-a », changée comme demandé. */
  async function echecAvec(type: "retouche" | "recalque-sous-titres", changee: object) {
    const ver = (await depots().versions.obtenir("ver-v-a"))!;
    await depots().versions.enregistrer({ ...ver, id: "ver-2", numero: 2, choisie: false, commande: { ...ver.commande, ...changee } });
    await echec(type, "ver-2");
  }

  it("reprise d'une correction de sous-titres : pas refusée par la garde", async () => {
    await prete();
    await echecAvec("recalque-sous-titres", {});
    const { reessayerTravail } = await import("@/services/travaux");
    expect(await codeDe(reessayerTravail("trav-echec"))).not.toBe("PRISE_EFFACEE");
  });

  it("reprise d'une correction de sous-titres sans reprise d'avant : refusée", async () => {
    await prete();
    const ver = (await depots().versions.obtenir("ver-v-a"))!;
    await depots().versions.enregistrer({ ...ver, projetMontage: undefined });
    await echecAvec("recalque-sous-titres", {});
    const { reessayerTravail } = await import("@/services/travaux");
    await expect(reessayerTravail("trav-echec")).rejects.toMatchObject(CODE);
  });

  it.each([
    ["ajoute un format", async () => ({ entrees: (await import("@/briques/formats-facecam")).entreesAvecFormats({}, ["1:1"]) })],
    ["change la table de couleurs", async () => ({ styles: { lut: { id: "lut-essai" } } })],
  ])("reprise d'une retouche qui %s : refusée avant toute réservation", async (_n, changee) => {
    await prete();
    await echecAvec("retouche", await changee());
    const { reessayerTravail } = await import("@/services/travaux");
    const avant = await compte();
    await expect(reessayerTravail("trav-echec")).rejects.toMatchObject(CODE);
    expect((await depots().travaux.obtenir("trav-echec"))!.statut).toBe("echec");
    expect(await compte()).toEqual(avant);
  });

  it.each(["retouche", "recalque-sous-titres"] as const)("réglages éteints : la reprise (%s) qui relirait la prise n'est pas refusée", async (type) => {
    await prete(false);
    await echecAvec(type, { styles: { lut: { id: "lut-essai" } } });
    const { reessayerTravail } = await import("@/services/travaux");
    expect(await codeDe(reessayerTravail("trav-echec"))).not.toBe("PRISE_EFFACEE");
    expect(appels).toEqual([]);
  });

  it("aucune question posée (réglages éteints) : la garde ne refuse rien", async () => {
    await prete(false);
    const { lancerRetouche, reexporter } = await import("@/services/fabrication");
    const { reessayerTravail } = await import("@/services/travaux");
    const { changerFormatsFacecam } = await import("@/services/formats-facecam");
    await echec("retouche");
    for (const p of [() => lancerRetouche("v-a", [], "coupe", { entrees: { facecam: { image: { lumiere: "plus" } } } }), () => reessayerTravail("trav-echec"), () => changerFormatsFacecam("v-a", ["1:1"]), () => reexporter("v-a", "4:5")])
      expect(await codeDe(p())).not.toBe("PRISE_EFFACEE");
    expect(appels).toEqual([]);
  });

  it("animation seule : acceptée", async () => {
    await prete();
    const { exigerPrise } = await import("@/services/garde-prise-facecam");
    const { signatureMontage, partiesARefaire } = await import("@/moteurs/montage-facecam/retouche");
    const ver = (await depots().versions.obtenir("ver-v-a"))!;
    const marque = (plus: object) => ({ facecamAnimation: { etape: 1, ...plus } });
    const avant = signatureMontage(marque({}));
    await depots().versions.enregistrer({ ...ver, projetMontage: { moteur: "montage-facecam", reprise: { version: 1, signature: avant, travaux: {}, dureeSec: 30 } } });
    const apres = marque({ mouvementUni: 1 });
    expect([...partiesARefaire(avant, signatureMontage(apres))].sort()).toEqual(["animation", "habillage"]);
    await expect(exigerPrise("v-a", apres)).resolves.toBeUndefined();
  });
});
