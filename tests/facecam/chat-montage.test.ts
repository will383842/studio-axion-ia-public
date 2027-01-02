/**
 * D-23 au chat, X-11 et X-20 dans « Votre vidéo », X-03 (plafond retiré). Dépôts en mémoire, moteur simulé, aucun
 * réseau et aucun appel Claude (`fetch` interdit).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MODELE_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import { AVIS_IMAGE_PLATE, AVIS_LOG } from "@/domaine/avant-de-filmer";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
const claude = vi.hoisted(() => ({ appels: 0, reponse: null as unknown, consigne: "" }));
const couverture = vi.hoisted(() => ({ titres: [] as string[] }));
const ouverture = vi.hoisted(() => ({ proposees: 0, choisies: [] as string[] }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("@/services/videos", async (original) => ({ ...(await original<typeof import("@/services/videos")>()), choisirMiniature: async (_v: string, _m: string, titre: string) => void couverture.titres.push(titre) }));
vi.mock("@/services/ouverture-facecam", () => ({
  proposerOuvertures: async () => (ouverture.proposees++, { etat: "pretes", propositions: [{ id: "o1", phrase: "Une phrase essai.", titre: "Un titre" }], choisie: null }),
  choisirOuverture: async (_v: string, id: string) => void ouverture.choisies.push(id),
}));
const conteneur = vi.hoisted(() => ({ cartes: false }));
const extraits = vi.hoisted(() => ({ cherches: 0 }));
vi.mock("@/services/extraits-facecam", () => ({ proposerExtraits: async () => (extraits.cherches++, { etat: "prets", propositions: [{ id: "e1", debut: "Une phrase essai.", raison: "claire" }] }) }));
const images = vi.hoisted(() => ({ cherches: [] as string[], acceptees: [] as { id: string; cle: string; largeur: number; hauteur: number }[] }));
vi.mock("@/services/images-internet", () => ({ PREFIXE_IMAGE: "internet-", imagesAcceptees: async () => images.acceptees, chercherImages: async (_v: string, mots: string) => (images.cherches.push(mots), { etat: "controle", images: [] }) }));
vi.mock("@/services/capacites-conteneurs", async (original) => {
  const reel = await original<typeof import("@/services/capacites-conteneurs")>();
  return { ...reel, capacitesDisponibles: (async (noms, c) => (conteneur.cartes ? noms.map(() => ({ etat: "disponible" as const })) : reel.capacitesDisponibles(noms, c))) as typeof reel.capacitesDisponibles };
});
vi.mock("@/services/depense-claude-video", async (original) => {
  const reel = await original<typeof import("@/services/depense-claude-video")>();
  return {
    ...reel,
    executerRolePourVideo: (async (...a: Parameters<typeof reel.executerRolePourVideo>) => {
      claude.appels++;
      claude.consigne = (a[1] as { consigne: string }).consigne;
      const r = await reel.executerRolePourVideo(...a);
      // Réponse de Claude doublée : les opérations que l'essai veut voir traitées.
      return claude.reponse ? { ...r, ok: true, simule: false, donnees: claude.reponse } : r;
    }) as typeof reel.executerRolePourVideo,
  };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const service = await import("@/services/monteur-facecam");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const { roleMonteurFacecam } = await import("@/moteurs/montage-facecam/monteur/role");
const { lutPourAmbiance } = await import("@/domaine/ambiance-image");
const { lireReglagesMonteur } = await import("@/moteurs/montage-facecam/monteur/appliquer");

const MDP = "essai-chat-montage";
const VIDEO = "v-04";
const ALLUME = "facecam.chat.ordresHabillage";
const MONTANT = /\d[\d,. ]*\s?(€|\$|euros?|centimes?)|[€$]\s?\d/i;

const versions = async () => depots().versions.lister((v) => v.videoId === VIDEO);
let deja = new Set<string>();
const nouvelles = async () => (await versions()).filter((v) => !deja.has(v.id));

async function preparer(o: { maison?: boolean; projetMontage?: Record<string, unknown> } = {}) {
  const c = await construireCommande(VIDEO);
  if (o.maison) c.styles.styleVerrouille!.sousTitres.modeleId = MODELE_FACE_CAMERA_2027;
  const base = { id: "ver-chat", videoId: VIDEO, numero: 90, statut: "prete" as const, choisie: true, commande: c, creeLe: new Date().toISOString(), majLe: new Date().toISOString(), ...(o.projetMontage ? { projetMontage: o.projetMontage } : {}) };
  await depots().versions.enregistrer(base as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: base.id, statut: "prete" });
  deja = new Set((await versions()).map((v) => v.id));
}

const dire = async (texte: string) => (await service.discuterAvecMonteur(VIDEO, texte)).monteur;

beforeAll(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel attendu")));
  await preparerMotDePasse(MDP);
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  claude.appels = 0;
  claude.reponse = null;
  claude.consigne = "";
  couverture.titres = [];
  ouverture.proposees = 0;
  ouverture.choisies = [];
  conteneur.cartes = false;
  extraits.cherches = 0;
  images.cherches = [];
  images.acceptees = [];
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

describe("réglage éteint : la réponse d'aujourd'hui", () => {
  it("« sous-titres plus gros » : le style reste, aucune version", async () => {
    await preparer({ maison: true });
    const r = await dire("sous-titres plus gros");
    expect(r.texte).toContain("reste celui du face caméra");
    expect(await nouvelles()).toEqual([]);
  });
});

describe("réglage allumé : les ordres d'habillage", () => {
  beforeEach(async () => {
    await ecrireParametre(ALLUME, true);
  });

  it("« sous-titres plus gros » : UNE version, la taille rangée dans la vidéo", async () => {
    await preparer({ maison: true });
    const r = await dire("sous-titres plus gros");
    expect(r.texte).toContain("110 %");
    const [v, ...reste] = await nouvelles();
    expect(reste).toEqual([]);
    expect(lireReglagesMonteur(v!.commande.entrees).sousTitres).toEqual({ taillePct: 110 });
    expect(r.travailId).toBeTruthy();
  });

  it("au-delà de la borne : la taille maximale, dite en clair", async () => {
    await preparer({ maison: true });
    expect((await dire("sous-titres à 300 %")).texte).toContain("maximale, 120 %");
  });

  it("sans les sous-titres maison : refus clair, aucune version", async () => {
    await preparer();
    expect((await dire("sous-titres plus gros")).texte).toContain("avec les nouveaux sous-titres");
    expect(await nouvelles()).toEqual([]);
  });

  it.each(["sous-titres en vert", "mets les sous-titres en Arial"])("« %s » : refusé avec les choix", async (texte) => {
    await preparer({ maison: true });
    expect((await dire(texte)).texte).toContain("corail sur le mot dit, ou rester sans couleur");
    expect(await nouvelles()).toEqual([]);
  });

  it("« moins d'animations » : le cran voisin, en une version", async () => {
    await preparer();
    const r = await dire("moins d'animations");
    expect(r.texte).toContain("Animations");
    const [v] = await nouvelles();
    expect(v!.commande.dosageMotion).toEqual({ cran: "sobre", choisiPar: "video" });
  });

  it("les bruitages par le chat : pas encore possible, aucune version", async () => {
    await preparer();
    expect((await dire("coupe les bruitages")).texte).toContain("Pas encore possible");
    expect(await nouvelles()).toEqual([]);
  });

  it("le coût demandé : jamais un montant", async () => {
    await preparer();
    const r = await dire("Combien a coûté cette vidéo ?");
    expect(r.texte).toBe("Le coût est dans le compte rendu de la vidéo.");
    expect(r.texte).not.toMatch(MONTANT);
    expect(await nouvelles()).toEqual([]);
  });
});

describe("« Votre vidéo » : bilan (X-11) et compte rendu (X-20)", () => {
  const projetMontage = { moteur: "montage-facecam", controleFin: { lignes: [{ cle: "duree", etat: "reussi", ratio: "9:16", message: "Durée conforme." }] } };

  it("sans bilan ni réglage : aucun champ de plus", async () => {
    await preparer();
    const vue = (await service.vueVotreVideo(VIDEO))!;
    expect(vue).not.toHaveProperty("bilan");
    expect(vue).not.toHaveProperty("compteRendu");
  });

  it("bilan écrit et compte rendu allumé : les deux champs, sans montant", async () => {
    await preparer({ projetMontage });
    await ecrireParametre("facecam.compteRendu", true);
    const vue = (await service.vueVotreVideo(VIDEO))!;
    expect(vue.bilan).toBeTruthy();
    expect(vue.compteRendu).toBeTruthy();
    expect(JSON.stringify([vue.bilan, vue.compteRendu])).not.toMatch(MONTANT);
  });
});

describe("X-03 : plus de plafond à relever", () => {
  it("ni fonction, ni total, ni plafond dans « Mon monteur »", async () => {
    expect(service).not.toHaveProperty("releverPlafond");
    const vue = await service.vueReglagesMonteur();
    expect(Object.keys(vue).sort()).toEqual(["habitudes", "look"]);
  });
});

const { entreesFacecamVides } = await import("@/domaine/facecam");
const { listerVosMots } = await import("@/services/vos-mots");

const MOTS = "nous préparons votre devis merci beaucoup et à bientôt sur place".split(" ").map((mot, i) => ({ mot, debutSec: i, finSec: i + 0.8 }));

/** Une version avec une prise transcrite et un silence coupé de 4,8 à 5,95 s. */
async function preparerMontage(o: { numero?: number } = {}) {
  await service.deposerJsonGz("essai/mots.json.gz", MOTS);
  await preparer({ maison: true });
  const v = (await depots().versions.obtenir("ver-chat"))!;
  const facecam = { ...entreesFacecamVides(), transcriptionCle: "essai/mots.json.gz", coupes: { auto: [{ id: "s1", type: "silence" as const, debutSec: 4.8, finSec: 5.95 }], retablies: [] } };
  await depots().versions.enregistrer({ ...v, numero: o.numero ?? v.numero, commande: { ...v.commande, entrees: { ...v.commande.entrees, facecam } } });
}

