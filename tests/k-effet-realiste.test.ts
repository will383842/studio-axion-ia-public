/**
 * LOT K — « Effet réaliste par IA », côté SERVEUR et MONTEUR (décision de Will du 09/10) : Claude choisit le moment
 * dans son appel unique (vérifié), la carte de confirmation part dans le fil avec l'aperçu, rien n'est dépensé ni
 * fabriqué sans « Confirmer », « Changer de moment », Annuler → version gratuite, Confirmer → l'effet et ses passages
 * liés entrent dans la nouvelle version, la passe ne lance rien sans accord porté par la version, reprise d'un effet
 * déjà payé, retouche qui ne refait que la piste montée. Dépôts en mémoire, fetch interdit, aucun appel réel.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "./helpers/next-mocks";
import { preparerMotDePasse } from "./helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const retouches: { videoId: string; consigne: string; entrees?: Record<string, unknown> }[] = [];
vi.mock("@/services/fabrication", async (original) => {
  const vrai = await original<typeof import("@/services/fabrication")>();
  return {
    ...vrai,
    lancerRetouche: async (videoId: string, _plans: string[], consigne: string, options: { entrees?: Record<string, unknown> } = {}) => {
      const { depots } = await import("@/donnees/memoire");
      const v = (await depots().videos.obtenir(videoId))!;
      const ver = (await depots().versions.obtenir(v.versionChoisieId!))!;
      const n = retouches.push({ videoId, consigne, entrees: options.entrees });
      const versionId = `ver-k-${n}`;
      const travailId = `trav-k-${n}`;
      await depots().versions.enregistrer({ ...ver, id: versionId, numero: 200 + n, parentVersionId: ver.id, choisie: false, travailId, commande: { ...ver.commande, entrees: options.entrees ?? {} } });
      await depots().travaux.enregistrer({ id: travailId, type: "fabrication", cibleId: videoId, versionId, titre: "Retouche", etapes: [], statut: "en_cours", progression: 0, tentatives: 0, cleIdempotence: travailId, fournisseurUtilise: "simulation", finEstimee: new Date(Date.now() + 20 * 60_000).toISOString(), creeLe: ver.creeLe, modifieLe: ver.creeLe } as never);
      return { retoucheId: `ret-${n}`, travailId };
    },
  };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const op = await import("@/services/options-payantes");
const { discuterAvecMonteur, filMonteur, deposerJsonGz } = await import("@/services/monteur-facecam");
const effets = await import("@/services/effet-realiste-ia");
const { piloterMonteur, reglagesMonteurVides, effetDuPassage, partiesARefaireEffets, preparerEffetRealiste, motsPourMonteur } = await (async () => {
  const m = await import("@/moteurs/montage-facecam/monteur");
  const r = await import("@/moteurs/montage-facecam/retouche");
  return { ...m, partiesARefaireEffets: (a: Record<string, unknown>, b: Record<string, unknown>) => r.partiesARefaire(r.signatureMontage(a), r.signatureMontage(b)) };
})();
const { avecAccord } = await import("@/briques/options-payantes");
const { creerHiggsfieldSimule } = await import("@/fournisseurs/higgsfield/simulation");
import type { MotHorodate } from "@/domaine/types";

const MDP = "essai-effet-realiste";
const VIDEO = "v-04";
const appelsReseau: string[] = [];

/** Prise : accroche, une phrase, la phrase du téléphone, la conclusion (≈ 22 s). */
function motsPrise(): MotHorodate[] {
  const phrases = [
    "Bonjour, voici trois erreurs à éviter absolument.",
    "La première, c'est de tout faire seul sans méthode ni outil.",
    "Regardez mon téléphone, tout passe par lui aujourd'hui pour vos clients et vos rendez-vous.",
    "Abonnez-vous pour la suite, le lien est dessous.",
  ];
  const mots: MotHorodate[] = [];
  let t = 0.4;
  for (const p of phrases) {
    for (const mot of p.split(" ")) {
      mots.push({ mot, debutSec: +t.toFixed(3), finSec: +(t + 0.32).toFixed(3) });
      t += 0.4;
    }
    t += 0.6;
  }
  return mots;
}

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  retouches.length = 0;
  appelsReseau.length = 0;
  vi.stubGlobal("fetch", (async (u: string | URL | Request) => {
    appelsReseau.push(String(u));
    throw new Error("réseau interdit");
  }) as typeof fetch);
  await auth.seConnecter(MDP, false);
  const v = (await depots().videos.obtenir(VIDEO))!;
  const ver = (await depots().versions.obtenir(v.versionChoisieId!))!;
  await deposerJsonGz("facecam/v-04/transcription.json.gz", { mots: motsPrise() });
  await depots().videos.modifier(VIDEO, { estDemo: false, formatId: "facecam" });
  await depots().versions.modifier(ver.id, {
    commande: { ...ver.commande, formatId: "facecam", entrees: { facecam: { transcriptionCle: "facecam/v-04/transcription.json.gz", coupes: { auto: [], retablies: [] }, passages: [], consignes: [], image: { lumiere: "juste", couleurs: "juste", mine: "juste", dents: "juste" } } } },
    estDemo: false,
  });
  await ecrireParametre("budget.mensuel", { centimes: 15_000, devise: "EUR" });
});
afterEach(() => vi.unstubAllGlobals());

