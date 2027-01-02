/**
 * Coût réel d'une vidéo face caméra : somme, seuil, alerte sans montant, marque « tarif inconnu ».
 * Dépôts en mémoire, Claude doublé (faux `fetch`) : aucun réseau, aucune dépense.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";
import { CLE_ESSAI_CLAUDE, fluxReussi, reponseFlux } from "../helpers/g0";
import type { LigneCout, Video } from "@/domaine/types";
import type { ResultatFabrication } from "@/moteurs/types";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => ({ ...mockNavigation, usePathname: () => "/videos/v-cout", useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const credits = await import("@/services/credits");
const gc = await import("@/services/generation-claude");
const dcv = await import("@/services/depense-claude-video");
const { ecrireParametre } = await import("@/services/_commun");
const { creerLecteurAnthropic } = await import("@/fournisseurs/credits/suivis");
const { roleRelectureFacecam } = await import("@/moteurs/montage-facecam/monteur");
const { nouvelId } = await import("@/lib/ids");
const { phraseCout } = await import("@/domaine/phrase-cout");
const cout = await import("@/services/cout-reel-video");
const monteur = await import("@/services/monteur-facecam");
const fabrication = await import("@/services/fabrication");
const travaux = await import("@/services/travaux");
const { moteurDeCommande } = await import("@/moteurs");
const actions = await import("@/app/(studio)/videos/actions-facecam");
const { VotreVideoFacecam } = await import("@/components/facecam/VotreVideoFacecam");
const { MonMonteur } = await import("@/components/facecam/MonMonteur");

const MDP = "essai-cout-reel";
const ALLUME = "facecam.coutNonBloquant";
const SEUIL = "facecam.seuilAlerteCentimes";
const AVEC_MONTANT = /\d\s*(€|\$|euros?|dollars?|centimes?)/i;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  await exemplesCommeVraies(depots());
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
});
afterEach(() => {
  vi.restoreAllMocks();
  credits.injecterLecteursPourEssai(null);
  gc.injecterClaudePourEssai(null);
});

const eur = (centimes: number) => ({ centimes, devise: "EUR" as const });
const ligne = (centimes: number, plus: Partial<LigneCout> = {}): LigneCout => ({ etape: "essai", fournisseur: "anthropic", unite: "appel", quantite: 1, prixUnitaire: eur(centimes), total: eur(centimes), nature: "reel", ...plus });

async function video(formatId = "facecam", id = "v-cout"): Promise<Video> {
  const modele = (await depots().videos.obtenir("v-04"))!;
  const v: Video = { ...modele, id, estDemo: false, formatId, versionChoisieId: undefined };
  await depots().videos.enregistrer(v);
  return v;
}

async function depense(videoId: string, lignes: LigneCout[], plus: Record<string, unknown> = {}) {
  const date = new Date().toISOString();
  const total = eur(Math.round(lignes.reduce((s, l) => s + l.total.centimes, 0)));
  await depots().depenses.enregistrer({ id: nouvelId("dep"), videoId, lignes, total, date, creeLe: date, modifieLe: date, ...plus } as never);
}

async function version(videoId: string, statut: string, numero: number, choisie = false) {
  const id = nouvelId("ver");
  const date = new Date().toISOString();
  await depots().versions.enregistrer({ id, videoId, numero, statut, choisie, commande: { formatId: "facecam", entrees: {} }, creeLe: date, modifieLe: date } as never);
  if (choisie) await depots().videos.modifier(videoId, { versionChoisieId: id });
  return id;
}

const cloches = () => depots().notifications.lister((n) => !n.estDemo && n.titre === "Seuil de dépense dépassé");

describe("somme du coût réel", () => {
  it("aucune dépense : 0, complet", async () => {
    await video();
    expect(await cout.coutReelVideo("v-cout")).toEqual({ coutCentimes: 0, complet: true });
  });

  it("deux réelles et une estimée : les deux réelles seulement, incomplet", async () => {
    await video();
    await depense("v-cout", [ligne(3), ligne(4)]);
    await depense("v-cout", [ligne(50, { nature: "estime" })]);
    expect(await cout.coutReelVideo("v-cout")).toEqual({ coutCentimes: 7, complet: false });
  });

  it("chaque ligne au centime supérieur ; les lignes simulées et les autres vidéos sont ignorées", async () => {
    await video();
    await depense("v-cout", [ligne(1.2), ligne(2.1), ligne(40, { fournisseur: "simulation" })]);
    await depense("v-autre", [ligne(90)]);
    expect(await cout.coutReelVideo("v-cout")).toEqual({ coutCentimes: 5, complet: true });
  });

  it("une dépense d'exemple sans travail ne compte pas", async () => {
    await video();
    await depense("v-cout", [ligne(9)], { estDemo: true });
    expect(await cout.coutReelVideo("v-cout")).toEqual({ coutCentimes: 0, complet: true });
  });

  it("vidéo d'exemple avec un appel payé : il compte", async () => {
    await video();
    await depense("v-cout", [ligne(9)], { estDemo: true, appelId: "appel-1" });
    expect(await cout.coutReelVideo("v-cout")).toEqual({ coutCentimes: 9, complet: true });
  });

  it("dépense sans détail : comptée, incomplet", async () => {
    await video();
    await depense("v-cout", [], { total: eur(6) });
    expect(await cout.coutReelVideo("v-cout")).toEqual({ coutCentimes: 6, complet: false });
  });

  it("ligne à tarif inconnu seule : « Coût non connu. »", async () => {
    await video();
    await depense("v-cout", [ligne(12, { tarifInconnu: true })]);
    const r = await cout.coutReelVideo("v-cout");
    expect(r).toEqual({ coutCentimes: null, complet: false });
    expect(phraseCout({ ...r, finie: true, plusieursVersions: false })).toBe("Coût non connu.");
  });

  it("le taux changé après la dépense ne change rien", async () => {
    await video();
    await ecrireParametre("taux.usdEur", 0.5);
    await depense("v-cout", [ligne(8)]);
    await ecrireParametre("taux.usdEur", 3);
    expect(await cout.coutReelVideo("v-cout")).toEqual({ coutCentimes: 8, complet: true });
  });
});

describe("marque « tarif inconnu » au chemin de dépense", () => {
  async function appelServiPar(modele: string, demande = modele) {
    credits.injecterLecteursPourEssai([creerLecteurAnthropic({ ANTHROPIC_API_KEY: CLE_ESSAI_CLAUDE }, (async () => { throw new Error("réseau interdit"); }) as typeof fetch)], ["anthropic"]);
    await credits.declarerRecharge("anthropic", 500);
    await ecrireParametre("fournisseur.texte-reseaux", "claude");
    const f = (async () => reponseFlux(fluxReussi({ texte: JSON.stringify({ ok: true, defauts: [], corrections: [] }), modele }))) as typeof fetch;
    gc.injecterClaudePourEssai({ cle: CLE_ESSAI_CLAUDE, fetch: f, attenteMs: () => 0 });
    const v = await video();
    const r = await dcv.executerRolePourVideo(v.id, { ...roleRelectureFacecam, modele: demande }, { contexte: {}, variable: "<elements>\n</elements>" }, { etape: "Monteur · relecture des images" });
    expect(r.ok).toBe(true);
    return (await depots().depenses.lister((d) => d.videoId === v.id)).flatMap((d) => d.lignes);
  }

  it("modèle sans tarif : la ligne réelle est marquée", async () => {
    const lignes = await appelServiPar("claude-opus-5-6");
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({ nature: "reel", tarifInconnu: true });
  }, 30_000);

  it("modèle demandé sans tarif, même si le répondant en a un : la ligne est marquée", async () => {
    const lignes = await appelServiPar("claude-sonnet-5-5", "claude-opus-5-6");
    expect(lignes[0]).toMatchObject({ nature: "reel", tarifInconnu: true });
  }, 30_000);

  it("appel coupé après l'envoi : le coût n'est pas dit complet, encore moins « rien coûté »", async () => {
    credits.injecterLecteursPourEssai([creerLecteurAnthropic({ ANTHROPIC_API_KEY: CLE_ESSAI_CLAUDE }, (async () => { throw new Error("réseau interdit"); }) as typeof fetch)], ["anthropic"]);
    await credits.declarerRecharge("anthropic", 500);
    await ecrireParametre("fournisseur.texte-reseaux", "claude");
    gc.injecterClaudePourEssai({ cle: CLE_ESSAI_CLAUDE, fetch: (async () => { throw new TypeError("coupure"); }) as typeof fetch, attenteMs: () => 0 });
    const v = await video();
    const r = await dcv.executerRolePourVideo(v.id, roleRelectureFacecam, { contexte: {}, variable: "<elements>\n</elements>" }, { etape: "Monteur · relecture des images" });
    expect(r.ok).toBe(false);
    expect(await depots().reservations.lister((x) => x.videoId === v.id && x.statut === "active")).toHaveLength(1);
    const c = await cout.coutReelVideo(v.id);
    expect(c).toEqual({ coutCentimes: null, complet: false });
    expect(phraseCout({ ...c, finie: true, plusieursVersions: false })).toBe("Coût non connu.");
    // Avec une part connue : « au moins ».
    await depense(v.id, [ligne(8)]);
    expect(await cout.coutReelVideo(v.id)).toEqual({ coutCentimes: 8, complet: false });
  }, 30_000);

  it("modèle à tarif : aucun champ ajouté", async () => {
    const lignes = await appelServiPar("claude-sonnet-5-5");
    expect(lignes).toHaveLength(1);
    expect("tarifInconnu" in lignes[0]).toBe(false);
  }, 30_000);
});

describe("un coût inconnu ne se dit jamais « rien coûté »", () => {
  const debut = fluxReussi({ texte: "", modele: "claude-sonnet-5-5" })[0]!;
  const illisible = () => new Response(`event: message_start\ndata: ${JSON.stringify(debut[1])}\n\nevent: content_block_delta\ndata: {coupé\n\n`, { status: 200 });
  const erreurFlux = (type = "api_error") => () => reponseFlux([debut, ["error", { type: "error", error: { type, message: "panne" } }]]);
  const coupure = () => new Response(new ReadableStream({ pull: (c) => c.error(new Error("coupure")) }), { status: 200 });
  const refus = (statut: number) => () => new Response(JSON.stringify({ type: "error", error: { type: statut === 529 ? "overloaded_error" : "invalid_request_error", message: "non" } }), { status: statut });
  const reussite = () => reponseFlux(fluxReussi({ texte: JSON.stringify({ ok: true, defauts: [], corrections: [] }), modele: "claude-sonnet-5-5" }));

  /** Chaque appel consomme la réponse suivante (la dernière se répète). */
  async function appeler(...reponses: (() => Response)[]) {
    credits.injecterLecteursPourEssai([creerLecteurAnthropic({ ANTHROPIC_API_KEY: CLE_ESSAI_CLAUDE }, (async () => { throw new Error("réseau interdit"); }) as typeof fetch)], ["anthropic"]);
    await credits.declarerRecharge("anthropic", 500);
    await ecrireParametre("fournisseur.texte-reseaux", "claude");
    let n = 0;
    gc.injecterClaudePourEssai({ cle: CLE_ESSAI_CLAUDE, fetch: (async () => reponses[Math.min(n++, reponses.length - 1)]!()) as typeof fetch, attenteMs: () => 0 });
    const v = await video();
    const r = await dcv.executerRolePourVideo(v.id, { ...roleRelectureFacecam, modele: "claude-sonnet-5-5" }, { contexte: {}, variable: "<elements>\n</elements>" }, { etape: "Monteur · relecture des images" });
    const actives = await depots().reservations.lister((x) => x.videoId === v.id && x.statut === "active");
    const c = await cout.coutReelVideo(v.id);
    return { ok: r.ok, actives: actives.length, cout: c, phrase: phraseCout({ ...c, finie: true, plusieursVersions: false }) };
  }

  it.each([
    ["événement illisible", illisible],
    ["erreur dans le flux", erreurFlux()],
    ["erreur de facturation dans le flux", erreurFlux("billing_error")],
    ["coupure du flux", coupure],
  ])("%s : réservation gardée, « Coût non connu. »", async (_, reponse) => {
    expect(await appeler(reponse)).toMatchObject({ ok: false, actives: 1, phrase: "Coût non connu." });
  }, 30_000);

  it("refus avant le flux : réservation rendue, rien coûté", async () => {
    expect(await appeler(refus(400))).toMatchObject({ ok: false, actives: 0, phrase: "Cette vidéo n'a rien coûté." });
  }, 30_000);

  it("essai rompu dans le flux puis succès : le coût n'est pas dit complet", async () => {
    const r = await appeler(erreurFlux("overloaded_error"), reussite);
    expect(r).toMatchObject({ ok: true, actives: 1 });
    expect(r.cout.complet).toBe(false);
    expect(r.phrase).toMatch(/^Coût non connu en entier : au moins /);
  }, 30_000);

  it("essai rompu dans le flux puis refus avant le flux : réservation gardée", async () => {
    expect(await appeler(erreurFlux("overloaded_error"), refus(529))).toMatchObject({ ok: false, actives: 1, phrase: "Coût non connu." });
  }, 30_000);

  it("flux fermé après message_start, sans message_delta : le coût n'est pas connu en entier", async () => {
    const sansFin = () => reponseFlux(fluxReussi({ texte: JSON.stringify({ ok: true, defauts: [], corrections: [] }), modele: "claude-sonnet-5-5" }).filter(([nom]) => nom !== "message_delta" && nom !== "message_stop"));
    const r = await appeler(sansFin);
    expect(r).toMatchObject({ ok: true, actives: 1 });
    expect(r.cout.complet).toBe(false);
    expect(r.phrase).toMatch(/^Coût non connu en entier : au moins /);
  }, 30_000);

  it("refus avant le flux puis succès : coût complet", async () => {
    const r = await appeler(refus(529), reussite);
    expect(r).toMatchObject({ ok: true, actives: 0 });
    expect(r.cout.complet).toBe(true);
  }, 30_000);
});