describe("D-24 · réglage éteint", () => {
  it.each(["qu'as-tu coupé ?", "coupes plus serrées", "reviens à la version 3"])("« %s » part chez Claude, comme avant", async (texte) => {
    await preparerMontage();
    await dire(texte);
    expect(claude.appels).toBeGreaterThan(0);
  });
});

describe("D-24 · réglage allumé", () => {
  beforeEach(async () => {
    await ecrireParametre("facecam.chat.ordresMontage", true);
  });

  it.each(["où en est ma vidéo ?", "ma prise est-elle bonne ?", "qu'est-ce qui ne va pas dans l'image ?", "pourquoi mon image est grise ?", "qu'as-tu coupé ?", "combien a coûté cette vidéo ?"])("« %s » : une réponse, aucun appel, aucune version", async (texte) => {
    await preparerMontage();
    const r = await dire(texte);
    expect(r.texte).not.toBe("");
    expect(r.texte).not.toMatch(MONTANT);
    expect(claude.appels).toBe(0);
    expect(await nouvelles()).toEqual([]);
  });

  it("donnée absente : dite absente", async () => {
    await preparerMontage();
    expect((await dire("ma prise est-elle bonne ?")).texte).toBe("Je ne l'ai pas vérifié.");
    expect((await dire("qu'as-tu coupé ?")).texte).toBe("Non mesuré pour cette version.");
  });

  it("« version 9 » : introuvable, rien ne change", async () => {
    await preparerMontage();
    expect((await dire("reviens à la version 9")).texte).toContain("Je ne trouve pas la version 9");
    expect(await nouvelles()).toEqual([]);
    expect(claude.appels).toBe(0);
  });

  it("« reviens à la version 89 » : choisie, aucune version de plus", async () => {
    await preparerMontage();
    const v = (await depots().versions.obtenir("ver-chat"))!;
    await depots().versions.enregistrer({ ...v, id: "ver-89", numero: 89, choisie: false });
    deja.add("ver-89");
    expect((await dire("reviens à la version 89")).texte).toContain("La version 89 redevient la vidéo choisie.");
    expect((await depots().videos.obtenir(VIDEO))!.versionChoisieId).toBe("ver-89");
    expect(await nouvelles()).toEqual([]);
  });

  it("« moins de rythme » : une question, aucune version", async () => {
    await preparerMontage();
    expect((await dire("moins de rythme")).texte).toBe("Les animations, les plans ou les coupes ?");
    expect(await nouvelles()).toEqual([]);
  });

  it("un champ fermé à l'écran est refusé au chat avec la même phrase", async () => {
    await preparerMontage();
    expect((await dire("voix plus nette")).texte).toContain("Pas encore possible");
    expect(await nouvelles()).toEqual([]);
    expect(claude.appels).toBe(0);
  });

  it("« laisse respirer à 0:05 » : une version, les coupes changées", async () => {
    await preparerMontage();
    const r = await dire("laisse respirer à 0:05");
    expect(r.texte).toContain("J'ai remis une respiration.");
    const [v, ...reste] = await nouvelles();
    expect(reste).toEqual([]);
    expect(lireReglagesMonteur(v!.commande.entrees).coupesDemandees.length).toBeGreaterThan(0);
    expect(claude.appels).toBe(0);
  });

  it("version sans plans connus : refus clair, aucune version", async () => {
    await preparerMontage();
    expect((await dire("plan large à 0:02")).texte).toContain("Je ne connais pas les plans de cette version.");
    expect(await nouvelles()).toEqual([]);
  });

  it("« plan large à 0:02 » : une version, le choix rangé, sans Claude", async () => {
    await preparerMontage();
    const v = (await depots().versions.obtenir("ver-chat"))!;
    const plan = { debutSec: 0, finSec: 4.8, priseDebutSec: 0, priseFinSec: 4.8, taille: 115, ouverture: "debut", cadre: { x: 100, y: 100, largeur: 1000, hauteur: 1778 } };
    const coupes = { mode: "libre", texteNonRetrouve: false, liste: [], gardes: [{ debutSec: 0, finSec: 11 }], consignes: [], dureeSourceSec: 11, dureeSortieSec: 11, resume: "", phrasesManquantes: [] };
    await depots().versions.enregistrer({ ...v, projetMontage: { moteur: "montage-facecam", reprise: { version: 1, signature: {}, travaux: {}, coupes, plans: [plan], cartes: [], dureeSec: 11 } } } as never);
    expect((await dire("plan large à 0:02")).texte).toContain("Plan large à cet endroit.");
    const [nouvelle, ...reste] = await nouvelles();
    expect(reste).toEqual([]);
    expect(lireReglagesMonteur(nouvelle!.commande.entrees).plansChoisis).toMatchObject([{ plan: "large" }]);
    expect(claude.appels).toBe(0);
  });

  it("la réponse, puis l'ordre", async () => {
    await preparerMontage();
    const r = await dire("qu'as-tu coupé ? et laisse respirer à 0:05");
    expect(r.texte).toContain("Non mesuré");
    expect(r.texte).toContain("respiration");
    expect(await nouvelles()).toHaveLength(1);
  });
});