const versionCourante = async () => (await depots().videos.obtenir(VIDEO))!.versionChoisieId!;

const REFUS_EFFET = "Pas d'effet réaliste fabriqué par une IA dans vos vidéos. Je peux poser l'objet en 3D à la place.";
const demandes = () => lireParametre<{ jeton: string; etat: string }[]>(op.PARAM_DEMANDES, []);

/** L'opération telle que Claude la rendait (et que d'anciennes versions portent déjà préparée). */
function operationEffet(debutMot: number) {
  return {
    type: "effetRealisteIA" as const,
    consigne: "téléphone dans ma main, jeté sur l'écran",
    ancre: "bon-endroit" as const,
    debutMot,
    instantSec: null,
    dureeSec: 5,
    consigneVideo: "A black smartphone appears in the person's open hand, palm up; he throws it toward the camera and it hits the lens.",
    objet: "telephone" as const,
    imageReference: null,
    finitSurEcran: true,
    sonSuggere: "verre",
    raisonMoment: "Vous montrez votre téléphone",
  };
}

/** Effet préparé comme avant l'interdit D-22 (le monteur ne le prépare plus en face caméra). */
function effetAncien() {
  const mots = motsPrise();
  let n = 0;
  const r = preparerEffetRealiste(operationEffet(mots.findIndex((m) => m.mot === "Regardez")), {
    mots: motsPourMonteur(mots, []),
    dureePriseSec: mots[mots.length - 1].finSec,
    origine: "demande",
    passages: [],
    versMontee: (s: number) => s,
    nouvelId: (p: string) => `${p}-a${++n}`,
  });
  if (!r.ok) throw new Error("effet attendu");
  return r.aConfirmer;
}

/** Carte créée AVANT l'interdit (la version n'était pas encore refusée) : elle peut encore être affichée. */
async function carteAncienne() {
  const versionId = await versionCourante();
  const version = (await depots().versions.obtenir(versionId))!;
  await depots().versions.modifier(versionId, { commande: { ...version.commande, formatId: "avant-interdit" } });
  const { effet, passagesLies } = effetAncien();
  const r = await op.demanderOptionPayante("effet-realiste-ia", { videoId: VIDEO, versionId, dureeSec: 5, passagesSec: [5] }, "monteur", effet.consigne, { details: { effet, passagesLies } });
  await depots().versions.modifier(versionId, { commande: version.commande });
  if (r.statut !== "a-confirmer") throw new Error("carte attendue");
  return r.carte;
}

async function demanderEffet(message = "Mets un téléphone dans ma main et jette-le sur l'écran") {
  const r = await discuterAvecMonteur(VIDEO, message);
  return r.monteur;
}

