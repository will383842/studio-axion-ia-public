/**
 * X-03a — face caméra et face caméra animée : le budget AVERTIT, il ne refuse plus (ni n'arrête, ne réduit ou ne met en
 * attente), quelle que soit l'origine de la commande. Les autres formats gardent leur règle.
 * Dépôts en mémoire, Claude doublé (faux `fetch`), banques et ffmpeg simulés : aucun réseau, 0 €.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";
import { CLE_ESSAI_CLAUDE, fluxReussi, reponseFlux } from "../helpers/g0";
import type { ElementV4Plan, PlanFacecamAnimee } from "@/domaine/facecam-animee/plan";
import type { CandidatImage } from "@/moteurs/montage-facecam-animee/images/choisir";
import type { DependancesVideosV4 } from "@/moteurs/montage-facecam-animee/videos-v4-studio";
import type { OptionsProductionImages } from "@/moteurs/montage-facecam-animee/images/production";
import type { CommandeFabrication, Video } from "@/domaine/types";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

/** Origines reçues par le contrôle du plafond Claude du mois (le vrai service répond ensuite). */
const originesLues: (string | null | undefined)[] = [];
vi.mock("@/services/plafond-claude", async (original) => {
  const vrai = await original<typeof import("@/services/plafond-claude")>();
  return { plafondClaudeDuMoisAtteint: async (origine?: string | null) => (originesLues.push(origine), vrai.plafondClaudeDuMoisAtteint(origine)) };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const credits = await import("@/services/credits");
const gc = await import("@/services/generation-claude");
const dcv = await import("@/services/depense-claude-video");
const fabrication = await import("@/services/fabrication");
const travaux = await import("@/services/travaux");
const { ecrireParametre } = await import("@/services/_commun");
const { creerLecteurAnthropic } = await import("@/fournisseurs/credits/suivis");
const { roleRelectureFacecam } = await import("@/moteurs/montage-facecam/monteur");
const { nouvelId } = await import("@/lib/ids");
const { moteurDeCommande } = await import("@/moteurs");

const MDP = "essai-budget-avertit";
const FORMATS = ["facecam", "facecam-animee"] as const;
const fetchInterdit = (async () => {
  throw new Error("réseau interdit");
}) as typeof fetch;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  await exemplesCommeVraies(depots());
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  originesLues.length = 0;
  // Serveur de montage « relié » (adresse d'essai, jamais jointe) : le lancement réel du face caméra n'est pas refusé.
  vi.stubEnv("STUDIO_ALIGNEUR_URL", "http://aligneur.invalid");
  credits.injecterLecteursPourEssai([creerLecteurAnthropic({ ANTHROPIC_API_KEY: CLE_ESSAI_CLAUDE }, fetchInterdit)], ["anthropic"]);
  await ecrireParametre("fournisseur.texte-reseaux", "claude");
  // Tous les seuils dépassés : mois, confirmation, Claude du mois et chaque plafond par vidéo.
  await ecrireParametre("budget.mensuel", { centimes: 0, devise: "EUR" });
  await ecrireParametre("budget.seuilConfirmation", { centimes: 0, devise: "EUR" });
  await ecrireParametre("claude.plafondMensuelUsd", 0.0001);
  await ecrireParametre("claude.plafondKitUsd", 0);
  await ecrireParametre(dcv.PARAM_PLAFOND_FACECAM, 0);
  await ecrireParametre(dcv.PARAM_PLAFOND_VIDEOS_FA, 0);
  await ecrireParametre("facecamAnimee.plafondClaudeUsd", 0);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  credits.injecterLecteursPourEssai(null);
  gc.injecterClaudePourEssai(null);
});

function brancherClaude() {
  void credits.declarerRecharge("anthropic", 500);
  const appels: unknown[] = [];
  const f = (async (_u: string | URL | Request, init?: RequestInit) => {
    appels.push(init?.body);
    return reponseFlux(fluxReussi({ texte: JSON.stringify({ ok: true, defauts: [], corrections: [] }), modele: "claude-sonnet-5-5" }));
  }) as typeof fetch;
  gc.injecterClaudePourEssai({ cle: CLE_ESSAI_CLAUDE, fetch: f, attenteMs: () => 0 });
  return appels;
}

