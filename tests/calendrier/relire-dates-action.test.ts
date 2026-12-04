/**
 * Lot 9 · la VRAIE action serveur `relireDatesAction` : session exigée, entrée validée, résultat relayé, frein côté serveur.
 * Session et dépôts en mémoire ; seul le service de synchronisation est remplacé par un espion (aucun appel réel au diffuseur).
 */
import { hash } from "@node-rs/argon2";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
const synchroniser = vi.fn();
vi.mock("@/services/zernio", () => ({ synchroniserEtatsZernio: (o: unknown) => synchroniser(o) }));

const { reinitialiserDepots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { relireDatesAction } = await import("@/app/(studio)/calendrier/actions/relire-dates");
const { reinitialiserFreinRelecture, RELECTURES_MAX_PAR_MINUTE } = await import("@/domaine/calendrier/frein-relecture");
const MDP = "essai-lot9-action-123";

beforeAll(async () => {
  process.env.SESSION_SECRET = "s".repeat(48);
  const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
});

beforeEach(() => {
  reinitialiserDepots();
  reinitialiserRequete();
  reinitialiserFreinRelecture();
  synchroniser.mockReset();
  synchroniser.mockResolvedValue({ lues: 1, changees: 0, datesChangees: 2 });
});

describe("sans session", () => {
  it("refus : redirection vers la connexion, aucun appel au service", async () => {
    await expect(relireDatesAction(["p1"])).rejects.toMatchObject({ vers: "/connexion" });
    expect(synchroniser).not.toHaveBeenCalled();
  });
});

describe("avec session", () => {
  beforeEach(async () => {
    await auth.seConnecter(MDP, false);
  });

  const invalides: [string, unknown][] = [
    ["une chaîne", "x"],
    ["un nombre dans la liste", [1]],
    ["une chaîne vide dans la liste", [""]],
    ["21 ids", Array.from({ length: 21 }, (_, i) => `p${i}`)],
    ["un id de 201 caractères", ["a".repeat(201)]],
  ];
  it.each(invalides)("%s : ENTREE_INVALIDE, aucun appel au service", async (_nom, entree) => {
    const r = await relireDatesAction(entree);
    expect(r).toMatchObject({ ok: false, code: "ENTREE_INVALIDE" });
    expect(synchroniser).not.toHaveBeenCalled();
  });

  it("liste vide : 0 tout de suite, sans appel", async () => {
    const r = await relireDatesAction([]);
    expect(r).toEqual({ ok: true, donnees: { datesChangees: 0 } });
    expect(synchroniser).not.toHaveBeenCalled();
  });

  it("liste valide : datesChangees relayé, relecture ciblée forcée", async () => {
    const r = await relireDatesAction(["p1", "p2"]);
    expect(r).toEqual({ ok: true, donnees: { datesChangees: 2 } });
    expect(synchroniser).toHaveBeenCalledTimes(1);
    expect(synchroniser).toHaveBeenCalledWith({ force: true, ids: ["p1", "p2"] });
  });

  it("20 ids exactement et id de 200 caractères : acceptés", async () => {
    const r = await relireDatesAction([...Array.from({ length: 19 }, (_, i) => `p${i}`), "a".repeat(200)]);
    expect(r.ok).toBe(true);
    expect(synchroniser).toHaveBeenCalledTimes(1);
  });

  it("frein : au-delà du plafond par minute, 0 sans appel au service", async () => {
    for (let i = 0; i < RELECTURES_MAX_PAR_MINUTE; i++) await relireDatesAction([`p${i}`]);
    expect(synchroniser).toHaveBeenCalledTimes(RELECTURES_MAX_PAR_MINUTE);
    const r = await relireDatesAction(["suivant"]);
    expect(r).toEqual({ ok: true, donnees: { datesChangees: 0 } });
    expect(synchroniser).toHaveBeenCalledTimes(RELECTURES_MAX_PAR_MINUTE);
  });

  it("frein : une entrée invalide ou vide ne consomme pas de jeton", async () => {
    for (let i = 0; i < 10; i++) await relireDatesAction([]);
    for (let i = 0; i < 10; i++) await relireDatesAction("x");
    const r = await relireDatesAction(["p1"]);
    expect(r).toEqual({ ok: true, donnees: { datesChangees: 2 } });
  });
});
