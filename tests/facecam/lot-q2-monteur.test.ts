/** LOT-Q2 · coupes et plans chez Claude, animations et bruitages, remarques. Dépôts en mémoire, Claude doublé, `fetch` interdit. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
const claude = vi.hoisted(() => ({ appels: 0, consigne: "", variable: "", options: [] as unknown[], reponse: null as null | ((variable: string) => unknown) }));
vi.mock("@/services/depense-claude-video", async (original) => {
  const reel = await original<typeof import("@/services/depense-claude-video")>();
  return {
    ...reel,
    executerRolePourVideo: (async (...a: Parameters<typeof reel.executerRolePourVideo>) => {
      claude.appels++;
      claude.options.push(a[3]);
      claude.consigne = (a[1] as { consigne: string }).consigne;
      claude.variable = (a[2] as { variable: string }).variable;
      const r = await reel.executerRolePourVideo(...a);
      return claude.reponse ? { ...r, ok: true, simule: false, donnees: claude.reponse(claude.variable) } : r;
    }) as typeof reel.executerRolePourVideo,
  };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const service = await import("@/services/monteur-facecam");
const { ecrireParametre } = await import("@/services/_commun");
const { ajouterRemarque, listerRemarques } = await import("@/services/remarques-facecam");
const { envoyerRemarques } = await import("@/services/envoi-remarques-facecam");
const { entreesFacecamVides } = await import("@/domaine/facecam");
const { depuisElements } = await import("@/domaine/facecam-animation");
const { lireReglagesMonteur } = await import("@/moteurs/montage-facecam/monteur/appliquer");
const { roleMonteurFacecam } = await import("@/moteurs/montage-facecam/monteur/role");
const { VERSION_REPRISE } = await import("@/moteurs/montage-facecam/retouche");

const MDP = "essai-lot-q2-monteur";
const VIDEO = "v-04";
const MOTS = Array.from({ length: 40 }, (_, i) => ({ mot: `mot${i}`, debutSec: i, finSec: i + 0.8 }));
const bloc = depuisElements([{ id: "BadgeCompteur", debut: 10, fin: 12, motIndex: 10, mots: ["ESSAI"], nombre: 3 }], MOTS, { moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 0 });
const plan = { debutSec: 0, finSec: 40, priseDebutSec: 0, priseFinSec: 40, taille: 115, ouverture: "debut", cadre: { x: 100, y: 100, largeur: 1000, hauteur: 1778 } };

let deja = new Set<string>();
const versions = () => depots().versions.lister((v) => v.videoId === VIDEO);
const nouvelles = async () => (await versions()).filter((v) => !deja.has(v.id));
const dire = async (texte: string) => (await service.discuterAvecMonteur(VIDEO, texte)).monteur;

async function preparer(o: { bruitages?: "discrets" } = {}) {
  await service.deposerJsonGz("essai/mots.json.gz", MOTS);
  const commande = await construireCommande(VIDEO);
  if (o.bruitages) commande.styles.styleVerrouille!.bruitages = { niveau: o.bruitages, volume: 0 };
  const coupes = { auto: [{ id: "s1", type: "silence" as const, debutSec: 4.8, finSec: 5.95 }], retablies: [] };
  commande.entrees = { ...commande.entrees, facecam: { ...entreesFacecamVides(), transcriptionCle: "essai/mots.json.gz", coupes } };
  const reprise = { version: VERSION_REPRISE, travaux: {}, sauts: [], signature: {}, dureeSec: 40, cartes: [], plans: [plan], animation: { bloc } };
  await depots().versions.enregistrer({ id: "ver-q2", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande, creeLe: new Date().toISOString(), majLe: new Date().toISOString(), projetMontage: { moteur: "montage-facecam", reprise } } as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: "ver-q2", statut: "prete" });
  deja = new Set((await versions()).map((v) => v.id));
}

/** Claude doublé : ces opérations, toutes pour la première consigne reçue (ou une chacune). */
const repond = (...operations: unknown[]) => {
  claude.reponse = (variable) => {
    const consignes = JSON.parse(/<consignes>\n(.*)\n<\/consignes>/.exec(variable)![1]!) as { id: string }[];
    return { reponse: "Fait.", operations, consignes: consignes.map((c, i) => ({ consigneId: c.id, comprise: true, resume: "Fait.", operations: consignes.length === 1 ? operations.map((_, j) => j) : [i] })) };
  };
};

