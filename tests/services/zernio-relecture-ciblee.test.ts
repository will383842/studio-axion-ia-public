/**
 * Lot 9 · relecture ciblée de `synchroniserEtatsZernio` (option `ids`) : seules les publications demandées sont relues (lectures unitaires),
 * `datesChangees` compte les dates réalignées, et sans `ids` le comportement reste celui de toujours. Faux client, données fictives.
 */
import { hash } from "@node-rs/argon2";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const MDP = "essai-lot9-relecture-123";

beforeAll(async () => {
  process.env.SESSION_SECRET = "s".repeat(48);
  const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
});

const { injecterClientZernio, synchroniserEtatsZernio } = await import("@/services/zernio");
const { ecrireParametre } = await import("@/services/_commun");
const { creerFauxClientZernio, postExemple } = await import("../zernio/aides/faux-zernio");

const STUDIO = "2026-11-12T08:00:00.000Z";
const AUTRE = "2026-11-12T09:00:00.000Z";
const T0 = Date.parse("2026-11-11T08:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

async function publication(n: number, extra: Record<string, unknown> = {}) {
  await depots().publications.enregistrer({ id: `p${n}`, videoId: "v-03", reseau: "instagram", statut: "programmee", via: "zernio", date: STUDIO, texte: "Texte d'exemple", idExterne: `exemple-p${n}`, canalId: "exemple-compte-1", etatEnvoi: "envoye", envoiCommenceLe: iso(T0 - 3600_000), creeLe: iso(T0), modifieLe: iso(T0), ...extra } as never);
}

/** Le diffuseur renvoie, pour chaque lecture unitaire, un post « scheduled » à la date `AUTRE`. */
function brancher() {
  const { client, faux } = creerFauxClientZernio((appel) => {
    const id = /posts\/([^/?]+)/.exec(appel.url)?.[1] ?? "exemple-post-1";
    const corps = /\/posts(\?|$)/.test(appel.url) ? { posts: [], pagination: { page: 1, pages: 1 } } : { post: postExemple({ _id: id, status: "scheduled", scheduledFor: AUTRE }) };
    return { statut: 200, corps } as never;
  });
  injecterClientZernio(client);
  return faux;
}
const lire = async (id: string) => (await depots().publications.obtenir(id))!;
const lecturesDe = (faux: ReturnType<typeof brancher>) => faux.appels.filter((a) => /posts\/exemple-p\d+/.test(a.url)).map((a) => /posts\/(exemple-p\d+)/.exec(a.url)![1]);

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  injecterClientZernio(null);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("fetch interdit")));
  await auth.seConnecter(MDP, false);
  await ecrireParametre("zernio.date_suit_diffuseur", true);
  for (const p of await depots().publications.lister()) await depots().publications.supprimer(p.id);
});

describe("option ids", () => {
  it("seuls les ids demandés sont relus, et datesChangees les compte", async () => {
    await publication(1);
    await publication(2);
    await publication(3);
    const faux = brancher();
    const r = await synchroniserEtatsZernio({ force: true, instant: T0, ids: ["p1", "p3", "inconnu"] });
    expect(lecturesDe(faux).sort()).toEqual(["exemple-p1", "exemple-p3"]);
    expect(r.lues).toBe(2);
    expect(r.datesChangees).toBe(2);
    expect((await lire("p1")).date).toBe(AUTRE);
    expect((await lire("p3")).date).toBe(AUTRE);
    expect((await lire("p2")).date).toBe(STUDIO);
  });

  it("aucun passage complet : ni liste ni lecture des comptes", async () => {
    await publication(1);
    const faux = brancher();
    await synchroniserEtatsZernio({ force: true, instant: T0, ids: ["p1"] });
    expect(faux.appels.every((a) => /posts\/exemple-p1/.test(a.url))).toBe(true);
  });

  it("une date identique ne compte pas : datesChangees = 0", async () => {
    await publication(1, { date: AUTRE });
    brancher();
    const r = await synchroniserEtatsZernio({ force: true, instant: T0, ids: ["p1"] });
    expect(r.lues).toBe(1);
    expect(r.datesChangees).toBe(0);
  });

  it("replanification « en vol » : la date du Studio est gardée, datesChangees = 0", async () => {
    await publication(1);
    await depots().parametres.enregistrer({ id: "replanification-publication:replanification-en-vol:p1", valeur: iso(T0 - 60_000), creeLe: iso(T0), modifieLe: iso(T0) } as never);
    brancher();
    const r = await synchroniserEtatsZernio({ force: true, instant: T0, ids: ["p1"] });
    expect(r.lues).toBe(1);
    expect(r.datesChangees).toBe(0);
    expect((await lire("p1")).date).toBe(STUDIO);
  });

  it("date_suit_diffuseur = faux : la date du Studio est gardée, datesChangees = 0", async () => {
    await ecrireParametre("zernio.date_suit_diffuseur", false);
    await publication(1);
    brancher();
    const r = await synchroniserEtatsZernio({ force: true, instant: T0, ids: ["p1"] });
    expect(r.lues).toBe(1);
    expect(r.datesChangees).toBe(0);
    expect((await lire("p1")).date).toBe(STUDIO);
  });

  it("liste vide : aucune relecture", async () => {
    await publication(1);
    const faux = brancher();
    const r = await synchroniserEtatsZernio({ force: true, instant: T0, ids: [] });
    expect(r).toEqual({ lues: 0, changees: 0, datesChangees: 0 });
    expect(lecturesDe(faux)).toEqual([]);
  });

  it("au plus 20 ids : les suivants sont ignorés", async () => {
    for (let n = 1; n <= 25; n++) await publication(n);
    const faux = brancher();
    const r = await synchroniserEtatsZernio({ force: true, instant: T0, ids: Array.from({ length: 25 }, (_, i) => `p${i + 1}`) });
    expect(r.lues).toBe(20);
    expect(lecturesDe(faux)).toHaveLength(20);
  });

  it("la cadence du passage périodique n'est pas consommée par une relecture ciblée", async () => {
    await publication(1);
    brancher();
    await synchroniserEtatsZernio({ force: true, instant: T0, ids: ["p1"] });
    const faux = brancher();
    await synchroniserEtatsZernio({ instant: T0 + 1000 });
    expect(faux.appels.length).toBeGreaterThan(0);
  });
});

describe("sans ids : inchangé", () => {
  it("toutes les publications suivies sont relues ; datesChangees s'ajoute au résultat", async () => {
    await publication(1);
    await publication(2);
    const faux = brancher();
    const r = await synchroniserEtatsZernio({ force: true, instant: T0 });
    expect(lecturesDe(faux).sort()).toEqual(["exemple-p1", "exemple-p2"]);
    expect(r.lues).toBe(2);
    expect(r.datesChangees).toBe(2);
  });
});
