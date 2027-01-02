/**
 * D-23 au chat, X-11 et X-20 dans « Votre vidéo », X-03 (plafond retiré). Dépôts en mémoire, moteur simulé, aucun
 * réseau et aucun appel Claude (`fetch` interdit).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MODELE_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const service = await import("@/services/monteur-facecam");
const { ecrireParametre } = await import("@/services/_commun");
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