beforeAll(async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel attendu")));
  await preparerMotDePasse(MDP);
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  Object.assign(claude, { appels: 0, consigne: "", variable: "", reponse: null });
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

describe("D-24b, étape 9 · Claude connaît les coupes et les plans", () => {
  const PHRASE = "fais respirer la fin de ma deuxième idée";

  it("éteint : même consigne, à l'octet, et aucune liste de plans", async () => {
    await preparer();
    await dire(PHRASE);
    expect(claude.consigne).toBe(roleMonteurFacecam.consigne);
    expect(claude.variable).not.toContain("<plans>");
  });

  it("allumé : les cinq signatures et les plans", async () => {
    await ecrireParametre("facecam.chat.ordresMontage", true);
    await preparer();
    await dire(PHRASE);
    for (const t of ["decalerCoupe", "autrePrise", "laisserRespirer", "imposerPlan", "retirerChangement"]) expect(claude.consigne).toContain(t);
    expect(claude.consigne).toContain("jamais par zoom");
    expect(claude.variable).toContain("<plans>\nmot 0 · serré\n</plans>");
  });

  it("une opération rendue par Claude est faite, et dite telle quelle", async () => {
    await ecrireParametre("facecam.chat.ordresMontage", true);
    await preparer();
    repond({ type: "laisserRespirer", parametres: JSON.stringify({ coupeId: "s1" }) });
    const r = await dire(PHRASE);
    expect(r.resumes).toMatchObject([{ resume: "J'ai remis une respiration.", comprise: true }]);
    const [v] = await nouvelles();
    expect(lireReglagesMonteur(v!.commande.entrees).coupesDemandees.length).toBeGreaterThan(0);
  });

  it("refusée par le studio : jamais « c'est fait »", async () => {
    await ecrireParametre("facecam.chat.ordresMontage", true);
    await preparer();
    repond({ type: "laisserRespirer", parametres: JSON.stringify({ coupeId: "inconnue" }) });
    const r = await dire(PHRASE);
    expect(r.resumes?.[0]?.resume).not.toBe("Fait.");
    expect(await nouvelles()).toEqual([]);
  });
});

describe("D-24b, étape 10 · « Annuler » rend les coupes et les plans", () => {
  const annuler = async (operation: unknown) => {
    await ecrireParametre("facecam.chat.ordresMontage", true);
    await preparer();
    repond(operation);
    const r = await dire("fais ce que je veux au milieu");
    const [v] = await nouvelles();
    await depots().versions.enregistrer({ ...v!, statut: "prete" });
    await depots().videos.modifier(VIDEO, { versionChoisieId: v!.id, statut: "prete" });
    const avant = lireReglagesMonteur(v!.commande.entrees);
    deja = new Set((await versions()).map((x) => x.id));
    await service.annulerConsigneMonteur(VIDEO, r.resumes![0]!.consigneId);
    const [w] = await nouvelles();
    return { avant, apres: lireReglagesMonteur(w!.commande.entrees) };
  };

  it("une respiration", async () => {
    const { avant, apres } = await annuler({ type: "laisserRespirer", parametres: JSON.stringify({ coupeId: "s1" }) });
    expect(avant.coupesDemandees.length).toBeGreaterThan(0);
    expect(apres.coupesDemandees).toEqual([]);
  });

  it("un plan", async () => {
    const { avant, apres } = await annuler({ type: "imposerPlan", parametres: JSON.stringify({ debutMot: 3, plan: "large" }) });
    expect(avant.plansChoisis).toHaveLength(1);
    expect(apres.plansChoisis ?? []).toEqual([]);
  });
});

describe("D-23b, étape 5 · Claude voit les animations", () => {
  const allumer = async () => {
    await ecrireParametre("facecam.chat.ordresHabillage", true);
    await ecrireParametre("facecam.animation.etape", true);
  };
  const PHRASE = "ce truc qui compte au milieu me gêne beaucoup";

  it("allumé : une ligne par animation ; éteint : aucune", async () => {
    await preparer();
    await dire(PHRASE);
    expect(claude.variable).not.toContain("anim:");
    await allumer();
    await dire(PHRASE);
    expect(claude.variable).toMatch(/anim:p1 · animation \([^)]+\) · 0:10-0:12/);
  });

  it("« retirer » sur une animation : la retouche est posée, la phrase la nomme", async () => {
    await allumer();
    await preparer();
    repond({ type: "retirer", parametres: JSON.stringify({ passageId: "anim:p1" }) });
    const r = await dire(PHRASE);
    expect(r.texte).toContain("J'ai retiré l'animation");
    const [v, ...reste] = await nouvelles();
    expect(reste).toEqual([]);
    expect(v!.commande.entrees?.facecamAnimationRetouches).toEqual([{ type: "retirer", id: "p1" }]);
  });

  it("confirmation allumée : proposée, puis « Lancer » pose la retouche", async () => {
    await allumer();
    await ecrireParametre("facecam.chat.confirmation", true);
    await preparer();
    repond({ type: "retirer", parametres: JSON.stringify({ passageId: "anim:p1" }) });
    const r = await dire(PHRASE);
    expect(await nouvelles()).toEqual([]);
    expect(r.proposition!.lignes.filter((l) => l.sorte === "fait").map((l) => l.texte).join(" ")).toContain("J'ai retiré l'animation");
    await service.lancerProposition(VIDEO, r.proposition!.id);
    const [v] = await nouvelles();
    expect(v!.commande.entrees?.facecamAnimationRetouches).toHaveLength(1);
  });
});

