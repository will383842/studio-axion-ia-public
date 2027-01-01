/**
 * B-11a : un son léger de la prise, rangé à côté de la transcription, pour écouter les passages à vérifier.
 * Enveloppe pure du fournisseur, reprise, adresse signée courte et suppression. Aucun réseau.
 */
import { hash } from "@node-rs/argon2";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { dossierFacecamValide } from "@/domaine/dossiers-video";
import { creerFacecamSimule, type DemandeFacecam, type FournisseurFacecam, type RouteFacecam } from "@/fournisseurs/facecam";
import { cleSonLeger, facecamAvecSonLeger, NOM_SON_LEGER } from "@/moteurs/montage-facecam/son-leger";
import { avancerChaine, etatChaineInitial } from "@/moteurs/montage-facecam/chaine";
import { lireReprise, repriseDeLaChaine, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { scenarioNu, TOURS_MAX } from "./aide-chaine";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

/** Posé : le stockage « réel » d'essai ; absent : le stockage simulé du dépôt. */
const stockage = vi.hoisted(() => ({ faux: null as null | { mode: string; urlLectureDuree?: (cle: string, sec: number) => Promise<string> } }));
vi.mock("@/fournisseurs", async (original) => {
  const vrai = await original<typeof import("@/fournisseurs")>();
  return { ...vrai, resoudreFournisseur: ((type, valeur) => (type === "stockage" && stockage.faux ? stockage.faux : vrai.resoudreFournisseur(type, valeur))) as typeof vrai.resoudreFournisseur };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const videos = await import("@/services/videos");
const { ecrireParametre } = await import("@/services/_commun");
const { deposerObjetSimule, objetsSimulesRestants, viderObjetsSimules } = await import("@/fournisseurs/simulation/autres");
const { adresseSonLeger } = await import("@/services/son-leger-facecam");
const { adresseSonLegerAction } = await import("@/app/(studio)/videos/actions-son-leger");

const ID = "v-01";
const MDP = "essai-son-leger-123";
const CLE = `facecam/${ID}/ver-son/son-leger.m4a`;

const demandeTranscrire = (nom = "transcription.json.gz"): DemandeFacecam => ({
  idTravail: "t-1-transcrire",
  source: "https://r2.exemple/lire/prise",
  depots: { transcription: "https://r2.exemple/deposer/transcription" },
  parametres: { glossaire: [], cles: { transcription: `facecam/v-aide/ver-1/${nom}` } },
});
const urlDepot = vi.fn(async (cle: string, mime: string) => `https://r2.exemple/deposer/${cle}?${mime}`);

/** Un fournisseur qui note ce qu'il reçoit et annonce la clé du son léger comme le conteneur. */
function aligneur() {
  const simule = creerFacecamSimule();
  const recues: { route: RouteFacecam; demande: DemandeFacecam }[] = [];
  const annuler = vi.fn(async () => undefined);
  const f = {
    ...simule,
    annuler,
    soumettre: ((route, d) => (recues.push({ route, demande: d }), simule.soumettre(route, d))) as FournisseurFacecam["soumettre"],
    suivre: (async (route: RouteFacecam, id: string) => {
      const etat = await simule.suivre(route, id);
      const cle = (recues.find((r) => r.demande.idTravail === id)?.demande.parametres?.cles as { sonLeger?: string } | undefined)?.sonLeger;
      return etat.statut === "termine" && cle ? { ...etat, resultat: { ...etat.resultat, sonLegerCle: cle } } : etat;
    }) as FournisseurFacecam["suivre"],
  };
  return { f, recues, annuler };
}

describe("cleSonLeger", () => {
  it("même dossier que la transcription, suffixe d'essai gardé", () => {
    expect(NOM_SON_LEGER).toBe("son-leger.m4a");
    expect(cleSonLeger("facecam/v/ver/transcription.json.gz")).toBe("facecam/v/ver/son-leger.m4a");
    expect(cleSonLeger("facecam/v/ver/transcription-e1.json.gz")).toBe("facecam/v/ver/son-leger-e1.m4a");
  });

  it("toute autre clé : rien (la réécoute n'en fait pas)", () => {
    for (const cle of ["facecam/v/ver/reecoute.json.gz", "facecam/v/ver/transcription.txt", "transcription.json.gz", "facecam/v/transcription/autre.json.gz"]) expect(cleSonLeger(cle)).toBeNull();
  });
});

describe("enveloppe du fournisseur", () => {
  beforeEach(() => urlDepot.mockClear());

  it("allumée : adresse de dépôt en audio/mp4 et clé ajoutées, le reste intact", async () => {
    const { f, recues } = aligneur();
    const d = demandeTranscrire();
    await facecamAvecSonLeger(f, { allume: true, urlDepot }).soumettre("transcrire", d);
    const cle = "facecam/v-aide/ver-1/son-leger.m4a";
    expect(urlDepot).toHaveBeenCalledWith(cle, "audio/mp4");
    expect(recues[0].demande.depots).toEqual({ ...d.depots, sonLeger: `https://r2.exemple/deposer/${cle}?audio/mp4` });
    expect(recues[0].demande.parametres).toEqual({ glossaire: [], cles: { transcription: "facecam/v-aide/ver-1/transcription.json.gz", sonLeger: cle } });
    expect(d.depots).not.toHaveProperty("sonLeger");
  });

  it("éteinte, autre route, réécoute, sans dépôt : le même objet part", async () => {
    const cas: [boolean, typeof urlDepot | undefined, RouteFacecam, string][] = [
      [false, urlDepot, "transcrire", "transcription.json.gz"],
      [true, urlDepot, "son", "transcription.json.gz"],
      [true, urlDepot, "transcrire", "reecoute.json.gz"],
      [true, undefined, "transcrire", "transcription.json.gz"],
    ];
    for (const [allume, depot, route, nom] of cas) {
      const { f, recues } = aligneur();
      const d = demandeTranscrire(nom);
      await facecamAvecSonLeger(f, { allume, urlDepot: depot }).soumettre(route, d);
      expect(recues[0].demande).toBe(d);
    }
    expect(urlDepot).not.toHaveBeenCalled();
  });

  it("dépôt impossible à signer : la demande d'origine part", async () => {
    const { f, recues } = aligneur();
    const d = demandeTranscrire();
    await facecamAvecSonLeger(f, { allume: true, urlDepot: async () => Promise.reject(new Error("panne")) }).soumettre("transcrire", d);
    expect(recues[0].demande).toBe(d);
  });

  it("l'annulation et le suivi traversent l'enveloppe", async () => {
    const { f, annuler } = aligneur();
    const enveloppe = facecamAvecSonLeger(f, { allume: true, urlDepot }) as FournisseurFacecam & { annuler?: (route: string, id: string) => Promise<unknown> };
    await enveloppe.annuler?.("transcrire", "t-1");
    expect(annuler).toHaveBeenCalledWith("transcrire", "t-1");
    await enveloppe.soumettre("transcrire", demandeTranscrire());
    expect((await enveloppe.suivre("transcrire", "t-1-transcrire")).statut).toBe("termine");
    expect(enveloppe.mode).toBe(f.mode);
  });

  it("sans annulation chez le fournisseur, aucune n'est inventée", () => {
    // Le fournisseur simulé sait annuler (X-07) : on lui retire la méthode.
    const { id, mode, soumettre, suivre } = creerFacecamSimule();
    expect(facecamAvecSonLeger({ id, mode, soumettre, suivre }, { allume: true, urlDepot })).not.toHaveProperty("annuler");
  });
});

/** La chaîne entière, avec ou sans la clé du son léger dans la réponse du conteneur. */
async function monter(facecam: (f: FournisseurFacecam) => FournisseurFacecam) {
  const m = scenarioNu();
  m.deps.facecam = facecam(m.deps.facecam);
  let etat = etatChaineInitial();
  for (let i = 0; i < TOURS_MAX && !etat.fini && !etat.echec; i++) etat = await avancerChaine(etat, m.commande, m.ctx, m.deps);
  return { etat, reprise: repriseDeLaChaine(etat, signatureMontage(m.commande.entrees), 10) };
}

describe("la clé suit dans la version", () => {
  it("la reprise garde `sonLegerCle`", async () => {
    const { f } = aligneur();
    const { etat, reprise } = await monter(() => facecamAvecSonLeger(f, { allume: true, urlDepot }));
    expect(etat.fini).toBe(true);
    const lue = lireReprise({ moteur: "montage-facecam", reprise });
    expect(lue?.travaux.transcrire?.resultat).toMatchObject({ sonLegerCle: "facecam/v-aide/ver-1/son-leger.m4a" });
  });

  it("ancien conteneur (aucune clé rendue) : la vidéo se finit", async () => {
    const { etat, reprise } = await monter((f) => facecamAvecSonLeger(f, { allume: true, urlDepot }));
    expect(etat.fini).toBe(true);
    expect(etat.echec).toBeUndefined();
    expect(reprise.travaux.transcrire?.resultat).not.toHaveProperty("sonLegerCle");
  });
});

describe("adresse d'écoute", () => {
  let signatures = 0;
  const signer = vi.fn(async (cle: string, sec: number) => `https://r2.exemple/lire/${cle}?signe=${++signatures}&duree=${sec}`);

  async function poser(sonLegerCle: string | undefined, video: Record<string, unknown> = {}, version: Record<string, unknown> = {}) {
    const d = depots();
    const modele = (await d.versions.lister())[0];
    const resultat = { transcriptionCle: `facecam/${ID}/ver-son/transcription.json.gz`, ...(sonLegerCle ? { sonLegerCle } : {}), dureeSec: 42 };
    const projetMontage = { moteur: "montage-facecam", reprise: { version: 1, travaux: { transcrire: { statut: "termine", essais: 0, resultat } }, cartes: [] } };
    await d.versions.enregistrer({ ...modele, id: "ver-son", videoId: ID, projetMontage, ...version } as typeof modele);
    const v = (await d.videos.obtenir(ID))!;
    await d.videos.enregistrer({ ...v, formatId: "facecam", versionChoisieId: "ver-son", corbeilleLe: undefined, origineVideo: undefined, ...video } as typeof v);
  }

  beforeAll(async () => {
    process.env.SESSION_SECRET = "s".repeat(48);
    const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
  });

  beforeEach(async () => {
    reinitialiserDepots();
    reinitialiserRequete();
    viderObjetsSimules();
    signer.mockClear();
    signatures = 0;
    stockage.faux = { mode: "reel", urlLectureDuree: signer };
    await auth.seConnecter(MDP, false);
  });

  afterEach(() => {
    stockage.faux = null;
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("15 minutes, la durée du son, et une adresse neuve à chaque appel", async () => {
    await poser(CLE);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-01T10:00:00.000Z"));
    const un = await adresseSonLeger(ID);
    expect(un).toEqual({ url: `https://r2.exemple/lire/${CLE}?signe=1&duree=900`, expireLe: "2027-01-01T10:15:00.000Z", dureeSec: 42 });
    expect(signer).toHaveBeenCalledWith(CLE, 900);
    vi.setSystemTime(new Date("2027-01-01T10:14:30.000Z"));
    const deux = await adresseSonLeger(ID);
    expect(deux?.url).not.toBe(un?.url);
    expect(deux?.expireLe).toBe("2027-01-01T10:29:30.000Z");
    expect(await adresseSonLegerAction(ID)).toMatchObject({ ok: true, donnees: { dureeSec: 42 } });
  });

  it("sans session : refus, aucune signature", async () => {
    await poser(CLE);
    reinitialiserRequete();
    await expect(adresseSonLeger(ID)).rejects.toThrow();
    expect(signer).not.toHaveBeenCalled();
  });

  it("vidéo absente, à la corbeille, importée ou d'un autre format : introuvable", async () => {
    await expect(adresseSonLeger("v-absente")).rejects.toMatchObject({ code: "INTROUVABLE" });
    for (const video of [{ corbeilleLe: "2027-01-01T00:00:00.000Z" }, { origineVideo: "importee" }, { formatId: "cas-concret" }]) {
      await poser(CLE, video);
      await expect(adresseSonLeger(ID)).rejects.toMatchObject({ code: "INTROUVABLE" });
    }
    expect(signer).not.toHaveBeenCalled();
  });

  it("pas de son léger, version d'une autre vidéo, stockage simulé ou sans signature : rien", async () => {
    await poser(undefined);
    expect(await adresseSonLeger(ID)).toBeNull();
    await poser(CLE, {}, { videoId: "v-03" });
    expect(await adresseSonLeger(ID)).toBeNull();
    await poser(CLE);
    stockage.faux = { mode: "simulation", urlLectureDuree: signer };
    expect(await adresseSonLeger(ID)).toBeNull();
    stockage.faux = { mode: "reel" };
    expect(await adresseSonLeger(ID)).toBeNull();
    expect(signer).not.toHaveBeenCalled();
  });

  it("la clé d'un autre dossier n'est jamais signée, et aucun journal ne la dit", async () => {
    const journaux = [vi.spyOn(console, "error"), vi.spyOn(console, "warn"), vi.spyOn(console, "log"), vi.spyOn(console, "info")].map((s) => s.mockImplementation(() => undefined));
    const interdites = ["facecam/v-03/ver/son-leger.m4a", `facecam/${ID}2/ver/son-leger.m4a`, `facecam/${ID}/../v-03/son-leger.m4a`, "facecam/cartes/son-leger.m4a", `studio/prod/${ID}/son-leger.m4a`];
    for (const cle of interdites) {
      await poser(cle);
      expect(await adresseSonLeger(ID)).toBeNull();
    }
    expect(signer).not.toHaveBeenCalled();
    await poser(CLE);
    await adresseSonLeger(ID);
    const dit = JSON.stringify(journaux.flatMap((j) => j.mock.calls));
    expect(journaux[1].mock.calls.length).toBe(interdites.length);
    for (const secret of ["http", "son-leger", "v-03"]) expect(dit).not.toContain(secret);
  });

  it("le fichier part avec la vidéo (suppression face caméra allumée)", async () => {
    stockage.faux = null;
    expect(dossierFacecamValide(`facecam/${ID}/`)).toBe(true);
    await poser(CLE);
    vi.stubEnv("NODE_ENV", "production");
    await ecrireParametre("facecam.suppressionComplete", true);
    deposerObjetSimule(CLE);
    await videos.supprimerVideoDefinitivement(ID);
    expect(objetsSimulesRestants()).not.toContain(CLE);
  });
});
