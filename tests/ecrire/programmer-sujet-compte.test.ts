/**
 * V1-I : « Programmer les N » envoie chaque version sur le compte choisi (LinkedIn, Facebook), et la feuille
 * peut lister les comptes à choisir. Envoi réel simulé : aucun appel réseau.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { matiere, preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const appels = vi.hoisted(() => [] as { reseaux: string[]; options: unknown }[]);
vi.mock("@/services/publications", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/services/publications")>();
  return {
    ...orig,
    envoyerVersBuffer: async (videoId: string, reseaux: string[], date: string, options: unknown = {}) => {
      appels.push({ reseaux, options });
      return (orig.envoyerVersBuffer as (...a: unknown[]) => Promise<unknown>)(videoId, reseaux, date, options);
    },
  };
});
vi.mock("@/services/comptes-envoi-zernio", () => ({
  vueEnvoiZernio: async () => ({
    mode: "brouillon",
    comptes: {
      linkedin: { choix: [{ id: "li-1", nom: "Compte A", genre: "profile" }, { id: "li-2", nom: "Compte B", genre: "page" }] },
      facebook: { choix: [{ id: "fb-1", nom: "Page A", genre: "page" }] },
      tiktok: { nom: "Seul compte" },
    },
  }),
}));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const gen = await import("@/services/generateur");
const pub = await import("@/services/publications");
const mes = await import("@/services/mesures");
const actions = await import("@/app/(studio)/mesures/actions");

const MDP = "essai-v1i-compte";
const CINQ = ["tiktok", "instagram", "youtube-shorts", "linkedin", "facebook"] as const;
const VIDEOS = ["v-15", "v-02", "v-01", "v-11", "v-13"];

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  appels.length = 0;
  await auth.seConnecter(MDP, false);
});

async function sujetPret() {
  await depots().matieres.enregistrer(matiere("Un client m'a envoyé 47 factures en photo un vendredi soir."));
  const s = await gen.creerSujet({ idee: "ChatGPT peut-il lire vos factures ?", reseaux: [...CINQ], formatId: "avocat" });
  if (!(await gen.ecrireSujetSimule(s.id)).ok) throw new Error("écriture refusée");
  const vue = (await gen.obtenirSujet(s.id))!;
  await gen.validerVersions(vue.versions.map((x) => x.variante.id));
  for (const [i, r] of CINQ.entries()) {
    await gen.rangerVideo(VIDEOS[i], vue.versions.find((x) => x.variante.reseau === r)!.variante.id);
    for (const c of ["image", "son", "sousTitres", "mentionIA", "droits"] as const) await pub.cocherAvantDePublier(VIDEOS[i], c, true);
  }
  return s.id;
}

describe("V1-I · programmer sur le compte choisi", () => {
  it("le compte choisi pour une version part avec l'envoi de CETTE version seulement", async () => {
    const id = await sujetPret();
    const plan = await mes.planProgrammerSujet(id, { jourJ: "2099-10-05" });
    const li = plan.creneaux.find((c) => c.reseau === "linkedin")!;
    await mes.programmerSujet(id, { jourJ: "2099-10-05", comptes: { [li.code]: "li-2" } });
    const parReseau = Object.fromEntries(appels.map((a) => [a.reseaux[0], a.options]));
    expect(parReseau.linkedin).toMatchObject({ comptes: { linkedin: ["li-2"] } });
    expect(parReseau.tiktok).toEqual({});
    expect(parReseau.facebook).toEqual({});
  });

  it("l'action passe les comptes choisis jusqu'au service", async () => {
    const id = await sujetPret();
    const plan = await mes.planProgrammerSujet(id, { jourJ: "2099-10-05" });
    const fb = plan.creneaux.find((c) => c.reseau === "facebook")!;
    await actions.programmerSujetAction(id, undefined, { [fb.code]: "fb-1" });
    expect(appels.find((a) => a.reseaux[0] === "facebook")?.options).toMatchObject({ comptes: { facebook: ["fb-1"] } });
  });

  it("la feuille reçoit la liste des comptes de LinkedIn et Facebook (pas des autres réseaux)", async () => {
    const r = await actions.comptesProgrammationAction();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.donnees).sort()).toEqual(["facebook", "linkedin"]);
    expect(r.donnees.linkedin!.map((c) => c.id)).toEqual(["li-1", "li-2"]);
  });
});