describe("seuil", () => {
  it("absent : 10 ; illisible ou hors bornes : 10", async () => {
    expect(await cout.seuilAlerteCentimes()).toBe(10);
    for (const v of [-1, 0, 0.5, "20", 10_001, null, { a: 1 }]) {
      await ecrireParametre(SEUIL, v);
      expect(await cout.seuilAlerteCentimes(), JSON.stringify(v)).toBe(10);
    }
    await ecrireParametre(SEUIL, 25);
    expect(await cout.seuilAlerteCentimes()).toBe(25);
  });

  it("réglage : entier de 1 à 10 000, null = 10, le reste est refusé sans rien écrire", async () => {
    expect(await cout.reglerSeuilAlerte(1)).toBe(1);
    expect(await cout.reglerSeuilAlerte(10_000)).toBe(10_000);
    expect(await cout.reglerSeuilAlerte(null)).toBe(10);
    await cout.reglerSeuilAlerte(42);
    for (const v of [-1, 0, 0.5, "12", 10_001, NaN, undefined]) await expect(cout.reglerSeuilAlerte(v as number), String(v)).rejects.toMatchObject({ code: "SEUIL_INVALIDE" });
    expect(await cout.seuilAlerteCentimes()).toBe(42);
  });

  it("sans session : refusé", async () => {
    reinitialiserRequete();
    await expect(cout.reglerSeuilAlerte(20)).rejects.toThrow();
  });
});