describe("lot K · le monteur prépare l'effet (un appel Claude), il ne le pose pas", () => {
  it("même si Claude le propose, rien n'est préparé (D-22) ; la préparation des anciennes versions reste juste", async () => {
    const mots = motsPrise();
    const regardez = mots.findIndex((m) => m.mot === "Regardez");
    let appels = 0;
    const r = await piloterMonteur(
      {
        titre: "Trois erreurs",
        mots,
        dureePriseSec: mots[mots.length - 1].finSec,
        etat: { facecam: { coupes: { auto: [], retablies: [] }, passages: [], consignes: [], image: { lumiere: "juste", couleurs: "juste", mine: "juste", dents: "juste" } } as never, reglages: reglagesMonteurVides() },
        message: "Rajoute au bon endroit un téléphone dans ma main et jette-le sur l'écran",
        plafondAtteint: false,
      },
      {
        appeler: async () => {
          appels++;
          return {
            ok: true,
            simule: false,
            donnees: {
              reponse: "Je propose de le faire quand vous montrez votre téléphone.",
              operations: [
                operationEffet(regardez),
              ],
              consignes: [{ consigneId: "fil", comprise: true, resume: "Effet réaliste préparé", operations: [0] }],
            },
          };
        },
        nouvelId: (() => {
          let n = 0;
          return (p: string) => `${p}-${++n}`;
        })(),
      },
    );
    expect(appels).toBe(1);
    expect(r.aConfirmer).toEqual([]);
    expect(r.etat.facecam.passages).toHaveLength(0);
    expect(r.alertes.join(" ")).toContain(REFUS_EFFET);
    const { effet, passagesLies } = effetAncien();
    expect(effet.debutMot).toBe(regardez);
    expect(effet.raisonMoment).toBe("Vous montrez votre téléphone");
    expect(effet.consigneVideo).toMatch(/^A black smartphone appears/);
    expect(effet.consigneVideo).toMatch(/lip movements/);
    expect(effet.modele).toBe("flux_3_video_edit");
    expect(effet.finitSurEcran).toBe(true);
    // Vitre brisée à l'impact (si réussi) et téléphone 3D sur la paume (si raté).
    const conditions = passagesLies.map((p) => [(p.operation as { type: string }).type, (p as unknown as { conditionEffetRealiste: { si: string } }).conditionEffetRealiste.si]);
    expect(conditions).toEqual([
      ["vitreBrisee", "reussi"],
      ["objetMain", "rate"],
    ]);
    const vitre = passagesLies[0];
    expect(vitre.debutSec).toBeGreaterThan(effet.debutSec);
    expect(vitre.debutSec).toBeLessThanOrEqual(effet.finSec);
    expect((vitre.operation as { bruitage: boolean }).bruitage).toBe(true);
  });
});

describe("lot K · fil « Discuter avec mon monteur » : carte avant toute dépense", () => {
  it("demande d'effet réaliste : refus clair, sans Claude ; aucune carte, aucune version, aucune dépense", async () => {
    const m = await demanderEffet();
    expect(m.texte).toBe(REFUS_EFFET);
    expect(m.confirmation).toBeUndefined();
    expect(await demandes()).toEqual([]);
    expect(await depots().depenses.lister((d) => d.videoId === VIDEO && d.lignes.some((l) => l.etape === "Effet réaliste par IA"))).toEqual([]);
    expect(retouches).toHaveLength(0);
    expect(appelsReseau).toHaveLength(0);
  });

  it("« plutôt à 0:05 » sur une ancienne carte : refus, aucune nouvelle carte (rien dépensé)", async () => {
    const ancienne = await carteAncienne();
    const m = (await discuterAvecMonteur(VIDEO, "Plutôt à 0:05")).monteur;
    expect(m.confirmation).toBeUndefined();
    expect(m.texte).toBe(REFUS_EFFET);
    expect((await demandes()).map((d) => d.jeton)).toEqual([ancienne.jeton]);
    expect(retouches).toHaveLength(0);
  });

  it("Annuler une ancienne carte : aucune version, la vidéo reste gratuite", async () => {
    const carte = await carteAncienne();
    await op.annulerOptionPayante(carte.jeton);
    expect(retouches).toHaveLength(0);
    expect((await filMonteur(VIDEO)).at(-1)?.texte).toMatch(/version gratuite/);
  });

  it("Confirmer une ancienne carte : refusé, demande annulée, réponse dans le fil, rien dépensé", async () => {
    const carte = await carteAncienne();
    await expect(op.confirmerOptionPayante(carte.jeton)).rejects.toThrow(REFUS_EFFET);
    expect(retouches).toHaveLength(0);
    expect((await demandes()).find((d) => d.jeton === carte.jeton)?.etat).toBe("annulee");
    expect((await filMonteur(VIDEO)).at(-1)?.texte).toBe(REFUS_EFFET);
    expect(appelsReseau).toHaveLength(0);
  });

  it("accord valide : en face caméra, ni accordValide ni la garde ni la préparation n'autorisent l'effet (D-22)", async () => {
    const carte = await carteAncienne();
    const versionId = await versionCourante();
    const version = (await depots().versions.obtenir(versionId))!;
    const commande = { ...version.commande, entrees: avecAccord((version.commande.entrees ?? {}) as Record<string, unknown>, "effet-realiste-ia", carte.jeton) };
    await depots().versions.modifier(versionId, { commande });
    await ecrireParametre(op.PARAM_DEMANDES, (await demandes()).map((d) => ({ ...d, etat: "confirmee" })));
    await depots().travaux.enregistrer({ id: "trav-accord", type: "fabrication", cibleId: VIDEO, versionId, titre: "Fabrication", etapes: [], statut: "en_cours", progression: 0, tentatives: 0, cleIdempotence: "trav-accord", fournisseurUtilise: "simulation", creeLe: new Date().toISOString(), modifieLe: new Date().toISOString() } as never);
    expect(await op.accordValide("effet-realiste-ia", "trav-accord")).toBe(false);
    expect(await op.gardePourTravail("effet-realiste-ia", "trav-accord").autoriser()).toBe(false);
    expect(await op.preparerOptionPayante("effet-realiste-ia", { travailId: "trav-accord", dureeSec: 5 })).toEqual({ statut: "coupee", message: REFUS_EFFET });
    // Témoin : le même accord, hors face caméra, est bien valable (seul le refus le bloquait).
    await depots().versions.modifier(versionId, { commande: { ...commande, formatId: "autre-format" } });
    expect(await op.accordValide("effet-realiste-ia", "trav-accord")).toBe(true);
    expect(await op.gardePourTravail("effet-realiste-ia", "trav-accord").autoriser()).toBe(true);
  });

  it("anciennes versions : l'effet, la vitre brisée et le repli 3D se relisent toujours ensemble", () => {
    const { effet, passagesLies } = effetAncien();
    const entrees = effets.entreesAvecEffet({}, { effet, passagesLies });
    const passages = (entrees.facecam as { passages: unknown[] }).passages as never[];
    expect(passages.map(effetDuPassage).find(Boolean)!.consigneVideo).toMatch(/smartphone/);
    expect(passages).toHaveLength(3);
  });
});

