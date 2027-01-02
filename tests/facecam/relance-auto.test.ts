/**
 * X-06 — une vidéo face caméra dont le montage n'a pas pu partir repart seule. Réglage `facecam.relanceAuto`, éteint par
 * défaut. Données en mémoire, aucun réseau (`fetch` interdit).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";
import { variablesDuCatalogue } from "@/fournisseurs/catalogue";

/** Moteur d'essai sur stockage réel : la situation où la prise serait remplacée par une démonstration. */
const essai = vi.hoisted(() => ({ demonstrationSurStockageReel: false, place: null as null | { placeLibreGo: number; coefficientPlace: number }, mesures: 0 }));
vi.mock("@/services/place-aligneur", () => ({ lirePlaceAligneur: async () => (essai.mesures++, essai.place) }));

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => ({ ...mockNavigation, useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("@/services/reglages", async (original) => {
  const vrai = await original<typeof import("@/services/reglages")>();
  return {
    ...vrai,
    decisionJeLis: async (formatId: string) => (essai.demonstrationSurStockageReel ? { moteurId: "simulation", effectif: false, manque: null, allume: false } : vrai.decisionJeLis(formatId)),
  };
});
vi.mock("@/services/_commun", async (original) => {
  const vrai = await original<typeof import("@/services/_commun")>();
  return { ...vrai, fournisseurSimule: async (type: Parameters<typeof vrai.fournisseurSimule>[0]) => (essai.demonstrationSurStockageReel && type === "stockage" ? false : vrai.fournisseurSimule(type)) };
});
vi.setConfig({ testTimeout: 60_000 });

const MDP = "essai-relance-auto";
const ALIGNEUR = "http://aligneur.essai:4200";
const environnementDepart = { ...process.env };
const fetchDepart = globalThis.fetch;
const MIN = 60_000;
const H = 60 * MIN;

async function charger(options: { eteint?: boolean } = {}) {
  vi.resetModules();
  for (const n of Object.keys(process.env)) if (n.startsWith("FOURNISSEUR_") || n.startsWith("MOTEUR_")) delete process.env[n];
  delete process.env.STUDIO_ALIGNEUR_URL;
  for (const n of variablesDuCatalogue()) delete process.env[n];
  const memoire = await import("@/donnees/memoire");
  memoire.reinitialiserDepots();
  reinitialiserRequete();
  const auth = await import("@/services/auth");
  await auth.seConnecter(MDP, false);
  (await import("@/services/boucle-generation")).suspendreBoucleGeneration(true);
  const commun = await import("@/services/_commun");
  if (!options.eteint) await commun.ecrireParametre("facecam.relanceAuto", true);
  const envoi = await import("@/services/envoi-facecam");
  const relance = await import("@/services/relance-facecam");
  const depots = memoire.depots;

  let n = 0;
  const miennes = new Set<string>();
  /** Reçoit une prise. Sans serveur de montage relié, le montage est refusé : c'est l'attente. */
  const recevoir = async () => {
    const { varianteId } = await envoi.creerVersionFacecamDepuisTexte(`Phrase d'essai numéro ${++n}. Une autre phrase.`);
    const t = new Date().toISOString();
    const fichierId = `f-relance-${n}`;
    await depots().fichiers.enregistrer({ id: fichierId, cleStockage: `studio/prod/rushs/${fichierId}.mov`, nom: "prise.mov", mime: "video/quicktime", taille: 80_000_000, dureeSec: 31, origine: "envoi", statut: "pret", creeLe: t, modifieLe: t } as never);
    const recu = await envoi.recevoirVideoFacecam(varianteId, fichierId, 31);
    miennes.add(recu.videoId);
    return { varianteId, ...recu };
  };
  const attentes = async () => commun.lireParametre<Record<string, { essais: number; prochain: string | null; raison: string; code: string; depuis: string; prevenu?: true }>>("facecam.attentesMontage", {});
  // La mémoire porte des données de démonstration : seules les vidéos de l'essai comptent.
  const travaux = async () => depots().travaux.lister((t) => miennes.has(t.cibleId));
  const notifications = async () => depots().notifications.lister((x) => [...miennes].some((id) => x.lien === `/videos/${id}`));
  return { depots, commun, envoi, relance, recevoir, attentes, travaux, notifications };
}

/** Lève la cause du refus : le serveur de montage est relié. */
const lever = () => {
  process.env.STUDIO_ALIGNEUR_URL = ALIGNEUR;
};

beforeAll(async () => {
  await preparerMotDePasse(MDP);
  globalThis.fetch = (() => {
    throw new Error("fetch interdit dans ce test");
  }) as typeof fetch;
});
beforeEach(() => {
  essai.demonstrationSurStockageReel = false;
  essai.place = null;
  essai.mesures = 0;
});
afterAll(() => {
  globalThis.fetch = fetchDepart;
  process.env = { ...environnementDepart };
  vi.resetModules();
});

describe("relance : règle pure", () => {
  const attente = (essais: number, depuisMs: number) => ({ genre: "refus" as const, code: "X", raison: "Le montage n'est pas relié.", depuis: new Date(depuisMs).toISOString(), essais, prochain: null });

  it("5, 15, 30, 60 minutes, puis toutes les 60 minutes, pendant 48 heures", async () => {
    const { prochainEssai } = await import("@/domaine/relance-facecam");
    const t0 = Date.parse("2027-01-01T00:00:00.000Z");
    for (const [essais, minutes] of [[0, 5], [1, 15], [2, 30], [3, 60], [4, 60], [40, 60]]) {
      expect(prochainEssai(attente(essais, t0), t0)).toBe(new Date(t0 + minutes * MIN).toISOString());
    }
    expect(prochainEssai(attente(9, t0), t0 + 48 * H - 1)).not.toBeNull();
    expect(prochainEssai(attente(9, t0), t0 + 48 * H)).toBeNull();
  });

  it("la phrase dit la raison, sans montant ni code", async () => {
    const { phraseRelance } = await import("@/domaine/relance-facecam");
    const a = { ...attente(0, 0), prochain: new Date(0).toISOString() };
    expect(phraseRelance(a)).toBe("Votre vidéo est bien reçue, son montage attend : Le montage n'est pas relié. Il partira seul.");
    expect(phraseRelance({ ...a, prochain: null })).toBe("Le montage n'est pas relié. Le montage ne repart plus seul : touchez « Relancer ».");
    expect(phraseRelance({ ...a, genre: "place" })).toBe("Le serveur manque de place. Votre vidéo est gardée, le montage repartira seul.");
    for (const raison of ["Il manque 3,50 € de crédit.", "Comptez 2 euros.", "Prévoir $4."]) expect(phraseRelance({ ...a, raison })).not.toMatch(/€|\$|euro/);
  });
});

describe("relance : refus au lancement, puis levée", () => {
  it("le refus est noté sans changer la réponse, puis le montage part sans aucun clic ni session", async () => {
    const r = await charger();
    const recu = await r.recevoir();
    expect(recu.enAttente).toContain("pas relié");
    expect(recu.travailId).toBeUndefined();
    const noté = (await r.attentes())[recu.videoId]!;
    expect(noté).toMatchObject({ essais: 0, raison: recu.enAttente });
    expect((await r.relance.attenteDeLaVideo(recu.videoId))?.raison).toBe(recu.enAttente);

    lever();
    reinitialiserRequete();
    // Pas encore l'heure : rien ne part.
    expect(await r.relance.relancerVideosEnAttente(Date.now())).toEqual({ relancees: 0 });
    expect(await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN)).toEqual({ relancees: 1 });
    expect(await r.travaux()).toHaveLength(1);
    expect(await r.attentes()).toEqual({});
    expect(await r.relance.attenteDeLaVideo(recu.videoId)).toBeNull();
    expect((await r.depots().evenements.lister()).filter((e) => e.message.startsWith("Montage relancé seul"))).toHaveLength(1);
  });

  it("la boucle relance sans cookie", async () => {
    const r = await charger();
    const recu = await r.recevoir();
    const toutes = await r.attentes();
    toutes[recu.videoId]!.prochain = new Date(Date.now() - MIN).toISOString();
    await r.commun.ecrireParametre("facecam.attentesMontage", toutes);
    lever();
    reinitialiserRequete();
    await (await import("@/services/boucle")).contenuDuTour({ synchroBuffer: async () => undefined, synchroZernio: async () => undefined, choisirMoteur: () => ({ avancer: async () => { throw new Error("pas d'avancement ici"); } }) as never });
    expect((await r.travaux()).map((t) => t.cibleId)).toEqual([recu.videoId]);
  });

  it("deux passages ensemble et un clic au même instant : un seul travail", async () => {
    const r = await charger();
    const recu = await r.recevoir();
    lever();
    const { lancerFabrication } = await import("@/services/fabrication");
    const t = Date.now() + 6 * MIN;
    await Promise.all([r.relance.relancerVideosEnAttente(t), r.relance.relancerVideosEnAttente(t), lancerFabrication(recu.videoId, { confirme: false })]);
    expect(await r.travaux()).toHaveLength(1);
  });

  it("une seule relance par passage, la plus ancienne d'abord, et un passage par minute au plus", async () => {
    const r = await charger();
    const a = await r.recevoir();
    await new Promise((ok) => setTimeout(ok, 5));
    const b = await r.recevoir();
    lever();
    const t = Date.now() + 6 * MIN;
    await r.relance.relancerVideosEnAttente(t);
    expect((await r.travaux()).map((x) => x.cibleId)).toEqual([a.videoId]);
    await r.relance.relancerVideosEnAttente(t + 30_000);
    expect(await r.travaux()).toHaveLength(1);
    await r.relance.relancerVideosEnAttente(t + MIN);
    expect((await r.travaux()).map((x) => x.cibleId).sort()).toEqual([a.videoId, b.videoId].sort());
  });

  it("refus qui dure : essais comptés, puis après 48 h plus rien ne repart et une seule notification", async () => {
    const r = await charger();
    const recu = await r.recevoir();
    const t0 = Date.parse((await r.attentes())[recu.videoId]!.depuis);
    await r.relance.relancerVideosEnAttente(t0 + 6 * MIN);
    expect((await r.attentes())[recu.videoId]).toMatchObject({ essais: 1, prochain: new Date(t0 + 21 * MIN).toISOString() });
    expect(await r.notifications()).toEqual([]);
    await r.relance.relancerVideosEnAttente(t0 + 49 * H);
    await r.relance.relancerVideosEnAttente(t0 + 50 * H);
    expect((await r.attentes())[recu.videoId]).toMatchObject({ essais: 1, prochain: null });
    expect(await r.notifications()).toHaveLength(1);
    expect(await r.travaux()).toEqual([]);
  });

  it("refus définitif à la relance : noté sans prochain essai, aucune notification avant les 48 h", async () => {
    const r = await charger();
    const recu = await r.recevoir();
    const video = (await r.depots().videos.obtenir(recu.videoId))!;
    await r.depots().videos.modifier(recu.videoId, { entrees: { ...video.entrees, prises: [] } } as never);
    lever();
    await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN);
    expect((await r.attentes())[recu.videoId]).toMatchObject({ code: "SANS_PRISE", essais: 1, prochain: null });
    expect(await r.notifications()).toEqual([]);
    expect(await r.travaux()).toEqual([]);
  });

  it("refus définitif puis 48 h passées : une seule notification, à 49 h comme à 50 h", async () => {
    const r = await charger();
    const recu = await r.recevoir();
    const t0 = Date.parse((await r.attentes())[recu.videoId]!.depuis);
    const video = (await r.depots().videos.obtenir(recu.videoId))!;
    await r.depots().videos.modifier(recu.videoId, { entrees: { ...video.entrees, prises: [] } } as never);
    lever();
    await r.relance.relancerVideosEnAttente(t0 + 6 * MIN);
    expect(await r.notifications()).toEqual([]);
    await r.relance.relancerVideosEnAttente(t0 + 49 * H);
    await r.relance.relancerVideosEnAttente(t0 + 50 * H);
    expect(await r.notifications()).toHaveLength(1);
    expect((await r.attentes())[recu.videoId]).toMatchObject({ prochain: null, prevenu: true });
    expect(await r.travaux()).toEqual([]);
  });

  it("moteur d'essai et stockage réel : aucune relance, la prise n'est pas remplacée, l'attente garde sa raison", async () => {
    const r = await charger();
    const recu = await r.recevoir();
    lever();
    essai.demonstrationSurStockageReel = true;
    await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN);
    expect(await r.travaux()).toEqual([]);
    expect((await r.attentes())[recu.videoId]).toMatchObject({ code: "JE_LIS_ETEINT", essais: 1 });
    expect((await r.attentes())[recu.videoId]!.raison).toContain("démonstration");
  });

  it("vidéo annulée, à la corbeille, archivée ou à version choisie : jamais relancée, l'attente est retirée", async () => {
    for (const changement of [{ statut: "annulee" }, { statut: "archivee" }, { corbeilleLe: new Date().toISOString() }, { versionChoisieId: "ver-x" }]) {
      const r = await charger();
      const recu = await r.recevoir();
      await r.depots().videos.modifier(recu.videoId, changement as never);
      lever();
      expect(await r.relance.attenteDeLaVideo(recu.videoId)).toBeNull();
      await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN);
      expect(await r.travaux()).toEqual([]);
      expect(await r.attentes()).toEqual({});
    }
  });

  it("montage lancé puis arrêté par la personne, ou en échec : jamais relancé, dix passages de suite", async () => {
    for (const statut of ["annule", "echec"] as const) {
      const r = await charger();
      const recu = await r.recevoir();
      lever();
      const { lancerFabrication } = await import("@/services/fabrication");
      const { travailId } = await lancerFabrication(recu.videoId, { confirme: false });
      await r.depots().travaux.modifier(travailId, { statut });
      for (let i = 1; i <= 10; i++) await r.relance.relancerVideosEnAttente(Date.now() + i * H);
      expect(await r.travaux()).toHaveLength(1);
      expect(await r.attentes()).toEqual({});
    }
  });

  it("plafonds du mois dépassés : la relance part quand même", async () => {
    const r = await charger();
    await r.recevoir();
    await r.commun.ecrireParametre("budget.mensuel", { centimes: 0, devise: "EUR" });
    await r.commun.ecrireParametre("budget.seuilConfirmation", { centimes: 0, devise: "EUR" });
    await r.commun.ecrireParametre("claude.plafondMensuelUsd", 0.0001);
    lever();
    expect(await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN)).toEqual({ relancees: 1 });
  });

  it("pendant une mise en ligne : rien ne part, aucun essai compté", async () => {
    const r = await charger();
    const recu = await r.recevoir();
    lever();
    const { prendreBail } = await import("@/donnees/memoire");
    await prendreBail("mise-en-ligne", "essai", 10 * MIN);
    await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN);
    expect(await r.travaux()).toEqual([]);
    expect((await r.attentes())[recu.videoId]).toMatchObject({ essais: 0 });
    const { rendreBail } = await import("@/donnees/memoire");
    await rendreBail("mise-en-ligne", "essai");
  });

  it("un refus définitif n'est pas noté", async () => {
    const r = await charger();
    for (const code of ["INTROUVABLE", "FORMAT", "SANS_PRISE", "FABRICATION_INDISPONIBLE"]) await r.relance.noterAttente("vid-x", "var-x", { code, message: "Non." });
    expect(await r.attentes()).toEqual({});
  });

  it("une erreur en notant ne fait jamais échouer la réception", async () => {
    const r = await charger();
    const depot = r.depots().parametres;
    const enregistrer = depot.enregistrer.bind(depot);
    const espion = vi.spyOn(depot, "enregistrer").mockImplementation(async (p) => {
      if (p.id === "facecam.attentesMontage") throw new Error("base pleine");
      return enregistrer(p);
    });
    const recu = await r.recevoir();
    expect(recu.enAttente).toContain("pas relié");
    espion.mockRestore();
  });

  it("éteint : rien n'est écrit, rien n'est relancé, la réponse est la même", async () => {
    const r = await charger({ eteint: true });
    const depot = r.depots().parametres;
    const ecritures = vi.spyOn(depot, "enregistrer");
    const recu = await r.recevoir();
    expect(recu).toMatchObject({ videoId: expect.any(String), enAttente: expect.stringContaining("pas relié") });
    expect(await r.relance.attenteDeLaVideo(recu.videoId)).toBeNull();
    lever();
    expect(await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN)).toEqual({ relancees: 0 });
    expect(ecritures.mock.calls.filter(([p]) => p.id === "facecam.attentesMontage")).toEqual([]);
    expect(await r.travaux()).toEqual([]);
  });
});

