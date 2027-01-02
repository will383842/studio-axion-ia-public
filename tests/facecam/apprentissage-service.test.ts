/** X-34 : le service. Dépôts en mémoire, aucun appel à Claude. Demandes inventées. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre } = await import("@/services/_commun");
const { proposerRegles, repondreRegle } = await import("@/services/apprentissage-facecam");
const { ajouterHabitude, listerHabitudes, listerRefus, refuserRegle } = await import("@/services/monteur-facecam");
const { lireStyleCourant } = await import("@/services/style-facecam");

const MDP = "essai-apprentissage";
const REGLAGE = "facecam.styleApprend";
const DEMANDE = "texte plus grand";

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
async function video(n: number, formatId = "facecam") {
  const date = `2026-10-0${n}T10:00:00.000Z`;
  await depots().versions.enregistrer({ id: `ver-${n}`, videoId: `v-app-${n}`, numero: 1, statut: "prete", choisie: true, commande: { formatId, entrees: {}, styles: {} }, creeLe: date, modifieLe: date } as never);
  const modele = (await depots().videos.obtenir("v-04"))!;
  await depots().videos.enregistrer({ ...modele, id: `v-app-${n}`, estDemo: false, formatId, versionChoisieId: `ver-${n}`, creeLe: date });
  await ecrireParametre(`facecam.fil.v-app-${n}`, [
    { id: "f1", le: date, de: "will", texte: DEMANDE },
    { id: "f2", le: date, de: "monteur", texte: "C'est fait.", versionId: `ver-${n}` },
  ]);
}
beforeEach(async () => {
  reinitialiserDepots();
  await exemplesCommeVraies(depots());
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await ecrireParametre(REGLAGE, true);
  await video(1);
  await video(2);
});
afterEach(() => vi.restoreAllMocks());

const etat = async () => JSON.stringify([await lireStyleCourant(), await listerHabitudes(), await listerRefus(), (await depots().versions.lister(() => true)).length, (await depots().travaux.lister(() => true)).length]);

describe("X-34 · le service de l'apprentissage", () => {
  it("proposer dix fois n'écrit rien", async () => {
    const avant = await etat();
    for (let i = 0; i < 10; i++) expect((await proposerRegles("v-app-2")).proposees.map((r) => r.id)).toEqual([`habitude:${DEMANDE}`]);
    expect(await etat()).toBe(avant);
  });
  it("Oui : une habitude, sans version ni travail, et elle ne revient pas", async () => {
    const versions = (await depots().versions.lister(() => true)).length;
    const vue = await repondreRegle("v-app-2", `habitude:${DEMANDE}`, "oui", 0);
    expect((await listerHabitudes()).map((h) => h.texte)).toEqual([DEMANDE]);
    expect(vue.proposees).toEqual([]);
    expect((await depots().versions.lister(() => true)).length).toBe(versions);
  });
  it("Non : la marque seule, absente de ce que le monteur lit", async () => {
    const vue = await repondreRegle("v-app-2", `habitude:${DEMANDE}`, "non", 0);
    expect(vue.proposees).toEqual([]);
    expect(await listerHabitudes()).toEqual([]);
    expect(await listerRefus()).toEqual([`habitude:${DEMANDE}`]);
  });
  it("60 refus n'effacent pas les 50 habitudes, et inversement", async () => {
    for (let i = 0; i < 50; i++) await ajouterHabitude(`habitude ${i}`);
    for (let i = 0; i < 60; i++) await refuserRegle(`habitude:refus ${i}`);
    expect(await listerHabitudes()).toHaveLength(50);
    expect(await listerRefus()).toHaveLength(50);
    await ajouterHabitude("une de plus");
    expect(await listerRefus()).toHaveLength(50);
    expect(await listerHabitudes()).toHaveLength(50);
  });
  it("Oui sur un réglage : seul ce champ change dans « Mon style » ; numéro périmé : rien", async () => {
    for (const n of [1, 2]) {
      const v = (await depots().versions.obtenir(`ver-${n}`))!;
      const { STYLE_NEUTRE } = await import("@/domaine/facecam-style");
      const styleVerrouille = { ...STYLE_NEUTRE, coupes: { ...STYLE_NEUTRE.coupes, rythmeCoupes: "pose" as const } };
      await depots().versions.enregistrer({ ...v, commande: { ...v.commande, styles: { styleVerrouille, styleOrigine: { "coupes.rythmeCoupes": "video" } } } } as never);
    }
    // Le champ n'est ouvert qu'avec le recalcul des coupes et la coupe au creux dans « Mon style ».
    await ecrireParametre("facecam.recalculCoupes", true);
    const { ecrireStyle } = await import("@/services/style-facecam");
    const depart = await lireStyleCourant();
    await ecrireStyle({ ...depart, coupes: { ...depart.coupes, coupeAuCreux: true } }, depart.numero);
    const avant = await lireStyleCourant();
    const regle = (await proposerRegles("v-app-2")).proposees.find((r) => r.sorte === "reglage")!;
    expect(regle).toMatchObject({ champ: "rythmeCoupes", vues: 2 });
    await expect(repondreRegle("v-app-2", regle.id, "oui", avant.numero + 7)).rejects.toThrow("Le style a changé");
    expect((await lireStyleCourant()).numero).toBe(avant.numero);
    await repondreRegle("v-app-2", regle.id, "oui", avant.numero);
    const apres = await lireStyleCourant();
    expect(apres.coupes).toEqual({ ...avant.coupes, rythmeCoupes: "pose" });
    expect(apres.numero).toBeGreaterThan(avant.numero);
  });
  it("une règle inconnue ou changée est refusée", async () => {
    await expect(repondreRegle("v-app-2", "habitude:autre chose", "oui", 0)).rejects.toThrow("Ces règles ont changé");
    expect(await listerHabitudes()).toEqual([]);
  });
  it.each([
    ["réglage éteint", async () => ecrireParametre(REGLAGE, false)],
    ["sans session", async () => reinitialiserRequete()],
    ["autre format", async () => video(2, "image-video")],
  ])("%s : refus", async (_nom, casser) => {
    await casser();
    await expect(proposerRegles("v-app-2")).rejects.toThrow();
    await expect(repondreRegle("v-app-2", `habitude:${DEMANDE}`, "oui", 0)).rejects.toThrow();
  });
});