async function video(formatId: string, id = `v-ba-${formatId}`): Promise<Video> {
  const modele = (await depots().videos.obtenir("v-04"))!;
  const v: Video = { ...modele, id, estDemo: false, formatId };
  await depots().videos.enregistrer(v);
  return v;
}

/** Version CHOISIE de la vidéo, avec la commande du format et l'origine voulue. */
async function versionDe(v: Video, origine: "studio" | "usine", extra: Partial<CommandeFabrication> = {}, estDemo = false) {
  const commande = { ...(await fabrication.construireCommande(v.id)), ...extra, origine } as CommandeFabrication;
  const id = nouvelId("ver");
  const date = new Date().toISOString();
  await depots().versions.enregistrer({ id, videoId: v.id, numero: 1, statut: "prete", choisie: true, commande, creeLe: date, modifieLe: date } as never);
  await depots().videos.modifier(v.id, { versionChoisieId: id, estDemo });
  return id;
}

async function depense(videoId: string, etape: string, centimesEur = 900) {
  const date = new Date(Date.now() - 30_000).toISOString();
  const total = { centimes: centimesEur, devise: "EUR" as const };
  const l = { etape, fournisseur: "anthropic", unite: "appel", quantite: 1, prixUnitaire: total, total, nature: "reel" as const };
  await depots().depenses.enregistrer({ id: nouvelId("dep"), videoId, lignes: [l], total, date, creeLe: date, modifieLe: date } as never);
}

const entree = { contexte: {}, variable: "<elements>\n</elements>" };
const faclaude = { id: "faclaude" as never, parametre: "facecamAnimee.plafondClaudeUsd", defautUsd: 4, prefixeEtape: "Face caméra animée ·" };
const monteur = () => ({ etape: "Monteur · relecture des images", facecam: { depuis: new Date(Date.now() - 60_000).toISOString() } });
const realisateur = () => ({ etape: "Face caméra animée · mise en scène", plafondPropre: faclaude });

async function textesDAlerte() {
  const notifs = await depots().notifications.lister((n) => !n.estDemo);
  const evenements = await depots().evenements.lister((e) => e.type === "budget");
  return [...notifs.map((n) => `${n.titre} ${n.message}`), ...evenements.map((e) => e.message)];
}
const AVEC_MONTANT = /\d\s*(€|\$|centimes)/i;

describe("X-03a · les deux formats concernés", () => {
  it("budgetJamaisBloquant et origineDuBudget : les deux face caméra, pas les autres ; l'origine enregistrée reste", async () => {
    const m = await import("@/services/mode-budget");
    for (const f of FORMATS) {
      expect(m.budgetJamaisBloquant(f)).toBe(true);
      expect(m.origineDuBudget(f, "usine")).toBe("studio");
    }
    for (const f of ["avocat", "demo-facecam", undefined, null]) {
      expect(m.budgetJamaisBloquant(f)).toBe(false);
      expect(m.origineDuBudget(f, "usine")).toBe("usine");
    }
    expect(m.origineDuBudget("avocat", undefined)).toBeUndefined();
  });

  it("(a) commande du studio au-delà de tous les seuils : passe", async () => {
    const appels = brancherClaude();
    const v = await video("facecam");
    await depense(v.id, "Monteur · consignes");
    const r = await dcv.executerRolePourVideo(v.id, roleRelectureFacecam, entree, { ...monteur(), origine: "studio" });
    expect(r.ok).toBe(true);
    await expect(fabrication.lancerFabrication(v.id)).resolves.toHaveProperty("travailId");
    expect(appels).toHaveLength(1);
  }, 30_000);
});