/** 80 Mo × 100 = 8 Go, plus 2 Go de réserve : il faut 10 Go libres. */
const ASSEZ = { placeLibreGo: 10, coefficientPlace: 100 };
const TROP_PEU = { placeLibreGo: 9.9, coefficientPlace: 100 };
const FAIT = { statut: "faite", essais: 0 };

/** Un montage lancé puis arrêté par le manque de place, mise en texte et son déjà faits. */
async function arreteFauteDePlace(r: Awaited<ReturnType<typeof charger>>, message?: string) {
  const recu = await r.recevoir();
  lever();
  const { lancerFabrication } = await import("@/services/fabrication");
  const { travailId } = await lancerFabrication(recu.videoId, { confirme: false });
  const { MESSAGE_DISQUE_PLEIN } = await import("@/moteurs/montage-facecam/place-disque");
  const echouer = async () => {
    const t = (await r.depots().travaux.obtenir(travailId))!;
    const chaine = { version: 1, travaux: { transcrire: FAIT, son: FAIT }, sauts: [], echec: { brique: "export", message: message ?? MESSAGE_DISQUE_PLEIN, reessayable: true } };
    await r.depots().travaux.modifier(travailId, { statut: "echec", parametres: { ...t.parametres, chaine } });
  };
  await echouer();
  await r.commun.ecrireParametre("facecam.attentesMontage", {});
  const travail = async () => (await r.depots().travaux.obtenir(travailId))!;
  return { ...recu, travailId, travail, echouer };
}