describe("X-36 · vos mots par le chat", () => {
  const AJOUT = "ajoute le mot Zorblex à ma liste";
  it("éteint : la demande suit son chemin, la liste reste vide", async () => {
    await preparer();
    await dire(AJOUT);
    expect(await listerVosMots()).toEqual([]);
  });
  it("allumé : ajouté puis retiré, sans Claude ni version", async () => {
    await preparer();
    await ecrireParametre("facecam.vosMots", true);
    expect((await dire(AJOUT)).texte).toBe("Zorblex est dans votre liste. Il servira à partir de la prochaine vidéo.");
    expect((await listerVosMots()).map((m) => m.mot)).toEqual(["Zorblex"]);
    expect((await dire("retire le mot Zorblex de ma liste")).texte).toBe("Zorblex n'est plus dans votre liste.");
    expect(await listerVosMots()).toEqual([]);
    expect(claude.appels).toBe(0);
    expect(await nouvelles()).toEqual([]);
  });
});

describe("X-43 · ce que l'ancien chat savait faire et pas le monteur", () => {
  const DEMANDE = "déplace la carte à 0:20";
  it("éteint : chez Claude", async () => {
    await preparer();
    await dire(DEMANDE);
    expect(claude.appels).toBeGreaterThan(0);
  });
  it("allumé : la phrase, sans appel ni version", async () => {
    await preparer();
    await ecrireParametre("retoucheChat.facecamMonteur", true);
    expect((await dire(DEMANDE)).texte).toContain("Cartes et effets");
    expect(claude.appels).toBe(0);
    expect(await nouvelles()).toEqual([]);
  });
});

describe("X-23 · expliquer en montrant", () => {
  const DEMANDE = "montre ma capture en grand";
  it("éteint : chez Claude", async () => {
    await preparerMontage();
    await dire(DEMANDE);
    expect(claude.appels).toBeGreaterThan(0);
  });
  it("allumé, conteneur de rendu sans la capacité : « Pas encore possible », sans Claude ni version", async () => {
    await preparerMontage();
    await ecrireParametre("facecam.expliquer.ecranEnGrand", true);
    expect((await dire(DEMANDE)).texte).toContain("Pas encore possible");
    expect(claude.appels).toBe(0);
    expect(await nouvelles()).toEqual([]);
  });
});