describe("lot K · fabrication : jamais sans accord porté par la version", () => {
  const passagesOk = () => ({
    extrairePassage: async () => new Uint8Array([1]),
    deposerPassage: async () => "r2/effet.mp4",
    mesurer: async () => ({ ecartBoucheMs: 10, ressemblanceVisage: 0.97, visageTrouvePct: 100 }),
  });

  /** Version confirmée AVANT l'interdit D-22 : elle porte l'effet et son accord. */
  async function effetConfirme() {
    const { effet, passagesLies } = effetAncien();
    const version = (await depots().versions.obtenir(await versionCourante()))!;
    const entrees = avecAccord(effets.entreesAvecEffet((version.commande.entrees ?? {}) as Record<string, unknown>, { effet, passagesLies }), "effet-realiste-ia", "jeton-ancien");
    const { lancerRetouche } = await import("@/services/fabrication");
    await lancerRetouche(VIDEO, [], "Effet confirmé", { entrees });
    return effet;
  }

  it("version gratuite (aucune confirmation) : rien n'est lancé, même en réel ; aucune nouvelle carte", async () => {
    await ecrireParametre(effets.PARAM_REGLAGE_EFFET, { reel: true });
    const m = await demanderEffet();
    expect(m.confirmation).toBeUndefined();
    const { effet } = effetAncien();
    await depots().travaux.enregistrer({ id: "trav-gratuit", type: "fabrication", cibleId: VIDEO, versionId: await versionCourante(), titre: "Fabrication", etapes: [], statut: "en_cours", progression: 0, tentatives: 0, cleIdempotence: "trav-gratuit", fournisseurUtilise: "simulation", creeLe: new Date().toISOString(), modifieLe: new Date().toISOString() } as never);
    const avant = (await lireParametre<unknown[]>(op.PARAM_DEMANDES, [])).length;
    const r = await effets.passeEffetsRealistesFacecam({ videoId: VIDEO, travailId: "trav-gratuit", effets: [effet], passages: passagesOk() });
    expect(r[0]).toMatchObject({ statut: "non-lance", raison: "non-confirme", message: "Effet non réussi — Réessayer" });
    expect((await lireParametre<unknown[]>(op.PARAM_DEMANDES, [])).length).toBe(avant);
    expect(appelsReseau).toHaveLength(0);
  });

  it("version confirmée (double de simulation) : effet fabriqué, morceau rangé, fenêtre gardée ; repris ensuite sans repayer", async () => {
    const effet = await effetConfirme();
    const fenetre = { x: 1312, y: 0, largeur: 1214, hauteur: 2160 };
    const r = await effets.passeEffetsRealistesFacecam({ videoId: VIDEO, travailId: "trav-k-1", effets: [effet], passages: passagesOk(), fenetre });
    expect(r[0].statut).toBe("reussi");
    if (r[0].statut === "reussi") expect(r[0].morceau).toMatchObject({ source: "effet", fichierCle: "r2/effet.mp4", fenetre });
    const depenses = (await depots().depenses.lister(() => true)).filter((d) => d.lignes.some((l) => l.etape === "Effet réaliste par IA"));
    expect(depenses).toHaveLength(1);
    expect(depenses[0].lignes[0].fournisseur).toBe("simulation");
    // D-22 : en réel, même une ancienne version confirmée ne lance plus rien de neuf en face caméra.
    await ecrireParametre(effets.PARAM_REGLAGE_EFFET, { reel: true });
    const neuf = await effets.passeEffetsRealistesFacecam({ videoId: VIDEO, travailId: "trav-k-1", effets: [{ ...effet, id: "pas-neuf" }], passages: passagesOk() });
    expect(neuf[0]).toMatchObject({ statut: "non-lance", creditsDebites: 0 });
    expect(appelsReseau).toHaveLength(0);
    // Une retouche gratuite suivante (même effet) : repris, aucun nouvel envoi.
    const h = creerHiggsfieldSimule();
    const encore = await effets.passeEffetsRealistesFacecam({ videoId: VIDEO, travailId: "trav-autre", effets: [effet], passages: passagesOk(), higgsfield: h });
    expect(encore[0]).toMatchObject({ statut: "reussi", creditsDebites: 0 });
    expect(h.lancements).toHaveLength(0);
  });

  it("échec du modèle : repli gratuit, « Effet non réussi — Réessayer » sur Votre vidéo, et Réessayer est refusé (D-22)", async () => {
    const effet = await effetConfirme();
    const h = creerHiggsfieldSimule({ lancementsEnEchec: [0], echec: "refus" });
    const r = await effets.passeEffetsRealistesFacecam({ videoId: VIDEO, travailId: "trav-k-1", effets: [effet], passages: passagesOk(), higgsfield: h });
    expect(r[0]).toMatchObject({ statut: "rate", raison: "refus" });
    expect([...(await effets.effetsRealistesRates(VIDEO))]).toEqual([effet.id]);
    // Réessayer : l'effet est interdit, le fil le dit, aucune carte.
    await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-k-1" });
    const { reessayerEffetPassage } = await import("@/services/monteur-facecam");
    // Aucune carte : rien à confirmer, et le fil donne le refus seul (pas de « On réessaie… »).
    expect(await reessayerEffetPassage(VIDEO, effet.id)).toEqual({});
    const dernier = (await filMonteur(VIDEO)).at(-1)!;
    expect(dernier.confirmation).toBeUndefined();
    expect(dernier.texte).toBe(REFUS_EFFET);
    expect(await demandes()).toEqual([]);
    expect(h.lancements).toHaveLength(1);
  });

  it("Décor IA appliqué : l'effet n'est pas lancé (il ramènerait le vrai décor sur son passage)", async () => {
    const effet = await effetConfirme();
    const h = creerHiggsfieldSimule();
    const r = await effets.passeEffetsRealistesFacecam({ videoId: VIDEO, travailId: "trav-k-1", effets: [effet], passages: passagesOk(), higgsfield: h, decorApplique: true });
    expect(r[0]).toMatchObject({ statut: "non-lance", raison: "decor-ia" });
    expect(h.lancements).toHaveLength(0);
  });

  it("retouche : un effet ajouté ne refait que la piste montée (ni l'image, ni le son)", async () => {
    const effet = await effetConfirme();
    const avant = (await depots().versions.obtenir(await versionCourante()))!.commande.entrees as Record<string, unknown>;
    const parties = partiesARefaireEffets(avant, retouches[0].entrees!);
    expect([...parties].sort()).toEqual(["effets", "habillage"]);
    expect(effet.id).toBeTruthy();
  });
});
