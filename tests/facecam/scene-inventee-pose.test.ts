/** D-16c, étapes 5 et 6 : le « oui », le retrait, et le chat. */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";
import { MOTS, REPONSE, VIDEO } from "./aide-scene";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
const faux = vi.hoisted(() => ({ depot: false, appels: 0, effaces: [] as string[] }));
vi.mock("@/services/depense-claude-video", async (original) => ({
  ...(await original<typeof import("@/services/depense-claude-video")>()),
  executerRolePourVideo: async () => (faux.appels++, { ok: true, donnees: REPONSE, coutUsd: 0.05, modele: "claude-inconnu" }),
}));
vi.mock("@/fournisseurs/rendu/attente", () => ({ executerRendu: async () => ({ statut: "termine" }) }));
vi.mock("@/services/capacites-conteneurs", async (original) => ({
  ...(await original<typeof import("@/services/capacites-conteneurs")>()),
  capacitesDisponibles: async (noms: string[]) => noms.map((nom) => ({ nom, etat: "disponible" })),
}));
vi.mock("@/services/_commun", async (original) => {
  const reel = await original<typeof import("@/services/_commun")>();
  const stockage = { urlLecture: async () => "https://essai.invalid/l", supprimer: async (c: string) => void faux.effaces.push(c) };
  return { ...reel, fournisseur: (async (type: string) => { const f = await reel.fournisseur(type as never); // L'adresse de dépôt n'est donnée qu'à la scène : la préparation écrit en mémoire.
    return type === "stockage" ? Object.assign(Object.create(f), stockage, faux.depot ? { urlDepotDuree: async (c: string) => `https://essai.invalid/deposer/${c}` } : {}) : f; }) as typeof reel.fournisseur };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const monteur = await import("@/services/monteur-facecam");
const { ecrireParametre } = await import("@/services/_commun");
const { entreesFacecamVides } = await import("@/domaine/facecam");
const { depuisElements, recaler, lireBlocAnimation } = await import("@/domaine/facecam-animation");
const { appliquerRetouches, lireRetouches } = await import("@/moteurs/montage-facecam/animation-retouches");
const { sceneAcceptee, MODELE_SCENE } = await import("@/domaine/scene-inventee");
const { VERSION_REPRISE } = await import("@/moteurs/montage-facecam/retouche");
const service = await import("@/services/scene-inventee-facecam");

const MDP = "essai-pose-scene";
/** `remplacee` : une animation sur le passage que la scène prendra. */
const bloc = (remplacee = false) =>
  depuisElements(remplacee ? [{ id: "BadgeCompteur", debut: 2.5, fin: 4.4, motIndex: 5, mots: ["ESSAI"], nombre: 3 }] : [{ id: "BadgeCompteur", debut: 7.5, fin: 8.4, motIndex: 15, mots: ["ESSAI"], nombre: 3 }], MOTS, { moteur: "plaquettes-v4", niveau: "dynamique", numeroStyle: 0 });
let dernierBloc = bloc();

let deja = new Set<string>();
const nouvelles = async () => (await depots().versions.lister((v) => v.videoId === VIDEO)).filter((v) => !deja.has(v.id)).sort((a, b) => a.numero - b.numero);
const retouchesDe = async () => lireRetouches((await nouvelles()).at(-1)!.commande.entrees);
const jouer = async () => appliquerRetouches({ bloc: dernierBloc, reserve: [], retouches: await retouchesDe(), mots: MOTS }).bloc;
const dire = async (texte: string) => (await monteur.discuterAvecMonteur(VIDEO, texte)).monteur;
/** La version fabriquée devient la choisie, avec le bloc qu'elle a joué. */
const choisir = async () => {
  const v = (await nouvelles()).at(-1)!;
  const animation = { bloc: await jouer(), rejouees: (await retouchesDe()).length };
  const reprise = { version: VERSION_REPRISE, travaux: {}, sauts: [], signature: {}, dureeSec: 9, cartes: [], animation };
  await depots().versions.enregistrer({ ...v, statut: "prete", projetMontage: { moteur: "montage-facecam", reprise } } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: v.id, statut: "prete" });
};

async function preparer(remplacee = false) {
  faux.depot = false;
  await preparer0(remplacee);
  faux.depot = true;
}
async function preparer0(remplacee = false) {
  dernierBloc = bloc(remplacee);
  await monteur.deposerJsonGz("essai/mots.json.gz", MOTS);
  const commande = await construireCommande(VIDEO);
  commande.entrees = { ...commande.entrees, facecam: { ...entreesFacecamVides(), transcriptionCle: "essai/mots.json.gz" } };
  const reprise = { version: VERSION_REPRISE, travaux: {}, sauts: [], signature: {}, dureeSec: 9, cartes: [], animation: { bloc: dernierBloc } };
  await depots().versions.enregistrer({ id: "ver-anim", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande, creeLe: new Date().toISOString(), majLe: new Date().toISOString(), projetMontage: { moteur: "montage-facecam", reprise } } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-anim", statut: "prete" });
  deja = new Set((await depots().versions.lister((v) => v.videoId === VIDEO)).map((v) => v.id));
}

beforeAll(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel attendu")));
  await preparerMotDePasse(MDP);
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  faux.appels = 0;
  faux.effaces = [];
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
  for (const r of ["facecam.animation.sceneOriginale", "facecam.animation.etape", "facecam.renduSurPiste", "facecam.chat.ordresHabillage"]) await ecrireParametre(r, true);
});

describe("D-16c · le « oui »", () => {
  it("sans réponse : aucune version", async () => {
    await preparer();
    await service.proposerScene(VIDEO);
    expect(await nouvelles()).toEqual([]);
  });

  it("deux « oui » ensemble : une version, qui porte la scène acceptée ; aucun appel de plus", async () => {
    await preparer();
    const vue = await service.proposerScene(VIDEO);
    await Promise.all([service.repondreScene(VIDEO, vue.id!, "oui"), service.repondreScene(VIDEO, vue.id!, "oui")]);
    expect(await nouvelles()).toHaveLength(1);
    const scenes = (await jouer()).plaquettes.filter((p) => p.modele === MODELE_SCENE);
    expect(scenes).toHaveLength(1);
    expect(sceneAcceptee(scenes[0]!.contenu)).not.toBeNull();
    expect(faux.appels).toBe(1);
    expect(await service.sceneDeLaVideo(VIDEO)).toMatchObject({ etat: "posee", id: vue.id });
  });

  it("vidéo retouchée entre-temps : « périmée », rien ne part", async () => {
    await preparer();
    const vue = await service.proposerScene(VIDEO);
    const v = (await depots().versions.obtenir("ver-anim"))!;
    await depots().versions.enregistrer({ ...v, id: "ver-apres", numero: 91 });
    await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-apres" });
    deja.add("ver-apres");
    expect((await service.repondreScene(VIDEO, vue.id!, "oui")).vue.etat).toBe("perimee");
    expect(await nouvelles()).toEqual([]);
  });

  it("scène changée après les images : refusée", async () => {
    await preparer();
    const vue = await service.proposerScene(VIDEO);
    const video = (await depots().videos.obtenir(VIDEO))!;
    const range = structuredClone((video.entrees as { facecamScene: { plaquette: { contenu: { scene: { pieces: { depuis: string }[] } } } } }).facecamScene);
    range.plaquette.contenu.scene.pieces[0]!.depuis = "bas";
    await depots().videos.modifier(VIDEO, { entrees: { ...video.entrees, facecamScene: range } });
    expect((await service.repondreScene(VIDEO, vue.id!, "oui")).vue.etat).toBe("perimee");
    expect(await nouvelles()).toEqual([]);
  });

  it("« non » : refusée, les images effacées, aucune version", async () => {
    await preparer();
    const vue = await service.proposerScene(VIDEO);
    expect((await service.repondreScene(VIDEO, vue.id!, "non")).vue.etat).toBe("refusee");
    expect(faux.effaces).toHaveLength(3);
    expect(await nouvelles()).toEqual([]);
  });

  it("une scène posée : pas de deuxième, zéro appel ; « Enlever la scène » remet l'animation remplacée", async () => {
    await preparer(true);
    const vue = await service.proposerScene(VIDEO);
    expect(vue.remplace).toBe(true);
    await service.repondreScene(VIDEO, vue.id!, "oui");
    expect((await jouer()).plaquettes.map((p) => p.modele)).toEqual([MODELE_SCENE]);
    await choisir();
    await expect(service.proposerScene(VIDEO)).rejects.toThrow("Une seule par vidéo");
    expect(faux.appels).toBe(1);
    await service.repondreScene(VIDEO, vue.id!, "non");
    expect((await jouer()).plaquettes.map((p) => p.modele)).toEqual(["BadgeCompteur"]);
  });

  it("confirmation allumée : rien ne part avant « Lancer », la carte reste en attente", async () => {
    await ecrireParametre("facecam.chat.confirmation", true);
    await preparer();
    const vue = await service.proposerScene(VIDEO);
    const r = await service.repondreScene(VIDEO, vue.id!, "oui");
    expect(r.phrase).toContain("Lancer");
    expect(r.vue.etat).toBe("en-attente");
    expect(await nouvelles()).toEqual([]);
    const proposition = (await monteur.filMonteur(VIDEO)).at(-1)!.proposition!;
    await monteur.lancerProposition(VIDEO, proposition.id);
    expect((await jouer()).plaquettes.filter((p) => p.modele === MODELE_SCENE)).toHaveLength(1);
  });

  it("confirmation allumée : « oui », puis « non » : « Lancer » est refusé, aucune version", async () => {
    await ecrireParametre("facecam.chat.confirmation", true);
    await preparer();
    const vue = await service.proposerScene(VIDEO);
    await service.repondreScene(VIDEO, vue.id!, "oui");
    const proposition = (await monteur.filMonteur(VIDEO)).at(-1)!.proposition!;
    expect((await service.repondreScene(VIDEO, vue.id!, "non")).vue.etat).toBe("refusee");
    await expect(monteur.lancerProposition(VIDEO, proposition.id)).rejects.toThrow("n'attend plus");
    expect((await monteur.filMonteur(VIDEO)).at(-1)!.proposition!.etat).toBe("perimee");
    expect(await nouvelles()).toEqual([]);
  });

  it("« oui » puis coupe avant la scène : une seule scène, sur ses mots", async () => {
    await preparer();
    const vue = await service.proposerScene(VIDEO);
    await service.repondreScene(VIDEO, vue.id!, "oui");
    const pose = await jouer();
    // La chaîne : les retouches déjà jouées ne le sont plus (`rejouees`), puis le bloc suit ses mots.
    const montes = MOTS.map((m) => ({ ...m, priseSec: m.debutSec }));
    const apres = montes.slice(1).map((m) => ({ ...m, debutSec: m.debutSec - 0.5, finSec: m.finSec - 0.5 }));
    const recale = recaler(lireBlocAnimation(pose)!, montes, apres).bloc;
    const fin = appliquerRetouches({ bloc: recale, reserve: [], retouches: [], mots: apres }).bloc;
    expect(fin.plaquettes.filter((p) => p.modele === MODELE_SCENE).map((p) => p.motDebut)).toEqual([1]);
  });
});

describe("D-16c · au chat", () => {
  it("« invente-moi une scène » : le bouton est indiqué, zéro appel, aucune version", async () => {
    await preparer();
    expect((await dire("invente-moi une scène")).texte).toContain("« Inventer une scène »");
    expect(faux.appels).toBe(0);
    expect(await nouvelles()).toEqual([]);
  });

  it("« enlève la scène » : une version sans elle", async () => {
    await preparer(true);
    const vue = await service.proposerScene(VIDEO);
    await service.repondreScene(VIDEO, vue.id!, "oui");
    await choisir();
    deja = new Set((await depots().versions.lister((v) => v.videoId === VIDEO)).map((v) => v.id));
    expect((await dire("enlève la scène")).texte).toContain("scène");
    expect((await jouer()).plaquettes.map((p) => p.modele)).toEqual(["BadgeCompteur"]);
  });

  it("aucune scène : « enlève la scène » le dit ; réglage éteint : la phrase suit son chemin", async () => {
    await preparer();
    expect((await dire("enlève la scène")).texte).toContain("Il n'y a pas de scène inventée");
    await ecrireParametre("facecam.animation.sceneOriginale", false);
    expect((await dire("invente-moi une scène")).texte).not.toContain("« Inventer une scène »");
  });
});

describe("D-16c · la fabrication ne cherche jamais", () => {
  it("ni la chaîne, ni les animations, ni la fabrication ne connaissent la recherche", () => {
    for (const f of ["src/moteurs/montage-facecam/chaine.ts", "src/moteurs/montage-facecam/animation.ts", "src/services/fabrication.ts", "src/services/animation-facecam.ts"])
      expect(readFileSync(f, "utf8"), f).not.toMatch(/scene-inventee-facecam|scene-inventee-choix|proposerScene|roleScene/);
  });
});