describe("X-23 · conteneur à jour", () => {
  it("la jauge d'un chiffre dit est posée, en UNE version, sans Claude", async () => {
    await preparerMontage();
    await service.deposerJsonGz("essai/mots.json.gz", MOTS.map((m, i) => (i === 3 ? { ...m, mot: "40 %" } : m)));
    await ecrireParametre("facecam.expliquer.jaugeChiffre", true);
    conteneur.cartes = true;
    const r = await dire("affiche 40 % en jauge, source : mon enquête");
    expect(claude.appels).toBe(0);
    const [v, ...reste] = await nouvelles();
    expect(reste).toEqual([]);
    expect(JSON.stringify(v!.commande.entrees)).toContain("jauge-chiffre");
    expect(r.travailId).toBeTruthy();
  });
});

describe("D-25 · proposer, puis lancer", () => {
  const ALLUME_CONFIRMATION = "facecam.chat.confirmation";
  const proposer = async (texte: string) => (await dire(texte)).proposition!;

  it("éteint : aucune proposition, la version part tout de suite ; « annule » part chez Claude", async () => {
    await preparerMontage();
    await ecrireParametre("facecam.chat.ordresMontage", true);
    const r = await dire("laisse respirer à 0:05");
    expect(r.proposition).toBeUndefined();
    expect(await nouvelles()).toHaveLength(1);
    await dire("annule");
    expect(claude.appels).toBeGreaterThan(0);
  });

  describe("allumé", () => {
    beforeEach(async () => {
      await ecrireParametre(ALLUME_CONFIRMATION, true);
      await ecrireParametre("facecam.chat.ordresMontage", true);
      await ecrireParametre(ALLUME, true);
    });

    it.each([
      ["coupes", "laisse respirer à 0:05"],
      ["habillage", "sous-titres plus gros"],
      ["formats", "fais-moi aussi une version carrée"],
    ])("%s : proposé, rien n'est fabriqué", async (_chemin, texte) => {
      await preparerMontage();
      const p = await proposer(texte);
      expect(p.etat).toBe("prete");
      expect(p.lignes.some((l) => l.sorte === "fait")).toBe(true);
      expect(await nouvelles()).toEqual([]);
      expect((await depots().travaux.lister((t) => t.cibleId === VIDEO && t.statut !== "termine")).length).toBe(0);
    });

    it("deux habillages : chaque réglage sur SA ligne, jamais répété dans le résumé", async () => {
      await preparer({ maison: true });
      const p = await proposer("sous-titres plus gros et plus d'animations");
      expect(p.lignes.map((l) => l.texte)).toEqual(["Sous-titres à 110 %.", expect.stringMatching(/^Animations/)]);
    });

    it("phrase mêlée chez Claude : le réglage n'est pas répété dans le résumé de la consigne", async () => {
      await preparer({ maison: true });
      claude.reponse = repondClaude([{ type: "styleSousTitres", taille: "plus" }, { type: "niveauAnimation", sens: "plus" }], "Sous-titres et animations.");
      const p = await proposer("grossis un peu le texte en bas et remue tout ça");
      expect(p.lignes.map((l) => l.texte)).toEqual(["Sous-titres à 110 %.", expect.stringMatching(/^Animations/)]);
    });

    it("« Lancer » deux fois : une seule version ; `suite` ne part jamais à l'écran", async () => {
      await preparerMontage();
      const p = await proposer("laisse respirer à 0:05");
      const [a, b] = await Promise.all([service.lancerProposition(VIDEO, p.id), service.lancerProposition(VIDEO, p.id)]);
      expect(b).toMatchObject({ travailId: (a as { travailId: string }).travailId, versionId: (a as { versionId: string }).versionId });
      expect(await nouvelles()).toHaveLength(1);
      expect(JSON.stringify(await service.filMonteur(VIDEO))).not.toContain('"suite"');
      expect((await service.filMonteur(VIDEO)).at(-1)!.proposition!.etat).toBe("lancee");
    });

    it("la vidéo a changé : relue, rien de lancé", async () => {
      await preparerMontage();
      const p = await proposer("laisse respirer à 0:05");
      const v = (await depots().versions.obtenir("ver-chat"))!;
      await depots().versions.enregistrer({ ...v, id: "ver-91", numero: 91 });
      await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-91" });
      deja.add("ver-91");
      const r = await service.lancerProposition(VIDEO, p.id);
      expect("relue" in r && r.relue.versionDepart).toBe("ver-91");
      expect((await service.filMonteur(VIDEO)).at(-1)!.texte).toMatch(/^La vidéo a changé, je relis votre demande\./);
      expect(await nouvelles()).toEqual([]);
    });

    it("une ligne retirée : plus rien à lancer ; proposition d'une autre vidéo refusée", async () => {
      await preparerMontage();
      const p = await proposer("laisse respirer à 0:05");
      const q = await service.retirerLigneProposition(VIDEO, p.id, p.lignes[0]!.id);
      expect(q.lignes[0]!.retiree).toBe(true);
      await expect(service.lancerProposition(VIDEO, p.id)).rejects.toThrow("Plus rien à lancer");
      await expect(service.lancerProposition("v-01", p.id)).rejects.toThrow();
    });

    it("« annule » avec une proposition en attente : elle est oubliée, sans appel", async () => {
      await preparerMontage();
      const p = await proposer("laisse respirer à 0:05");
      expect((await dire("annule")).texte).toBe("C'est oublié : rien n'est changé.");
      await expect(service.lancerProposition(VIDEO, p.id)).rejects.toThrow();
      expect(claude.appels).toBe(0);
    });

    it("« annule » pendant une fabrication l'arrête : la vidéo reste prête, la version choisie inchangée", async () => {
      await preparerMontage();
      const p = await proposer("laisse respirer à 0:05");
      const lancee = (await service.lancerProposition(VIDEO, p.id)) as { travailId: string };
      expect((await dire("annule")).texte).toBe("J'arrête. Votre vidéo reste comme elle est.");
      expect((await depots().travaux.obtenir(lancee.travailId))!.statut).toBe("annule");
      const video = (await depots().videos.obtenir(VIDEO))!;
      expect([video.statut, video.versionChoisieId]).toEqual(["prete", "ver-chat"]);
      expect(claude.appels).toBe(0);
    });

    it("« reviens à avant » sur la première version : la raison, rien d'autre", async () => {
      await preparerMontage();
      expect((await dire("reviens à avant")).texte).toContain("première version");
      expect(await nouvelles()).toEqual([]);
    });

    it("1 001 signes : refus clair", async () => {
      await preparerMontage();
      await expect(dire("a".repeat(1001))).rejects.toThrow("1 000 au plus");
    });
  });
});

