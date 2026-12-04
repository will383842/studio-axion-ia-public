/**
 * RAP-4 · le texte (et le média) modifiés chez le diffuseur sont recopiés sur une publication RAPATRIÉE déjà connue.
 * Lecture seule chez le diffuseur (aucun POST/PUT/DELETE) ; une publication d'origine Studio n'est jamais touchée.
 * Faux client uniquement : aucun appel réel, données fictives.
 */
import { hash } from "@node-rs/argon2";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { injecterClientZernio, synchroniserEtatsZernio } = await import("@/services/zernio");
const { creerFauxClientZernio, postExemple } = await import("./aides/faux-zernio");
type AppelEnregistre = import("./aides/faux-zernio").AppelEnregistre;
type PostZernio = import("@/fournisseurs/publication/zernio-client").PostZernio;

const MDP = "essai-rap4-123";
const T0 = Date.parse("2026-11-29T08:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const COMPTE = "exemple-compte-1";
const DATE = "2026-12-22T09:00:00.000Z";

beforeAll(async () => {
  process.env.SESSION_SECRET = "s".repeat(48);
  const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  injecterClientZernio(null);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("fetch interdit")));
  await auth.seConnecter(MDP, false);
  for (const p of await depots().publications.lister()) await depots().publications.supprimer(p.id);
});

const postChezDiffuseur = (id: string, content: string, extra: Partial<PostZernio> = {}) =>
  postExemple({ _id: id, content, status: "scheduled", scheduledFor: DATE, platforms: [{ platform: "instagram", accountId: COMPTE, status: "pending" }], metadata: { origine: "import-buffer" }, ...extra });

/** Publication locale : par défaut une rapatriée (née chez le diffuseur). */
async function locale(id: string, texte: string, extra: Record<string, unknown> = {}) {
  await depots().publications.enregistrer({ id, reseau: "instagram", statut: "programmee", via: "zernio", date: DATE, texte, idExterne: `post-${id}`, canalId: COMPTE, etatEnvoi: "envoye", envoiCommenceLe: iso(T0 - 3600_000), rapatrieeLe: iso(T0 - 3600_000), origineDiffuseur: "externe", mediaDiffuseur: { type: "aucun", nombre: 0 }, creeLe: iso(T0 - 3600_000), modifieLe: iso(T0 - 3600_000), ...extra } as never);
}

function diffuseur(posts: PostZernio[]) {
  const appels: AppelEnregistre[] = [];
  const { client } = creerFauxClientZernio((a) => {
    appels.push(a);
    const u = new URL(a.url);
    if (a.methode === "GET" && u.pathname.endsWith("/v1/accounts")) return { statut: 200, corps: { accounts: [{ _id: COMPTE, platform: "instagram", isActive: true }] } };
    if (a.methode === "GET" && u.pathname.endsWith("/v1/posts")) {
      const status = u.searchParams.get("status");
      return { statut: 200, corps: { posts: posts.filter((p) => !status || p.status === status) } };
    }
    return { statut: 500, corps: { error: "appel inattendu" } };
  });
  return { client, appels };
}

const sync = () => synchroniserEtatsZernio({ force: true, instant: T0, complet: true });

