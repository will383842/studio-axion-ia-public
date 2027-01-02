/** D-20b étape 5 : « À vérifier » sur « Ma vidéo », jamais avec la feuille « Coupes ». Données inventées. */
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const monde = vi.hoisted(() => ({ passages: null as unknown, panne: false }));

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, useRouter: () => ({ refresh: () => undefined }), usePathname: () => "/face-camera/v1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/services/auth", async (o) => ({ ...(await o<object>()), exigerSession: async () => ({}) }));
vi.mock("@/services/reglages-facecam", () => ({ lireReglageFacecam: async (cle: string) => cle === "facecam.ecranUnique" }));
vi.mock("@/services/videos", () => ({
  obtenirVideo: async () => ({
    video: { id: "v1", formatId: "facecam", titre: "Essai", statut: "prete" },
    sorties: [{ id: "s1", ratio: "9:16", url: "/s.mp4", vignette: "" }],
    versions: [],
    versionCourante: { id: "ver1", statut: "prete" },
  }),
}));
vi.mock("@/services/style-facecam", () => ({ lireStyleCourant: async () => ({ nomAffiche: "", numero: 3 }), stylesPrecedents: async () => ({ courant: { numero: 3 }, phrase: "", precedents: [] }) }));
vi.mock("@/services/monteur-facecam", () => ({
  vueVotreVideo: async () => ({}),
  vueReglagesVideo: async () => ({ possible: true, ouverts: [], valeurs: {} }),
  vuePassagesAVerifier: async () => {
    if (monde.panne) throw new Error("panne");
    return monde.passages;
  },
}));
vi.mock("@/services/mon-style-facecam", () => ({ vueMonStyle: async () => ({ numero: 3, lignes: [], precedents: [] }) }));
vi.mock("@/services/relance-facecam", () => ({ attenteDeLaVideo: async () => null }));
vi.mock("@/services/vos-mots", async (o) => ({ ...(await o<object>()), listerVosMots: async () => [], motsAVerifierDeLaVideo: async () => [] }));

const passage = (id: string) => ({ id, type: "silence", niveau: "doute", raisons: [], debutSec: 2, finSec: 2.4, etat: "a-verifier" });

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
    if (typeof e.type === "function" && ["PassagesAVerifier", "ReglagesSimples", "VotreVideoFacecam"].includes(type.name!)) vus.push({ nom: type.name!, props: e.props });
    await lire(e.props.children as ReactNode);
  };
  await lire(await Page({ params: Promise.resolve({ videoId: "v1" }) }));
  return { noms: vus.map((v) => v.nom), de: (nom: string) => vus.find((v) => v.nom === nom)?.props };
}

describe("Ma vidéo · « À vérifier » (D-20b)", { timeout: 60_000 }, () => {
  beforeEach(() => Object.assign(monde, { passages: null, panne: false }));

  it("sans doute (ou lecture en panne) : bloc absent, la feuille « Coupes » reste", async () => {
    for (const panne of [false, true]) {
      monde.panne = panne;
      const page = await maVideo();
      expect(page.noms).toEqual(["ReglagesSimples", "VotreVideoFacecam"]);
      expect(page.de("VotreVideoFacecam")?.passagesAilleurs).toBeFalsy();
    }
  });

  it("avec des doutes : la liste de la version montrée, avant les réglages, et la feuille « Coupes » cachée", async () => {
    monde.passages = { versionId: "ver1", passages: [passage("d1")], decalees: [] };
    const page = await maVideo();
    expect(page.noms).toEqual(["PassagesAVerifier", "ReglagesSimples", "VotreVideoFacecam"]);
    expect(page.de("PassagesAVerifier")).toMatchObject({ videoId: "v1", versionId: "ver1", possible: true, passages: [passage("d1")] });
    expect(page.de("VotreVideoFacecam")?.passagesAilleurs).toBe(true);
  });

  it("la liste se rend sans qu'on lui passe les actions", async () => {
    const { PassagesAVerifier } = await import("@/components/facecam/PassagesAVerifier");
    const html = renderToStaticMarkup(<PassagesAVerifier videoId="v1" versionId="ver1" passages={[passage("d1") as never]} possible />);
    expect(html).toContain("Couper");
  });

  it("feuille « Coupes » : là sans « À vérifier », absente avec", async () => {
    const { VotreVideoFacecam } = await import("@/components/facecam/VotreVideoFacecam");
    const vue = { resumeCoupes: { phrase: "1 passage retiré", details: [] }, coupes: [], consignes: [], image: {}, passages: [], cartes: [], fil: [], exemples: [], exemplesEffets: [], avecVersionAvant: false, look: null, lookAValider: false };
    const rendre = (passagesAilleurs: boolean) => renderToStaticMarkup(<VotreVideoFacecam videoId="v1" vue={vue as never} possible passagesAilleurs={passagesAilleurs} />);
    const puces = (html: string) => (html.match(/<button[^>]*>(?:(?!<\/button>).)*?Coupes/g) ?? []).length;
    expect(puces(rendre(false))).toBeGreaterThan(0);
    expect(puces(rendre(true))).toBe(0);
    expect(rendre(true)).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*?1 passage retiré/);
  });
});