describe("X-03a · (b) la même, commande d'origine Usine", () => {
  it("lancement : part, l'origine enregistrée reste « usine »", async () => {
    const v = await video("facecam");
    const { versionId } = await fabrication.lancerFabrication(v.id, { origine: "usine" });
    const version = (await depots().versions.obtenir(versionId))!;
    expect(version.commande.origine).toBe("usine");
    expect(version.commande.plafondClaudeAtteint).toBe(false);
  }, 30_000);

  it("retouche et nouveau format : partent", async () => {
    const v = await video("facecam");
    await versionDe(v, "usine", {}, true);
    await expect(fabrication.lancerRetouche(v.id, [], "Plus court")).resolves.toHaveProperty("retoucheId");
    const w = await video("facecam", "v-ba-format");
    await versionDe(w, "usine");
    await expect(fabrication.reexporter(w.id, "1:1")).resolves.toHaveProperty("travailId");
  }, 30_000);

  it("relance d'un travail en échec : repart", async () => {
    const v = await video("facecam");
    const { travailId } = await fabrication.lancerFabrication(v.id);
    const t = (await depots().travaux.obtenir(travailId))!;
    await depots().travaux.enregistrer({ ...t, statut: "echec", erreur: { code: "PANNE", message: "panne" } as never });
    const version = (await depots().versions.obtenir(t.versionId!))!;
    await depots().versions.enregistrer({ ...version, commande: { ...version.commande, origine: "usine" } });
    await credits.libererReservation(travailId, "liberee");
    await expect(travaux.reessayerTravail(travailId)).resolves.toBeTruthy();
  }, 30_000);

  it("monteur (version et textes) et réalisateur : l'appel part, avec une alerte sans montant", async () => {
    const appels = brancherClaude();
    for (const [formatId, options] of [["facecam", monteur()], ["facecam", { etape: "Texte de publication" }], ["facecam-animee", realisateur()]] as const) {
      const v = await video(formatId);
      await versionDe(v, "usine");
      await depense(v.id, options.etape);
      const r = await dcv.executerRolePourVideo(v.id, roleRelectureFacecam, entree, { ...options, origine: "usine" });
      expect(r, options.etape).toMatchObject({ ok: true });
    }
    expect(appels).toHaveLength(3);
    // (f) l'alerte envoyée ne contient aucun montant.
    const textes = await textesDAlerte();
    expect(textes.length).toBeGreaterThan(0);
    for (const t of textes) expect(t, t).not.toMatch(AVEC_MONTANT);
  }, 30_000);

  it("fil du monteur : le plafond Claude du mois est lu comme pour le studio", async () => {
    const v = await video("facecam");
    await versionDe(v, "usine");
    originesLues.length = 0;
    const { discuterAvecMonteur } = await import("@/services/monteur-facecam");
    await discuterAvecMonteur(v.id, "Plus de cartes").catch(() => undefined);
    expect(originesLues).toEqual(["studio"]);
  }, 30_000);

  it("face caméra animée : le plafond Claude du mois ne force jamais la version simple", async () => {
    const { outilsFacecamAnimee } = await import("@/services/facecam-animee");
    const v = await video("facecam-animee");
    await versionDe(v, "usine");
    await depense(v.id, "Monteur · consignes");
    const outils = await outilsFacecamAnimee({ videoId: v.id, travailId: "t-1", production: false, origine: "usine" } as never);
    expect(await outils.plafondClaudeAtteint()).toBe(false);
  }, 30_000);
});

describe("X-03a · (c) lecture de l'origine en panne", () => {
  it("l'appel part", async () => {
    const appels = brancherClaude();
    const v = await video("facecam");
    vi.spyOn(depots().versions, "lister").mockRejectedValue(new Error("panne"));
    const r = await dcv.executerRolePourVideo(v.id, roleRelectureFacecam, entree, monteur());
    expect(r).toMatchObject({ ok: true });
    expect(appels).toHaveLength(1);
  }, 30_000);
});

describe("X-03a · (d) un autre format garde sa règle", () => {
  it("avocat, origine Usine : toujours refusé, même message", async () => {
    const appels = brancherClaude();
    const v = await video("avocat");
    const r = await dcv.executerRolePourVideo(v.id, roleRelectureFacecam, entree, { etape: "Texte de publication", origine: "usine" });
    expect(r).toEqual({ ok: false, arret: "plafond-video", message: "Plafond des textes de cette vidéo atteint : le texte actuel est gardé." });
    expect(appels).toHaveLength(0);
  }, 30_000);
});

