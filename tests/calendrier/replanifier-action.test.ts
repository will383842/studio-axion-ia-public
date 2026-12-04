import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import { replanifierPublicationAction } from "../../src/app/(studio)/calendrier/actions/replanifier";
import { CODES_REPLANIFICATION } from "../../src/domaine/calendrier/codes-replanification";

const revalide = vi.hoisted(() => ({ appels: [] as string[] }));
const service = vi.hoisted(() => ({ replanifierPublicationServeur: vi.fn() }));
const auth = vi.hoisted(() => ({ exigerSession: vi.fn(async () => ({ id: "s1" })) }));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => void revalide.appels.push(p), revalidateTag: () => undefined }));
vi.mock("@/services/auth", () => auth);
vi.mock("@/services/replanifier-publication", () => service);

const CLE = "publication:pub_1|linkedin";

beforeEach(() => {
  revalide.appels.length = 0;
  service.replanifierPublicationServeur.mockReset();
  auth.exigerSession.mockClear();
  auth.exigerSession.mockImplementation(async () => ({ id: "s1" }));
});

describe("replanifierPublicationAction", () => {
  it("exige la session avant tout", async () => {
    auth.exigerSession.mockImplementationOnce(async () => {
      throw new Error("pas de session");
    });
    await expect(replanifierPublicationAction(CLE, "2026-12-10", "09:30", "cle-1")).rejects.toThrow("pas de session");
    expect(service.replanifierPublicationServeur).not.toHaveBeenCalled();
  });

  it("succès : transmet jour, heure, clé, réseau ; rafraîchit /calendrier", async () => {
    service.replanifierPublicationServeur.mockResolvedValue({ ok: true, etat: "replanifie", message: "Déplacée.", publicationId: "pub_1", date: "2026-12-10T08:30:00Z" });
    const r = await replanifierPublicationAction(CLE, "2026-12-10", "09:30", "cle-1");
    expect(r).toEqual({ ok: true, donnees: { message: "Déplacée.", date: "2026-12-10T08:30:00Z" } });
    expect(service.replanifierPublicationServeur).toHaveBeenCalledWith({ publicationId: "pub_1", reseau: "linkedin", jour: "2026-12-10", heure: "09:30", cleFormulaire: "cle-1" });
    expect(revalide.appels).toEqual(["/calendrier"]);
  });

  it.each(["pas une clé", "", "publication:|linkedin", "publication:pub_1|inconnu"])("clé illisible %j : refus, service jamais appelé", async (cle) => {
    const r = await replanifierPublicationAction(cle, "2026-12-10", "09:30", "cle-1");
    expect(r).toMatchObject({ ok: false, code: CODES_REPLANIFICATION.refuse });
    expect(service.replanifierPublicationServeur).not.toHaveBeenCalled();
  });

  it("clé de créneau : refusée (elle garde CAL-23)", async () => {
    const r = await replanifierPublicationAction("creneau:cre_1|linkedin", "2026-12-10", "09:30", "cle-1");
    expect(r).toMatchObject({ ok: false, code: "REPLANIFICATION_REFUSEE" });
    expect(service.replanifierPublicationServeur).not.toHaveBeenCalled();
  });

  it.each(["", "avec espace", "x".repeat(65)])("clé de formulaire %j : refus", async (cleFormulaire) => {
    const r = await replanifierPublicationAction(CLE, "2026-12-10", "09:30", cleFormulaire);
    expect(r).toMatchObject({ ok: false, code: "REPLANIFICATION_REFUSEE" });
    expect(service.replanifierPublicationServeur).not.toHaveBeenCalled();
  });

  it.each([
    ["refuse", "REPLANIFICATION_REFUSEE"],
    ["conflit", "REPLANIFICATION_CONFLIT"],
    ["a-verifier", "REPLANIFICATION_A_VERIFIER"],
  ])("état %s : code %s et message du service", async (etat, code) => {
    service.replanifierPublicationServeur.mockResolvedValue({ ok: false, etat, message: "Phrase claire." });
    const r = await replanifierPublicationAction(CLE, "2026-12-10", "09:30", "cle-1");
    expect(r).toMatchObject({ ok: false, code, message: "Phrase claire." });
    expect(revalide.appels).toEqual([]);
  });

  it("refus avec écritures faites : la page est rafraîchie", async () => {
    service.replanifierPublicationServeur.mockResolvedValue({ ok: false, etat: "a-verifier", message: "x", ecritures: true });
    await replanifierPublicationAction(CLE, "2026-12-10", "09:30", "cle-1");
    expect(revalide.appels).toEqual(["/calendrier"]);
  });
});