describe("RAP-4 · texte d'une rapatriée relu chez le diffuseur", () => {
  it("texte différent : la copie locale est mise à jour, sans aucune écriture chez le diffuseur", async () => {
    await locale("r1", "Ancien texte");
    const { client, appels } = diffuseur([postChezDiffuseur("post-r1", "Nouveau texte")]);
    injecterClientZernio(client);
    await sync();
    expect((await depots().publications.obtenir("r1"))?.texte).toBe("Nouveau texte");
    expect(appels.filter((a) => a.methode !== "GET")).toHaveLength(0);
  });

  it("le texte propre à la plateforme (customContent) prime, comme à la création", async () => {
    await locale("r1", "Ancien texte");
    const post = postChezDiffuseur("post-r1", "Texte général", { platforms: [{ platform: "instagram", accountId: COMPTE, status: "pending", customContent: "Texte instagram" }] });
    injecterClientZernio(diffuseur([post]).client);
    await sync();
    expect((await depots().publications.obtenir("r1"))?.texte).toBe("Texte instagram");
  });

  it("contenu absent ou vide chez le diffuseur : le texte local est gardé", async () => {
    await locale("r1", "Texte local");
    await locale("r2", "Texte local 2");
    const sans = postChezDiffuseur("post-r2", "");
    delete (sans as { content?: string }).content;
    injecterClientZernio(diffuseur([postChezDiffuseur("post-r1", ""), sans]).client);
    await sync();
    expect((await depots().publications.obtenir("r1"))?.texte).toBe("Texte local");
    expect((await depots().publications.obtenir("r2"))?.texte).toBe("Texte local 2");
  });

  it("texte fait seulement d'espaces chez le diffuseur : le texte local est gardé", async () => {
    await locale("r1", "Texte local");
    injecterClientZernio(diffuseur([postChezDiffuseur("post-r1", "   ")]).client);
    await sync();
    expect((await depots().publications.obtenir("r1"))?.texte).toBe("Texte local");
  });

  it("rapatriée d'origine externe dont le post porte une clé Studio dans ses métadonnées : texte intact", async () => {
    await locale("r1", "Texte local");
    injecterClientZernio(diffuseur([postChezDiffuseur("post-r1", "Modifié chez Zernio", { metadata: { origine: "import-buffer", studioCle: "studio-exemple" } })]).client);
    await sync();
    expect((await depots().publications.obtenir("r1"))?.texte).toBe("Texte local");
  });

  it("média différent : le résumé du média est mis à jour", async () => {
    await locale("r1", "Même texte");
    const post = postChezDiffuseur("post-r1", "Même texte", { mediaItems: [{ type: "image", url: "https://exemple.invalid/a.jpg" }] } as Partial<PostZernio>);
    injecterClientZernio(diffuseur([post]).client);
    await sync();
    expect((await depots().publications.obtenir("r1"))?.mediaDiffuseur).toEqual({ type: "image", nombre: 1, miniature: "https://exemple.invalid/a.jpg" });
  });

  it("texte identique : aucune écriture du texte ni du média", async () => {
    await locale("r1", "Même texte");
    injecterClientZernio(diffuseur([postChezDiffuseur("post-r1", "Même texte")]).client);
    const modifier = vi.spyOn(depots().publications, "modifier");
    await sync();
    for (const [, modif] of modifier.mock.calls) {
      expect(modif).not.toHaveProperty("texte");
      expect(modif).not.toHaveProperty("mediaDiffuseur");
    }
    expect((await depots().publications.obtenir("r1"))?.texte).toBe("Même texte");
  });

  it("publication d'origine Studio (rapatriée d'origine « studio », ou née au Studio) : texte intact", async () => {
    await locale("s1", "Texte du Studio", { origineDiffuseur: "studio" });
    await locale("s2", "Texte du Studio 2", { cleEnvoi: "studio-exemple" });
    await locale("s3", "Texte du Studio 3", { rapatrieeLe: undefined, videoId: "v-03" });
    const { client, appels } = diffuseur([postChezDiffuseur("post-s1", "Modifié chez Zernio"), postChezDiffuseur("post-s2", "Modifié chez Zernio"), postChezDiffuseur("post-s3", "Modifié chez Zernio")]);
    injecterClientZernio(client);
    await sync();
    expect((await depots().publications.obtenir("s1"))?.texte).toBe("Texte du Studio");
    expect((await depots().publications.obtenir("s2"))?.texte).toBe("Texte du Studio 2");
    expect((await depots().publications.obtenir("s3"))?.texte).toBe("Texte du Studio 3");
    expect(appels.filter((a) => a.methode !== "GET")).toHaveLength(0);
  });
});