describe("alerte", () => {
  async function chere(formatId = "facecam", centimes = 30) {
    await video(formatId);
    await depense("v-cout", [ligne(centimes)]);
  }

  it("réglage éteint : aucune cloche", async () => {
    await chere();
    await cout.alerterSiSeuilDepasse("v-cout");
    expect(await cloches()).toEqual([]);
  });

  it("au-dessus du seuil : une cloche, aucun montant dans la cloche ni au journal", async () => {
    await ecrireParametre(ALLUME, true);
    await chere();
    await cout.alerterSiSeuilDepasse("v-cout");
    const c = await cloches();
    expect(c).toHaveLength(1);
    expect(c[0].message).toBe("Cette vidéo a coûté plus que votre seuil. Elle est finie, rien n'est arrêté.");
    const journal = await depots().evenements.lister((e) => e.type === "budget");
    expect(journal.length).toBeGreaterThan(0);
    for (const t of [`${c[0].titre} ${c[0].message}`, ...journal.map((e) => e.message)]) expect(t, t).not.toMatch(AVEC_MONTANT);
  });

  it("deux fins de fabrication le même jour : une seule cloche", async () => {
    await ecrireParametre(ALLUME, true);
    await chere();
    await cout.alerterSiSeuilDepasse("v-cout");
    await cout.alerterSiSeuilDepasse("v-cout");
    expect(await cloches()).toHaveLength(1);
  });

  it("égal au seuil, ou incomplet sous le seuil : rien", async () => {
    await ecrireParametre(ALLUME, true);
    await chere("facecam", 10);
    await cout.alerterSiSeuilDepasse("v-cout");
    await depense("v-cout", [ligne(90, { tarifInconnu: true })]);
    await cout.alerterSiSeuilDepasse("v-cout");
    expect(await cloches()).toEqual([]);
  });

  it("un autre format : rien", async () => {
    await ecrireParametre(ALLUME, true);
    await chere("avocat");
    await cout.alerterSiSeuilDepasse("v-cout");
    expect(await cloches()).toEqual([]);
  });

  it("ni la vidéo ni ses versions ne bougent, réglage allumé puis éteint", async () => {
    await cout.reglerSeuilAlerte(1);
    await chere("facecam", 500);
    await version("v-cout", "prete", 1, true);
    for (const actif of [true, false]) {
      await ecrireParametre(ALLUME, actif);
      const avant = { video: await depots().videos.obtenir("v-cout"), versions: await depots().versions.lister((v) => v.videoId === "v-cout") };
      await cout.alerterSiSeuilDepasse("v-cout");
      expect({ video: await depots().videos.obtenir("v-cout"), versions: await depots().versions.lister((v) => v.videoId === "v-cout") }).toEqual(avant);
    }
  });

  it("une panne est avalée", async () => {
    await ecrireParametre(ALLUME, true);
    await chere();
    vi.spyOn(depots().depenses, "lister").mockRejectedValue(new Error("panne"));
    await expect(cout.alerterSiSeuilDepasse("v-cout")).resolves.toBeUndefined();
  });

  it("à la fin d'une fabrication : la cloche part une fois la version et la vidéo prêtes", async () => {
    await ecrireParametre(ALLUME, true);
    await chere();
    const versionId = await version("v-cout", "en_fabrication", 1);
    const commande = await fabrication.construireCommande("v-cout");
    await depots().versions.modifier(versionId, { commande });
    const moteur = moteurDeCommande(commande);
    const lance = await moteur.lancer(commande, { travailId: nouvelId("trav"), versionId, titre: "Essai" });
    const travail = await depots().travaux.enregistrer({ ...lance, cibleId: "v-cout", versionId, type: "fabrication", statut: "en_cours" });

    const vus: { video: string; version: string }[] = [];
    const notifications = depots().notifications;
    const ecrire = notifications.enregistrer.bind(notifications);
    vi.spyOn(notifications, "enregistrer").mockImplementation(async (n) => {
      if (n.titre === "Seuil de dépense dépassé") vus.push({ video: (await depots().videos.obtenir("v-cout"))!.statut, version: (await depots().versions.obtenir(versionId))!.statut });
      return ecrire(n);
    });

    const resultat = { sorties: [], lignesReelles: [], projetMontage: { moteur: "montage-facecam" } } as unknown as ResultatFabrication;
    await travaux.ecrireAvancement({ travail, commande, moteur }, { travail: { ...travail, statut: "termine" }, resultat });
    expect(vus).toEqual([{ video: "prete", version: "prete" }]);
  }, 30_000);
});

