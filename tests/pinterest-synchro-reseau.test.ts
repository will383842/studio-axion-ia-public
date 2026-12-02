/**
 * Synchro Zernio · une publication PINTEREST dont l'état change ne fait pas lever la synchro
 * (« Réseau inconnu : pinterest » venait de obtenirReseau, qui ne connaît que le registre vidéo).
 * Faux client uniquement : aucun appel réel, données fictives.
 */
import { hash } from "@node-rs/argon2";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "./helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const MDP = "essai-pinterest-synchro-123";

beforeAll(async () => {
  process.env.SESSION_SECRET = "s".repeat(48);
  const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
});

const { injecterClientZernio, synchroniserEtatsZernio } = await import("@/services/zernio");
const { creerFauxClientZernio } = await import("./zernio/aides/faux-zernio");

const T0 = Date.parse("2026-11-11T08:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  injecterClientZernio(null);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("fetch interdit")));
  await auth.seConnecter(MDP, false);
});

describe("Synchro Zernio · Pinterest", () => {
  it("post introuvable chez Zernio : la publication Pinterest passe « a-verifier » sans lever", async () => {
    await depots().publications.enregistrer({
      id: "pz_pin", visuelId: "vis_pin", reseau: "pinterest", statut: "programmee", via: "zernio", date: iso(T0 - 48 * 3600_000), texte: "Épingle fictive",
      idExterne: "exemple-post-pin", canalId: "exemple-compte-pin", cleEnvoi: "c".repeat(64), etatEnvoi: "envoye",
      envoiCommenceLe: iso(T0 - 72 * 3600_000), creeLe: iso(T0 - 72 * 3600_000), modifieLe: iso(T0 - 72 * 3600_000),
    } as never);
    const { client } = creerFauxClientZernio(() => ({ statut: 404, corps: { error: "introuvable" } }));
    injecterClientZernio(client);
    await expect(synchroniserEtatsZernio({ force: true, instant: T0 })).resolves.toBeDefined();
    expect((await depots().publications.obtenir("pz_pin"))?.etatEnvoi).toBe("a-verifier");
  });
});