describe("D-23b, étape 6 · couper et remettre les bruitages", () => {
  const allumer = async () => {
    await ecrireParametre("facecam.chat.ordresHabillage", true);
    await ecrireParametre("facecam.bruitages", true);
    await ecrireParametre("facecam.ecranUnique", true);
  };
  const niveau = (v: { commande: { styles: { styleVerrouille?: { bruitages?: { niveau: string } } } } }) => v.commande.styles.styleVerrouille!.bruitages!.niveau;

  it("coupés pour cette vidéo, puis remis comme avant", async () => {
    await allumer();
    await preparer({ bruitages: "discrets" });
    expect((await dire("coupe les bruitages")).texte).toContain("Je coupe les bruitages");
    const [v] = await nouvelles();
    expect(niveau(v!)).toBe("aucun");
    await depots().versions.enregistrer({ ...v!, statut: "prete" });
    await depots().videos.modifier(VIDEO, { versionChoisieId: v!.id, statut: "prete" });
    deja = new Set((await versions()).map((x) => x.id));
    expect((await dire("coupe les bruitages")).texte).toBe("Les bruitages sont déjà coupés.");
    expect(await nouvelles()).toEqual([]);
    await dire("remets les bruitages");
    const [w] = await nouvelles();
    expect(niveau(w!)).toBe("discrets");
    expect(claude.appels).toBe(0);
  });
});