const repondClaude = (operations: unknown[], resume = "Fait.") => ({ reponse: "C'est noté.", operations, consignes: [{ consigneId: "fil", comprise: true, resume, operations: operations.map((_, i) => i) }] });
const CHAUD = { type: "couleurs", reglage: "couleurs", cran: "juste", teinte: "plus-chaud" };
const styleCourant = async () => (await import("@/services/style-facecam")).lireStyleCourant();
const derniereVersion = async () => (await nouvelles()).sort((a, b) => a.numero - b.numero).at(-1)!;

describe("D-25 · relecture : titre de couverture, questions, actions", () => {
  beforeEach(async () => {
    await ecrireParametre("facecam.chat.confirmation", true);
    await ecrireParametre("facecam.chat.ordresMontage", true);
  });

  const avecTitre = async () => {
    await preparerMontage();
    await depots().videos.modifier(VIDEO, { miniatureChoisieId: "mini-essai" });
    await depots().miniatures.enregistrer({ id: "mini-essai", videoId: VIDEO, titre: "Ancien", incrustee: true, creeLe: new Date().toISOString(), majLe: new Date().toISOString() } as never);
    claude.reponse = repondClaude([{ type: "changerTitreCouverture", texte: "Nouveau titre" }, CHAUD]);
    return (await dire("change le titre de couverture et rends l'image plus chaude")).proposition!;
  };

  it("proposé : le titre ne change qu'au « Lancer »", async () => {
    const p = await avecTitre();
    expect(couverture.titres).toEqual([]);
    expect(p.lignes.map((l) => l.texte)).toContain("Titre de la couverture : « Nouveau titre ».");
    const r = await service.lancerProposition(VIDEO, p.id);
    expect(couverture.titres).toEqual(["Nouveau titre"]);
    expect("couverture" in r && r.couverture).toContain("couverture affiche");
  });

  it("la ligne du titre retirée : la version part, la couverture reste", async () => {
    const p = await avecTitre();
    await service.retirerLigneProposition(VIDEO, p.id, p.lignes.find((l) => l.texte.startsWith("Titre"))!.id);
    await service.lancerProposition(VIDEO, p.id);
    expect(await nouvelles()).toHaveLength(1);
    expect(couverture.titres).toEqual([]);
  });

  it("une question et un ordre : la réponse est dans le texte, pas sous « Je ne peux pas »", async () => {
    await preparerMontage();
    const r = await dire("où en est ma vidéo ? et laisse respirer à 0:05");
    expect(r.texte).toContain("Aucun calcul en cours.");
    expect(r.texte).toContain("Voici ce que j'ai compris.");
    expect(r.proposition!.lignes.filter((l) => l.sorte === "impossible")).toEqual([]);
  });

  it("les trois actions serveur : retirer, lancer, oublier", async () => {
    const actions = await import("@/app/(studio)/videos/actions-proposition");
    await preparerMontage();
    const p = (await dire("laisse respirer à 0:05")).proposition!;
    expect((await actions.oublierPropositionAction(VIDEO, p.id)).ok).toBe(true);
    expect((await actions.lancerPropositionAction(VIDEO, p.id)).ok).toBe(false);
    const q = (await dire("laisse respirer à 0:05")).proposition!;
    expect((await actions.retirerLigneAction(VIDEO, q.id, q.lignes[0]!.id)).ok).toBe(true);
    expect((await actions.lancerPropositionAction(VIDEO, q.id)).ok).toBe(false);
    expect(await nouvelles()).toEqual([]);
    const s = (await dire("laisse respirer à 0:05")).proposition!;
    expect((await actions.lancerPropositionAction(VIDEO, s.id)).ok).toBe(true);
    expect(await nouvelles()).toHaveLength(1);
  });
});