describe("X-03a · (e) face caméra animée : contrôles au-delà de 0,60 $", () => {
  const DOSSIER = mkdtempSync(join(tmpdir(), "budget-avertit-"));
  const IMAGE = join(DOSSIER, "planche.jpg");
  writeFileSync(IMAGE, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));

  it("les recherches et contrôles suivants ont lieu, les limites en nombre restent", async () => {
    const { fournirVideosV4, CONTROLES_MAX_PAR_REQUETE, TELECHARGEMENTS_MAX_PAR_RECHERCHE, APPELS_BANQUE_MAX_PAR_RECHERCHE } = await import("@/moteurs/montage-facecam-animee/videos-v4-studio");
    const { remplirFenetres } = await import("@/moteurs/montage-facecam-animee/images");
    const { adaptateurStudio } = await import("@/moteurs/montage-facecam-animee/images/adaptateur");
    const controles: string[] = [];
    const parRecherche = new Map<string, { appels: number; telechargements: number }>();
    let courant = "";
    let recherche = "";
    const compte = () => parRecherche.get(recherche) ?? parRecherche.set(recherche, { appels: 0, telechargements: 0 }).get(recherche)!;
    const dep: DependancesVideosV4 = {
      chercherVideos: async (source, requete, page) => {
        courant = `${source}|${requete}`;
        recherche = requete;
        compte().appels++;
        if (source !== "pexels" || page > 1) return [];
        return Array.from({ length: 12 }, (_, k): CandidatImage => ({ source: "pexels", id: `${requete.replace(/\W+/g, "-")}-${k}`, genre: "video", cle: `https://banque.invalid/${k}.mp4`, vignette: `https://banque.invalid/${k}.jpg`, largeur: 1080, hauteur: 1920, dureeSec: 15, description: requete, licence: { usageCommercial: true, nom: "Pexels License" }, page: "https://banque.invalid/p", auteur: "Auteur" }));
      },
      preparation: {
        executer: async () => {
          throw new Error("pas de ffmpeg ici");
        },
        telecharger: async () => undefined,
        dossierTravail: async () => (compte().telechargements++, DOSSIER),
        taille: async () => 1000,
        deposer: async (_f, cle) => cle,
        retirer: async () => undefined,
      },
      cleClip: (nom) => `essai/${nom}`,
      controler: async () => {
        controles.push(courant);
        return { ok: true, texte: JSON.stringify({ verdict: "hors sujet", texte: false, logo: false, grosPlanVisage: false, raison: "ok" }), coutUsd: 0.5 };
      },
      approvisionner: async (plan, opt: OptionsProductionImages) =>
        remplirFenetres(plan, {
          ...adaptateurStudio({ chercherVideos: opt.chercherVideos }),
          preparerMiniVideo: async (c, d) => {
            await opt.preparation!.dossierTravail(`${c.source}-${c.id}`);
            const cle = await opt.preparation!.deposer("x", `videos/fenetre-${d.fenetre + 1}.mp4`);
            return { cle, depuisSec: 0, mouvement: 6, pixelsChanges: 0.1, pixelsChangesMedian: 0.1, partFigee: 0, coupes: 0, dureeSec: 3.5, octets: 1000, image: IMAGE };
          },
          abandonner: async (cle) => {
            await opt.preparation!.retirer?.(cle);
          },
          stocker: async (c) => c.cle,
          verifierMiniVideo: opt.verifierMiniVideo,
          historique: opt.historique,
          mots: opt.mots,
        }) as never,
    };
    const el = (debut: number, r: string): ElementV4Plan => ({ id: "AvantApres", debut, fin: debut + 2.5, recherches: [r] });
    const plan = { elementsV4: [el(4, "clavier qui tape"), el(12, "facture envoyée"), el(20, "contrat signé")], duree: 30 } as unknown as PlanFacecamAnimee;
    const r = await fournirVideosV4({ videoId: "v-1", plan, mots: [] }, dep);
    expect(r.depenseUsd!).toBeGreaterThan(0.6);
    expect(controles.length).toBeGreaterThanOrEqual(3);
    // Les requêtes envoyées aux banques sont traduites : un mot de chacune des trois recherches.
    for (const requete of ["typing", "invoice", "signing"]) expect(controles.some((c) => c.includes(requete)), requete).toBe(true);
    const parCle = new Map<string, number>();
    for (const c of controles) parCle.set(c, (parCle.get(c) ?? 0) + 1);
    expect(Math.max(...parCle.values())).toBeLessThanOrEqual(CONTROLES_MAX_PAR_REQUETE);
    for (const c of parRecherche.values()) {
      expect(c.telechargements).toBeLessThanOrEqual(TELECHARGEMENTS_MAX_PAR_RECHERCHE);
      expect(c.appels).toBeLessThanOrEqual(APPELS_BANQUE_MAX_PAR_RECHERCHE);
    }
  });

  it("le contrôle d'une vidéo de l'Usine au-delà du plafond part par le vrai chemin de dépense", async () => {
    const { roleControleVideoV4 } = await import("@/moteurs/montage-facecam-animee/videos-v4-studio");
    const appels = brancherClaude();
    const v = await video("facecam-animee");
    await depense(v.id, `${dcv.PREFIXE_ETAPE_VIDEOS_FA} contrôle`);
    const r = await dcv.executerRolePourVideo(v.id, roleControleVideoV4(), { contexte: {}, variable: "Consigne" }, { etape: `${dcv.PREFIXE_ETAPE_VIDEOS_FA} contrôle`, plafondPropre: dcv.plafondVideosFa(), origine: "usine" });
    expect(r.ok).toBe(true);
    expect(appels).toHaveLength(1);
  }, 30_000);
});