describe("la phrase dans la vue « Votre vidéo »", () => {
  async function finie() {
    await video();
    await depense("v-cout", [ligne(8)]);
    await version("v-cout", "prete", 1, true);
  }

  it("éteint : aucun champ ; allumé : la même vue, plus la phrase", async () => {
    await finie();
    const eteint = (await monteur.vueVotreVideo("v-cout"))!;
    expect("phraseCout" in eteint).toBe(false);
    await ecrireParametre(ALLUME, true);
    expect(await monteur.vueVotreVideo("v-cout")).toEqual({ ...eteint, phraseCout: "Cette vidéo a coûté environ 8 centimes." });
  });

  it("lecture des dépenses en panne : la vue reste, sans la phrase", async () => {
    await finie();
    const eteint = await monteur.vueVotreVideo("v-cout");
    await ecrireParametre(ALLUME, true);
    vi.spyOn(depots().depenses, "lister").mockRejectedValue(new Error("panne"));
    expect(await monteur.vueVotreVideo("v-cout")).toEqual(eteint);
  });

  it("une autre version en fabrication : pas de phrase", async () => {
    await ecrireParametre(ALLUME, true);
    await finie();
    await version("v-cout", "en_fabrication", 2);
    expect("phraseCout" in (await monteur.vueVotreVideo("v-cout"))!).toBe(false);
  });

  it("version choisie pas prête : pas de phrase", async () => {
    await ecrireParametre(ALLUME, true);
    await video();
    await version("v-cout", "echec", 1, true);
    expect("phraseCout" in (await monteur.vueVotreVideo("v-cout"))!).toBe(false);
  });

  it("plusieurs versions finies : « toutes versions comprises »", async () => {
    await ecrireParametre(ALLUME, true);
    await finie();
    await version("v-cout", "prete", 2);
    expect((await monteur.vueVotreVideo("v-cout"))!.phraseCout).toBe("Cette vidéo a coûté environ 8 centimes, toutes versions comprises.");
  });

  it("le chat ne dit aucun montant", async () => {
    await ecrireParametre(ALLUME, true);
    await finie();
    const reponse = await monteur.discuterAvecMonteur("v-cout", "combien a coûté cette vidéo ?").catch((e: Error) => e.message);
    const dit = JSON.stringify([reponse, await monteur.filMonteur("v-cout")]);
    expect(dit).toContain("combien a coûté");
    expect(dit).not.toMatch(AVEC_MONTANT);
  }, 30_000);

  it("la phrase n'est appelée que par vueVotreVideo", () => {
    const fichiers = (dossier: string): string[] => readdirSync(dossier, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fichiers(join(dossier, e.name)) : /\.tsx?$/.test(e.name) ? [join(dossier, e.name)] : []));
    const appelants = fichiers("src").filter((f) => !f.endsWith("phrase-cout.ts") && readFileSync(f, "utf8").includes("phraseCout("));
    expect(appelants).toEqual([join("src", "services", "monteur-facecam.ts")]);
    expect(readFileSync(appelants[0], "utf8").match(/phraseCout\(/g)).toHaveLength(1);
  });
});