describe("D-23 · « Annuler », place, « pour toutes mes vidéos », phrases mêlées", () => {
  beforeEach(async () => {
    await ecrireParametre(ALLUME, true);
    await ecrireParametre("facecam.sousTitresMaison", true);
  });

  it("« Annuler » rend la taille d'avant", async () => {
    await preparer({ maison: true });
    const r = await dire("sous-titres plus gros");
    await service.annulerConsigneMonteur(VIDEO, r.resumes![0]!.consigneId);
    expect(lireReglagesMonteur((await derniereVersion()).commande.entrees).sousTitres).toBeUndefined();
  });

  it("« Annuler » rend le niveau d'animations d'avant", async () => {
    await preparer();
    const avant = (await depots().versions.obtenir("ver-chat"))!.commande.dosageMotion?.cran ?? "equilibre";
    const r = await dire("moins d'animations");
    await service.annulerConsigneMonteur(VIDEO, r.resumes![0]!.consigneId);
    expect((await derniereVersion()).commande.dosageMotion?.cran).toBe(avant);
    expect((await depots().videos.obtenir(VIDEO))!.styles.dosageMotion).toBe(avant);
  });

  it("« sous-titres plus haut » : la place change, en une version", async () => {
    await preparer({ maison: true });
    expect((await dire("sous-titres plus haut")).texte).toContain("Sous-titres :");
    expect((await derniereVersion()).commande.styles.styleVerrouille!.sousTitres.position).toBe("milieu");
  });

  it("« pour toutes mes vidéos » : demandé d'abord, écrit au seul « oui, pour toutes »", async () => {
    await preparer();
    const avant = await styleCourant();
    const r = await dire("moins d'animations pour toutes mes vidéos");
    expect(r.texte).toContain("oui, pour toutes");
    expect((await styleCourant()).numero).toBe(avant.numero);
    expect(JSON.stringify(await service.filMonteur(VIDEO))).not.toContain("aGarder");
    await dire("oui, pour toutes");
    expect((await styleCourant()).animation.niveauParDefaut).toBe("sobre");
    expect(claude.appels).toBe(0);
  });

  it("un « oui » tardif n'écrit rien", async () => {
    await preparer();
    const avant = await styleCourant();
    await dire("moins d'animations pour toutes mes vidéos");
    await dire("combien a coûté cette vidéo");
    await dire("oui, pour toutes");
    expect((await styleCourant()).numero).toBe(avant.numero);
  });

  it("phrase mêlée : Claude reçoit l'habillage dans sa consigne, et il est appliqué", async () => {
    await preparer({ maison: true });
    claude.reponse = repondClaude([{ type: "styleSousTitres", taille: "plus" }, CHAUD]);
    await dire("grossis un peu le texte en bas et réchauffe l'image");
    expect(claude.consigne).toContain("styleSousTitres");
    const v = await derniereVersion();
    expect(lireReglagesMonteur(v.commande.entrees).sousTitres).toEqual({ taillePct: 110 });
    expect(lireReglagesMonteur(v.commande.entrees).teinte).toBe("plus-chaud");
  });

  it("éteint : la consigne de Claude n'a rien de plus, et l'habillage n'est pas lu", async () => {
    await ecrireParametre(ALLUME, false);
    await preparer({ maison: true });
    claude.reponse = repondClaude([{ type: "styleSousTitres", taille: "plus" }]);
    await dire("grossis un peu le texte en bas");
    expect(claude.consigne).toBe(roleMonteurFacecam.consigne);
    expect(await nouvelles()).toEqual([]);
  });
});

describe("X-33 et X-34 au chat", () => {
  it("éteint : la demande part chez Claude, comme avant", async () => {
    for (const texte of ["commence par une phrase forte", "retiens ça pour la suite", "oublie cette règle", "efface ma prise", "oui, retiens"]) {
      claude.appels = 0;
      await preparer();
      await dire(texte);
      expect(claude.appels, texte).toBeGreaterThan(0);
    }
    expect(ouverture.proposees).toBe(0);
  });

  it("ouverture allumée : proposer et garder son début, sans version", async () => {
    await ecrireParametre("facecam.ouvertureForte", true);
    await preparer();
    expect((await dire("commence par une phrase forte")).texte).toContain("« Une phrase essai. »");
    expect((await dire("remets mon début")).texte).toBe("Votre début est gardé.");
    expect([ouverture.proposees, ouverture.choisies, claude.appels]).toEqual([1, ["origine"], 0]);
    expect(await nouvelles()).toEqual([]);
  });

  it("montage allumé, ouverture et style éteints : « Pas encore possible. », sans appel", async () => {
    await ecrireParametre("facecam.chat.ordresMontage", true);
    await preparer();
    expect((await dire("commence par une phrase forte")).texte).toBe("Pas encore possible.");
    expect((await dire("retiens ça pour la suite")).texte).toBe("Pas encore possible.");
    expect(claude.appels).toBe(0);
  });

  it("« retiens ça » n'écrit rien ; « oui, retiens » garde la demande ; « oublie » la retire", async () => {
    await ecrireParametre("facecam.styleApprend", true);
    await preparer();
    claude.reponse = repondClaude([CHAUD]);
    await dire("rends toujours l'image plus chaleureuse");
    expect((await dire("retiens ça pour la suite")).texte).toContain("oui, retiens");
    expect(await service.listerHabitudes()).toEqual([]);
    await dire("oui, retiens");
    expect((await service.listerHabitudes()).map((h) => h.texte)).toEqual(["rends toujours l'image plus chaleureuse"]);
    expect((await dire("oublie cette règle")).texte).toContain("Je ne retiens plus");
    expect(await service.listerHabitudes()).toEqual([]);
  });
});

describe("X-18b · la prise, au chat", () => {
  const etatPrise = async () => lireParametre<{ statut: string } | null>(`gardePriseFacecam.${VIDEO}`, null);

  it("durée réglée : la carte est demandée ou la prise gardée, rien n'est effacé, aucun appel", async () => {
    await ecrireParametre("facecam.gardeJours.prises", 30);
    await ecrireParametre("facecam.gardeJours.mode", "reel");
    await preparer();
    expect((await dire("efface ma prise")).texte).toContain("Oui, effacer");
    expect((await etatPrise())?.statut).toBe("demandee");
    expect((await dire("garde ma prise")).texte).toBe("La prise est gardée.");
    expect((await etatPrise())?.statut).toBe("gardee");
    expect(claude.appels).toBe(0);
  });
});

describe("D-24 · couleurs et avant / après", () => {
  beforeEach(async () => {
    await ecrireParametre("facecam.chat.ordresMontage", true);
    await ecrireParametre("facecam.ecranUnique", true);
    conteneur.cartes = true;
    const { ecrireStyle, lireStyleCourant } = await import("@/services/style-facecam");
    const s = await lireStyleCourant();
    await ecrireStyle({ ...s, visage: { ...s.visage, retoucheActive: true }, couleurs: { ...s.couleurs, lutId: lutPourAmbiance("aucune") } }, s.numero);
  });

  it("« couleurs d'extérieur » : la couleur change, avec « avant / après »", async () => {
    await preparerMontage();
    const r = await dire("couleurs d'extérieur");
    expect(r.texte).toContain("Couleurs : extérieur.");
    expect(r.texte).toContain("avant / après");
    expect(await nouvelles()).toHaveLength(1);
  });

  it("sans planche possible : la phrase n'est pas dite", async () => {
    await preparerMontage();
    conteneur.cartes = false;
    expect((await dire("couleurs d'extérieur")).texte).not.toContain("avant / après");
  });
});

