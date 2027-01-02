/** Lot M : les écrans de LOT-T12a posés dans « Ma vidéo ». Chaque réglage éteint : rien de plus sur la page. */
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const monde = vi.hoisted(() => ({ reglages: {} as Record<string, unknown>, ouverts: [] as string[], styleEnPanne: false }));

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/services/auth", async (o) => ({ ...(await o<object>()), exigerSession: async () => ({}) }));
vi.mock("@/services/reglages-facecam", () => ({ lireReglageFacecam: async (cle: string) => monde.reglages[cle] ?? false }));
vi.mock("@/services/videos", () => ({
  obtenirVideo: async () => ({
    video: { id: "v1", formatId: "facecam", titre: "Essai", statut: "prete" },
    sorties: [{ id: "s1", ratio: "9:16", url: "/s.mp4", vignette: "" }],
    versions: [],
    versionCourante: { id: "ver1", statut: "prete", projetMontage: { sauts: [{ brique: "x" }] } },
  }),
}));
vi.mock("@/services/style-facecam", () => ({
  lireStyleCourant: async () => ({ nomAffiche: "", numero: 3 }),
  stylesPrecedents: async () => ({ courant: { numero: 3 }, phrase: "Phrase seule.", precedents: [] }),
}));
vi.mock("@/services/monteur-facecam", () => ({
  vueVotreVideo: async () => ({}),
  vueReglagesVideo: async () => ({ possible: true, ouverts: monde.ouverts, valeurs: { montrerVisage: true } }),
}));
vi.mock("@/services/mon-style-facecam", () => ({
  vueMonStyle: async () => {
    if (monde.styleEnPanne) throw new Error("panne");
    return { numero: 3, lignes: ["Ligne"], precedents: [] };
  },
}));
// Comme les vrais services : réglage éteint, la lecture est refusée.
const refusSi = vi.hoisted(() => (cle: string, vue: unknown) => async () => {
  if (monde.reglages[cle] !== true) throw new Error("INDISPONIBLE");
  return vue;
});
vi.mock("@/services/ouverture-facecam", () => ({ ouverturesDeLaVideo: refusSi("facecam.ouvertureForte", { propositions: [] }) }));
vi.mock("@/services/apprentissage-facecam", () => ({ proposerRegles: refusSi("facecam.styleApprend", { numeroDuStyle: 3, proposees: [] }) }));
vi.mock("@/services/relance-facecam", () => ({ attenteDeLaVideo: async () => null }));
vi.mock("@/services/vos-mots", async (o) => ({ ...(await o<object>()), listerVosMots: async () => [], motsAVerifierDeLaVideo: async () => [] }));

vi.mock("@/services/logos-outils", () => ({ listerLogos: async () => [{ outil: "outil-invente" }] }));

const POSES = ["CarteOuvertureLiee", "BoutonMontageComplet", "ReglagesSimples", "AvantApresLie", "MonStyle", "VotreVideoFacecam", "CarteReglesLiee"];

async function maVideo() {
  const { default: Page } = await import("@/app/(studio)/face-camera/[videoId]/page");
  const vus: { nom: string; props: Record<string, unknown> }[] = [];
  const lire = async (n: ReactNode): Promise<void> => {
    if (Array.isArray(n)) {
      for (const x of n) await lire(x as ReactNode);
      return;
    }
    if (!isValidElement(n)) return;
    const e = n as ReactElement<Record<string, unknown>>;
    const type = e.type as { name?: string; constructor: { name: string } };
    if (typeof e.type === "function" && type.constructor.name === "AsyncFunction") return lire(await (e.type as (p: unknown) => Promise<ReactNode>)(e.props));
    if (typeof e.type === "function" && POSES.includes(type.name!)) vus.push({ nom: type.name!, props: e.props });
    await lire(e.props.children as ReactNode);
  };
  await lire(await Page({ params: Promise.resolve({ videoId: "v1" }) }));
  return { noms: vus.map((v) => v.nom), de: (nom: string) => vus.find((v) => v.nom === nom)?.props };
}

describe("Ma vidéo · les écrans du lot T12a", { timeout: 60_000 }, () => {
  beforeEach(() => {
    Object.assign(monde, { reglages: { "facecam.ecranUnique": true }, ouverts: [], styleEnPanne: false });
  });

  it("réglages éteints : aucun des nouveaux écrans", async () => {
    expect((await maVideo()).noms).toEqual(["ReglagesSimples", "MonStyle", "VotreVideoFacecam"]);
  });

  it("allumés : chacun à sa place", async () => {
    Object.assign(monde.reglages, { "facecam.ouvertureForte": true, "facecam.arretClair": true, "facecam.styleApprend": true });
    monde.ouverts = ["montrerVisage"];
    const page = await maVideo();
    expect(page.noms).toEqual(POSES);
    expect(page.de("AvantApresLie")).toMatchObject({ videoId: "v1", numeroStyle: 3, montrer: true });
    expect(page.de("BoutonMontageComplet")).toMatchObject({ videoId: "v1", sauts: [{ brique: "x" }] });
    expect(page.de("CarteReglesLiee")).toMatchObject({ initiale: { numeroDuStyle: 3 } });
  });

  it("D-12b : le « oui ou non » par logo est dans « Mon style », et seulement `logosOutils.actif` allumé", async () => {
    const enfants = async () => [(await maVideo()).de("MonStyle")!.children].flat().filter(isValidElement) as ReactElement<{ logos?: unknown }>[];
    const logos = async () => (await enfants()).filter((e) => (e.type as { name?: string }).name === "ValidationLogos");
    expect(await logos()).toEqual([]);
    monde.reglages["logosOutils.actif"] = true;
    expect((await logos()).map((e) => e.props.logos)).toEqual([[{ outil: "outil-invente" }]]);
  });

  it("« Mon style » reçoit la vue du service ; en panne, la phrase seule", async () => {
    expect((await maVideo()).de("MonStyle")!.vue).toMatchObject({ lignes: ["Ligne"] });
    monde.styleEnPanne = true;
    expect((await maVideo()).de("MonStyle")!.vue).toEqual({ numero: 3, phrase: "Phrase seule.", precedents: [] });
  });
});