describe("X-03a · (g) retouche d'une version simple faute de budget", () => {
  it("la nouvelle version repart à « plafond non atteint » ; l'ancienne ne bouge pas", async () => {
    const v = await video("facecam");
    const ancienne = await versionDe(v, "usine", { plafondClaudeAtteint: true }, true);
    await fabrication.lancerRetouche(v.id, [], "Plus court");
    const nouvelle = (await depots().versions.lister((x) => x.videoId === v.id && x.id !== ancienne))[0]!;
    expect(nouvelle.commande.plafondClaudeAtteint).toBe(false);
    expect(nouvelle.commande.origine).toBe("usine");
    expect((await depots().versions.obtenir(ancienne))!.commande.plafondClaudeAtteint).toBe(true);
  }, 30_000);

  it("face caméra animée : le champ absent n'est pas ajouté", async () => {
    const v = await video("facecam-animee");
    const ancienne = await versionDe(v, "studio", {}, true);
    await fabrication.lancerRetouche(v.id, [], "Plus court");
    const nouvelle = (await depots().versions.lister((x) => x.videoId === v.id && x.id !== ancienne))[0]!;
    expect("plafondClaudeAtteint" in nouvelle.commande).toBe(false);
  }, 30_000);
});

describe("X-03a · relance et nouveau format d'une ancienne version simple faute de budget", () => {
  it.each(FORMATS)("« Réessayer » (%s) : la version repart à « plafond non atteint » avant le moteur", async (formatId) => {
    const v = await video(formatId);
    // Travail en échec posé à la main : la face caméra animée ne se lance pas sans prise déposée.
    const versionId = await versionDe(v, "usine", { plafondClaudeAtteint: true });
    const { commande } = (await depots().versions.obtenir(versionId))!;
    const travailId = nouvelId("trav");
    const t = await moteurDeCommande(commande).lancer(commande, { travailId, versionId, titre: v.titre });
    await depots().travaux.enregistrer({ ...t, statut: "echec", erreur: { code: "PANNE", message: "panne" } as never });
    await travaux.reessayerTravail(travailId);
    const apres = (await depots().versions.obtenir(versionId))!;
    expect(apres.commande.plafondClaudeAtteint).toBe(false);
    expect(apres.commande.origine).toBe("usine");
  }, 30_000);

  it("nouveau format (face caméra) : la version repart à « plafond non atteint », ses formats enregistrés ne changent pas", async () => {
    const v = await video("facecam");
    const id = await versionDe(v, "usine", { plafondClaudeAtteint: true });
    const avant = (await depots().versions.obtenir(id))!.commande.ratios;
    await fabrication.reexporter(v.id, "1:1");
    const apres = (await depots().versions.obtenir(id))!.commande;
    expect(apres.plafondClaudeAtteint).toBe(false);
    expect(apres.ratios).toEqual(avant);
  }, 30_000);
});