/* ---------------------------------------------------------------- D-24c, X-38, X-25b, X-33b : au chat */
const versionDe = async () => (await nouvelles())[0]!;

describe("secondes parties · réglages éteints : chaque demande part comme avant", () => {
  it.each(["relis la vidéo", "aucun logo", "alerte-moi à 20 centimes", "propose-moi des extraits", "propose-moi une image de bureau"])("« %s » : Claude, comme avant", async (texte) => {
    await preparerMontage();
    await dire(texte);
    expect(claude.appels).toBeGreaterThan(0);
    expect(extraits.cherches).toBe(0);
    expect(images.cherches).toEqual([]);
  });
});

describe("D-24c · « relis », logos, seuil, avant / après", () => {
  beforeEach(async () => {
    await ecrireParametre("facecam.chat.ordresMontage", true);
    for (const cle of ["facecam.relectureDeuxPasses", "logosOutils.actif", "facecam.coutNonBloquant"]) await ecrireParametre(cle, true);
  });

  it("« relis la vidéo » : UNE version marquée ; la demande suivante n'est plus marquée", async () => {
    await preparerMontage();
    expect((await dire("relis la vidéo")).texte).toContain("aucune image ne part");
    const v = await versionDe();
    expect(v.commande.entrees?.facecamRelecture).toMatchObject({ demandee: true });
    await ecrireParametre(ALLUME, true);
    await dire("moins d'animations");
    const apres = (await nouvelles()).filter((x) => x.id !== v.id);
    expect(apres).toHaveLength(1);
    expect((apres[0]!.commande.entrees?.facecamRelecture as { demandee?: boolean } | undefined)?.demandee).toBeUndefined();
    expect(claude.appels).toBe(0);
  });

  it("version déjà relue : aucune version", async () => {
    await preparerMontage();
    const v = (await depots().versions.obtenir("ver-chat"))!;
    await depots().versions.enregistrer({ ...v, projetMontage: { relecture: { passes: 2, corriges: 2 } } } as never);
    expect((await dire("relis la vidéo")).texte).toBe("Cette version est déjà relue : 2 défauts corrigés.");
    expect(await nouvelles()).toEqual([]);
  });

  it("« aucun logo », confirmation allumée : proposé, puis « Lancer »", async () => {
    await ecrireParametre("facecam.chat.confirmation", true);
    await preparerMontage();
    const r = await dire("aucun logo");
    expect(await nouvelles()).toEqual([]);
    await service.lancerProposition(VIDEO, r.proposition!.id);
    expect((await versionDe()).commande.entrees?.facecamLogos).toMatchObject({ choix: "aucun" });
    expect(claude.appels).toBe(0);
  });

  it("le seuil est noté sans montant, sans version", async () => {
    await preparerMontage();
    const r = await dire("alerte-moi à 20 centimes");
    expect(r.texte).not.toMatch(MONTANT);
    expect(await lireParametre("facecam.seuilAlerteCentimes", 0)).toBe(20);
    expect(await nouvelles()).toEqual([]);
  });

  it("« enlève le logo de Notion » : rien n'est fait, les deux choix sont dits", async () => {
    await preparerMontage();
    expect((await dire("enlève le logo de Notion")).texte).toContain("aucun logo");
    expect(await nouvelles()).toEqual([]);
  });
});

describe("X-38 et X-25b au chat", () => {
  it("les extraits sont cherchés, aucune vidéo n'est créée", async () => {
    await ecrireParametre("facecam.extraitsCourts", true);
    await preparerMontage();
    const avant = (await depots().videos.lister()).length;
    expect((await dire("propose-moi des extraits")).texte).toContain("Rien n'est créé");
    expect((await dire("enlève cet extrait")).texte).toContain("Pas encore possible par message");
    expect(extraits.cherches).toBe(1);
    expect((await depots().videos.lister()).length).toBe(avant);
    expect(claude.appels).toBe(0);
  });

  it("une image n'est cherchée qu'avec les mots dits ; « une autre » les reprend", async () => {
    await ecrireParametre("facecam.imagesInternet", true);
    await preparerMontage();
    expect((await dire("propose-moi une image ici")).texte).toContain("Une image de quoi");
    expect(images.cherches).toEqual([]);
    expect((await dire("propose-moi une image de bureau")).texte).toContain("sans votre oui");
    await dire("une autre");
    expect(images.cherches).toEqual(["bureau", "bureau"]);
    expect(await nouvelles()).toEqual([]);
  });

  it("l'image acceptée entre à l'instant dit, jamais sans son oui", async () => {
    conteneur.cartes = true;
    await ecrireParametre("facecam.imagesInternet", true);
    await preparerMontage();
    expect((await service.poserImageAcceptee(VIDEO, "x", 2)).phrase).toBe("Pas encore possible.");
    images.acceptees = [{ id: "internet-x", cle: "essai/x.jpg", largeur: 1200, hauteur: 800 }];
    expect((await service.poserImageAcceptee(VIDEO, "x")).phrase).toContain("Où la mettre");
    expect(await nouvelles()).toEqual([]);
    await service.poserImageAcceptee(VIDEO, "x", 2);
    expect(JSON.stringify((await versionDe()).commande.entrees?.facecam)).toContain('"captureId":"internet-x"');
  });
});

describe("X-33b · « mets cette phrase au début »", () => {
  it.each([
    [false, "je garde l'ordre de votre prise"],
    [true, "Commencer plus fort"],
  ])("ouverture forte %s", async (allumee, attendu) => {
    await ecrireParametre("retoucheChat.facecamMonteur", true);
    await ecrireParametre("facecam.ouvertureForte", allumee);
    await preparerMontage();
    expect((await dire("mets cette phrase au début")).texte).toContain(attendu);
  });
});