describe("les deux écrans et le réglage du seuil", () => {
  async function finie() {
    await video();
    await depense("v-cout", [ligne(8)]);
    await version("v-cout", "prete", 1, true);
  }
  const ecranVideo = async () => renderToStaticMarkup(createElement(VotreVideoFacecam, { videoId: "v-cout", vue: (await monteur.vueVotreVideo("v-cout"))!, possible: true }));
  const ecranReglages = async () => renderToStaticMarkup(createElement(MonMonteur, { vue: await monteur.vueReglagesMonteur() }));

  it("« Compte rendu » : la phrase telle quelle sous une vidéo finie ; rien si éteint ou en fabrication", async () => {
    await finie();
    expect(await ecranVideo()).not.toContain("Compte rendu");
    await ecrireParametre(ALLUME, true);
    const allume = await ecranVideo();
    expect(allume).toContain("Compte rendu");
    expect(allume).toContain("Cette vidéo a coûté environ 8 centimes.");
    await version("v-cout", "en_fabrication", 2);
    expect(await ecranVideo()).not.toContain("Compte rendu");
  }, 30_000);

  it("« Alerte de dépense » : absente si éteint ; allumée, la case porte le seuil", async () => {
    expect("alerteDepense" in (await monteur.vueReglagesMonteur())).toBe(false);
    expect(await ecranReglages()).not.toContain("Alerte de dépense");
    await ecrireParametre(ALLUME, true);
    await ecrireParametre(SEUIL, 25);
    const html = await ecranReglages();
    expect(html).toContain("Alerte de dépense");
    expect(html).toContain("Me prévenir au-delà de (centimes)");
    expect(html).toContain('value="25"');
  });

  it("l'action règle le seuil, refuse l'absurde sans rien écrire, et exige une session", async () => {
    expect(await actions.reglerSeuilAlerteAction(40, "v-cout")).toEqual({ ok: true, donnees: 40 });
    expect(await actions.reglerSeuilAlerteAction(0.5)).toMatchObject({ ok: false });
    expect(await cout.seuilAlerteCentimes()).toBe(40);
    expect(await actions.reglerSeuilAlerteAction(null)).toEqual({ ok: true, donnees: 10 });
    reinitialiserRequete();
    await expect(actions.reglerSeuilAlerteAction(12).then((r) => (r.ok ? r : Promise.reject(new Error(r.message))))).rejects.toThrow();
    expect(await cout.seuilAlerteCentimes()).toBe(10);
  });
});