describe("relance : manque de place", () => {
  it("place insuffisante : attente notée et dite, aucune relance, aucun essai compté ; puis la place revient", async () => {
    const r = await charger();
    const m = await arreteFauteDePlace(r);
    essai.place = TROP_PEU;
    const t = Date.now();
    for (let i = 1; i <= 10; i++) expect(await r.relance.relancerVideosEnAttente(t + i * H)).toEqual({ relancees: 0 });
    expect((await m.travail()).statut).toBe("echec");
    expect((await r.attentes())[m.videoId]).toMatchObject({ genre: "place", travailId: m.travailId, essais: 0 });
    const { phraseRelance } = await import("@/domaine/relance-facecam");
    expect(phraseRelance((await r.relance.attenteDeLaVideo(m.videoId))!)).toContain("manque de place");

    essai.place = ASSEZ;
    expect(await r.relance.relancerVideosEnAttente(t + 11 * H)).toEqual({ relancees: 1 });
    const relance = await m.travail();
    expect(relance.statut).toBe("en_cours");
    // Les étapes faites ne sont pas renvoyées.
    expect((relance.parametres!.chaine as { travaux: unknown }).travaux).toEqual({ transcrire: FAIT, son: FAIT });
    expect(await r.relance.attenteDeLaVideo(m.videoId)).toBeNull();
    expect(await r.travaux()).toHaveLength(1);
    expect((await r.depots().evenements.lister()).filter((e) => e.message.startsWith("Montage relancé seul (attente : place"))).toHaveLength(1);
  });

  it("aligneur muet : on attend, aucun essai compté", async () => {
    const r = await charger();
    const m = await arreteFauteDePlace(r);
    essai.place = null;
    for (let i = 1; i <= 5; i++) await r.relance.relancerVideosEnAttente(Date.now() + i * H);
    expect((await m.travail()).statut).toBe("echec");
    expect((await r.attentes())[m.videoId]).toMatchObject({ essais: 0 });
  });

  it("six relances au plus : au septième échec, plus rien ne repart ; une seule notification après 48 h", async () => {
    const r = await charger();
    const m = await arreteFauteDePlace(r);
    essai.place = ASSEZ;
    const t = Date.now();
    let relances = 0;
    for (let i = 1; i <= 10; i++) {
      relances += (await r.relance.relancerVideosEnAttente(t + i * 2 * H)).relancees;
      if ((await m.travail()).statut !== "echec") await m.echouer();
    }
    expect(relances).toBe(6);
    expect((await r.attentes())[m.videoId]).toMatchObject({ essais: 6, prochain: null });
    expect(await r.notifications()).toEqual([]);
    await r.relance.relancerVideosEnAttente(t + 49 * H);
    await r.relance.relancerVideosEnAttente(t + 50 * H);
    expect(await r.notifications()).toHaveLength(1);
  });

  it("montage fini après la relance : l'attente est retirée", async () => {
    const r = await charger();
    const m = await arreteFauteDePlace(r);
    essai.place = ASSEZ;
    await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN);
    await r.depots().travaux.modifier(m.travailId, { statut: "termine" });
    await r.relance.relancerVideosEnAttente(Date.now() + H);
    expect(await r.attentes()).toEqual({});
  });

  it("un autre échec, ou un échec de plus de 48 h : ni attente ni relance", async () => {
    const r = await charger();
    const m = await arreteFauteDePlace(r, "Le son n'a pas pu être traité.");
    essai.place = ASSEZ;
    await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN);
    expect((await m.travail()).statut).toBe("echec");
    expect(await r.attentes()).toEqual({});
    const r2 = await charger();
    const vieux = await arreteFauteDePlace(r2);
    await r2.relance.relancerVideosEnAttente(Date.now() + 49 * H);
    expect((await vieux.travail()).statut).toBe("echec");
    expect(await r2.attentes()).toEqual({});
  });

  it("éteint : rien n'est cherché ni relancé, la place n'est pas mesurée", async () => {
    const r = await charger({ eteint: true });
    const m = await arreteFauteDePlace(r);
    essai.place = ASSEZ;
    await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN);
    expect((await m.travail()).statut).toBe("echec");
    expect(essai.mesures).toBe(0);
    expect(await r.attentes()).toEqual({});
  });
});

describe("« Réessayer » sans session", () => {
  it("la porte avec session refuse toujours sans cookie ; le corps seul accepte", async () => {
    const r = await charger();
    await r.recevoir();
    lever();
    await r.relance.relancerVideosEnAttente(Date.now() + 6 * MIN);
    const [travail] = await r.travaux();
    await r.depots().travaux.modifier(travail!.id, { statut: "echec" });
    const travaux = await import("@/services/travaux");
    reinitialiserRequete();
    await expect(travaux.reessayerTravail(travail!.id)).rejects.toThrow();
    expect((await r.depots().travaux.obtenir(travail!.id))!.statut).toBe("echec");
    await travaux.reessayerTravailSansSession(travail!.id);
    expect((await r.depots().travaux.obtenir(travail!.id))!.statut).not.toBe("echec");
  });

  it("aucun fichier de src/app ne l'importe", () => {
    const fichiers = readdirSync(join(process.cwd(), "src/app"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    expect(fichiers.length).toBeGreaterThan(10);
    expect(fichiers.filter((f) => readFileSync(join(process.cwd(), "src/app", f), "utf8").includes("reessayerTravailSansSession"))).toEqual([]);
  });
});