describe("D-24 · cadence au chat comme à l'écran", () => {
  beforeEach(async () => {
    await ecrireParametre("facecam.chat.ordresMontage", true);
  });

  it("champ fermé : la phrase de l'écran, aucune version, aucun appel", async () => {
    await preparerMontage();
    expect((await dire("lumière stable")).texte).toContain("Lumière stable : Pas encore possible.");
    expect(await nouvelles()).toEqual([]);
    expect(claude.appels).toBe(0);
  });
});

describe("X-20, étape 6 · un élément non fait n'est dit qu'une fois", () => {
  const projetMontage = { moteur: "montage-facecam", controleFin: { lignes: [{ cle: "effets", etat: "a-verifier", ratio: "9:16", message: "1 élément non fait : le titre." }] } };
  const dits = async () => JSON.stringify((await service.vueVotreVideo(VIDEO))!.bilan);

  it("compte rendu allumé : le bilan ne le redit pas ; éteint : comme avant", async () => {
    await preparer({ projetMontage });
    expect(await dits()).toContain("1 élément non fait");
    await ecrireParametre("facecam.compteRendu", true);
    expect(await dits()).not.toContain("1 élément non fait");
  });
});

describe("X-37 · les ordres de l'animation témoin", () => {
  it("chat des ordres éteint : la phrase suit son chemin d'avant, aucun témoin", async () => {
    await preparer();
    const r = await dire("montre-moi une animation d'abord");
    expect(r.texte).not.toContain("Pas encore possible.");
    expect((await versions()).filter((v) => v.statut === "maquette")).toEqual([]);
  });

  it("chat allumé, témoin éteint : la phrase suit son chemin habituel", async () => {
    await preparer();
    const habituel = (await dire("montre-moi une animation d'abord")).texte;
    const appels = claude.appels;
    reinitialiserDepots();
    await auth.seConnecter(MDP, false);
    claude.appels = 0;
    await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
    await ecrireParametre("facecam.chat.ordresMontage", true);
    await preparer();
    const r = await dire("montre-moi une animation d'abord");
    expect(r.texte).not.toBe("Pas encore possible.");
    expect([r.texte, claude.appels]).toEqual([habituel, appels]);
    expect((await versions()).filter((v) => v.statut === "maquette")).toEqual([]);
  });
});

describe("B-11b · la fiche de la vidéo dit vrai sur un passage décalé ou coupé à la main", () => {
  const decale = { id: "choix-s1", coupeId: "s1", debutSec: 5, finSec: 5.8, exacte: true };
  async function avecChoix(demandes: object[]) {
    await preparerMontage();
    const v = (await depots().versions.obtenir("ver-chat"))!;
    const facecam = v.commande!.entrees.facecam as ReturnType<typeof entreesFacecamVides>;
    await depots().versions.enregistrer({ ...v, commande: { ...v.commande!, entrees: { ...v.commande!.entrees, facecam: { ...facecam, coupes: { ...facecam.coupes, retablies: ["s1"] } }, facecamMonteur: { coupesDemandees: demandes } } } });
  }

  it("une demande exacte tient lieu du passage : il n'est pas « rétabli »", async () => {
    await avecChoix([decale]);
    expect((await service.vueVotreVideo(VIDEO))!.coupes.map((c) => c.retablie)).toEqual([false]);
  });

  it("sans demande exacte : rétabli, comme avant", async () => {
    await avecChoix([]);
    expect((await service.vueVotreVideo(VIDEO))!.coupes.map((c) => c.retablie)).toEqual([true]);
  });

  it("« Rétablir » retire la demande à la main", async () => {
    await avecChoix([decale]);
    await service.basculerCoupe(VIDEO, "s1", true);
    const [v] = await nouvelles();
    expect(lireReglagesMonteur(v!.commande.entrees).coupesDemandees).toEqual([]);
    expect((v!.commande.entrees.facecam as ReturnType<typeof entreesFacecamVides>).coupes.retablies).toEqual(["s1"]);
  });
});

describe("D-24 · « Pourquoi mon image est grise ? » lit l'avis de la prise (C-10)", () => {
  async function avecAvis(avis: string, cle = "prise/essai.mov") {
    await ecrireParametre("facecam.chat.ordresMontage", true);
    await preparerMontage();
    const v = (await depots().versions.obtenir("ver-chat"))!;
    await depots().versions.enregistrer({ ...v, commande: { ...v.commande!, prises: [{ cle: "prise/essai.mov" }] as never } });
    await depots().versions.enregistrer({ ...v, id: "ver-reception", numero: 1, choisie: false, commande: { ...v.commande!, prises: [{ cle }] as never } });
    deja.add("ver-reception");
    await depots().travaux.enregistrer({ id: "t-reception", type: "fabrication", cibleId: VIDEO, versionId: "ver-reception", statut: "termine", etapes: [], parametres: { avisEnvoi: avis }, creeLe: new Date().toISOString(), modifieLe: new Date().toISOString() } as never);
  }
  const grise = async () => (await dire("pourquoi mon image est grise ?")).texte;

  it.each([AVIS_LOG, AVIS_IMAGE_PLATE])("avis allumé : l'avis est redit", async (avis) => {
    await ecrireParametre("facecam.avisLog", true);
    await avecAvis(avis);
    expect(await grise()).toBe(avis);
  });

  it("éteint, ou avis d'une autre prise : comme avant", async () => {
    await avecAvis(AVIS_LOG);
    expect(await grise()).toBe("Je ne sais pas le dire pour cette prise.");
    await ecrireParametre("facecam.avisLog", true);
    await avecAvis(AVIS_LOG, "prise/remplacee.mov");
    expect(await grise()).toBe("Je ne sais pas le dire pour cette prise.");
  });
});