describe("X-19b, étape 5 · l'envoi des remarques au monteur", () => {
  beforeEach(async () => {
    for (const r of ["facecam.retours", "facecam.ecranUnique", "facecam.chat.confirmation"]) await ecrireParametre(r, true);
  });
  const ajouter = async (texte: string) => (await ajouterRemarque(VIDEO, { versionId: "ver-q2", dansMontageSec: 3, texte })).at(-1)!.id;

  it("un seul appel, une ligne par remarque, rien de fabriqué avant « Lancer »", async () => {
    await preparer();
    const ids = [await ajouter("ajoute un zoom ici"), await ajouter("une carte merci")];
    repond({ type: "zoom", parametres: JSON.stringify({ debutMot: 3, finMot: 5, style: "punch-in", cible: "visage" }) }, { type: "zoom", parametres: JSON.stringify({ debutMot: 20, finMot: 22, style: "punch-in", cible: "visage" }) });
    const r = await envoyerRemarques(VIDEO, ids);
    expect(claude.appels).toBe(1);
    expect(r.reponse!.will.texte).toBe("2 remarques envoyées : « ajoute un zoom ici » · « une carte merci »");
    expect(r.reponse!.monteur.proposition!.lignes.filter((l) => l.sorte === "fait")).toHaveLength(2);
    expect(r.remarques.map((x) => [x.etat, x.echangeId])).toEqual(ids.map(() => ["envoyee", r.reponse!.monteur.id]));
    expect(await nouvelles()).toEqual([]);
  });

  it("une remarque interdite est triée à part et ne part pas chez Claude", async () => {
    await preparer();
    const ids = [await ajouter("mets de la musique"), await ajouter("ajoute un zoom ici")];
    const r = await envoyerRemarques(VIDEO, ids);
    expect(claude.variable).not.toContain("musique");
    expect(r.reponse!.monteur.proposition!.lignes.some((l) => l.sorte === "impossible")).toBe(true);
  });

  it("une remarque sans réponse est dans « Précisez » : aucune ne disparaît", async () => {
    await preparer();
    const ids = [await ajouter("euh voilà quoi"), await ajouter("bidule truc machin")];
    claude.reponse = () => ({ reponse: "Ok.", operations: [], consignes: [] });
    const r = await envoyerRemarques(VIDEO, ids);
    expect(r.reponse!.monteur.proposition!.lignes.filter((l) => l.sorte === "preciser")).toHaveLength(2);
    expect((await listerRemarques(VIDEO)).map((x) => x.etat)).toEqual(["envoyee", "envoyee"]);
  });
});

describe("RELECTURE-92 · le plafond du monteur par version", () => {
  const attendues = { etape: "Monteur · discussion", facecam: { depuis: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) }, parWill: true };

  it("un message du chat : depuis l'heure du message, au nom de la personne", async () => {
    await preparer();
    claude.options = [];
    repond({ type: "retablir", coupeId: "s1" });
    await dire("remets le silence du début, il comptait pour moi");
    expect(claude.options[0]).toEqual(attendues);
  });

  it("l'envoi des remarques : les mêmes options", async () => {
    for (const c of ["facecam.retours", "facecam.ecranUnique", "facecam.chat.confirmation"]) await ecrireParametre(c, true);
    await preparer();
    claude.options = [];
    repond({ type: "retablir", coupeId: "s1" });
    const r = await ajouterRemarque(VIDEO, { versionId: "ver-q2", dansMontageSec: 3, texte: "remets ce silence" });
    await envoyerRemarques(VIDEO, [r.at(-1)!.id]);
    expect(claude.options[0]).toEqual(attendues);
  });
});

describe("RELECTURE-92 · « coupe les bruitages pour toutes mes vidéos »", () => {
  it("dit que seule cette vidéo change", async () => {
    for (const c of ["facecam.chat.ordresHabillage", "facecam.bruitages", "facecam.ecranUnique"]) await ecrireParametre(c, true);
    await preparer({ bruitages: "discrets" });
    const texte = (await dire("coupe les bruitages pour toutes mes vidéos")).texte;
    expect(texte).toContain("Je coupe les bruitages de cette vidéo");
    expect(texte).toContain("pas encore pour toutes vos vidéos");
  });

  it("« remets les bruitages pour toutes mes vidéos » le dit aussi ; sans « pour toutes », rien de plus", async () => {
    for (const c of ["facecam.chat.ordresHabillage", "facecam.bruitages", "facecam.ecranUnique"]) await ecrireParametre(c, true);
    await preparer({ bruitages: "discrets" });
    expect((await dire("coupe les bruitages")).texte).not.toContain("pour toutes vos vidéos");
    expect((await dire("remets les bruitages pour toutes mes vidéos")).texte).toContain("pas encore pour toutes vos vidéos");
  });
<<<<<<< HEAD
});

describe("le rôle avec l'habillage garde ses signatures", () => {
  it("les trois types d'habillage sont dans la consigne, sans « undefined »", async () => {
    const { roleMonteurHabillage, roleMonteurHabillageMontage } = await import("@/moteurs/montage-facecam/monteur/role");
    for (const r of [roleMonteurHabillage, roleMonteurHabillageMontage]) {
      expect(r.consigne).not.toMatch(/undefined/);
      expect(r.consigne).toContain("volumeBruitages : {");
    }
  });
=======
>>>>>>> origin/master
});
