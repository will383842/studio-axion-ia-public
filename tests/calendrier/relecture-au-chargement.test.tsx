/**
 * Lot 9 · RelectureAuChargement : une relecture par plage, 20 ids au plus, rafraîchit seulement si une date a changé,
 * silencieuse en cas d'échec, pas de nouvelle relecture avant 2 minutes. Et l'action serveur : session exigée, entrée validée.
 * Sans DOM ; aucun appel réel.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const relireDatesAction = vi.fn();
vi.mock("@/app/(studio)/calendrier/actions/relire-dates", () => ({ relireDatesAction: (i: unknown) => relireDatesAction(i) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const { monter } = await import("../aides/crochets-factices");
const { relireDatesVisibles, RelectureAuChargement, DELAI_RELECTURE_MS } = await import("@/components/calendrier/RelectureAuChargement");

let n = 0;
const ids = (k: number, prefixe = `s${++n}`) => Array.from({ length: k }, (_, i) => `${prefixe}-${i}`);
const T = 1_000_000;

beforeEach(() => relireDatesAction.mockReset());

describe("relireDatesVisibles", () => {
  it("appelle l'action UNE fois, rafraîchit si une date a changé", async () => {
    relireDatesAction.mockResolvedValue({ ok: true, donnees: { datesChangees: 1 } });
    const rafraichir = vi.fn();
    const liste = ids(3);
    await relireDatesVisibles(liste, rafraichir, T);
    expect(relireDatesAction).toHaveBeenCalledTimes(1);
    expect(relireDatesAction).toHaveBeenCalledWith(liste);
    expect(rafraichir).toHaveBeenCalledTimes(1);
  });

  it("aucune date changée : pas de rafraîchissement", async () => {
    relireDatesAction.mockResolvedValue({ ok: true, donnees: { datesChangees: 0 } });
    const rafraichir = vi.fn();
    await relireDatesVisibles(ids(2), rafraichir, T);
    expect(rafraichir).not.toHaveBeenCalled();
  });

  it("au plus 20 ids envoyés", async () => {
    relireDatesAction.mockResolvedValue({ ok: true, donnees: { datesChangees: 0 } });
    await relireDatesVisibles(ids(30), vi.fn(), T);
    expect(relireDatesAction.mock.calls[0][0]).toHaveLength(20);
  });

  it("aucun id : aucun appel", async () => {
    await relireDatesVisibles([], vi.fn(), T);
    expect(relireDatesAction).not.toHaveBeenCalled();
  });

  it("silencieux en cas d'échec (refus ou exception)", async () => {
    const rafraichir = vi.fn();
    relireDatesAction.mockResolvedValueOnce({ ok: false, message: "non" });
    await expect(relireDatesVisibles(ids(1), rafraichir, T)).resolves.toBeUndefined();
    relireDatesAction.mockRejectedValueOnce(new Error("réseau"));
    await expect(relireDatesVisibles(ids(1), rafraichir, T)).resolves.toBeUndefined();
    expect(rafraichir).not.toHaveBeenCalled();
  });

  it("pas de nouvelle relecture avant 2 minutes pour la même plage, puis oui", async () => {
    relireDatesAction.mockResolvedValue({ ok: true, donnees: { datesChangees: 0 } });
    const liste = ids(2);
    await relireDatesVisibles(liste, vi.fn(), T);
    await relireDatesVisibles(liste, vi.fn(), T + DELAI_RELECTURE_MS - 1);
    expect(relireDatesAction).toHaveBeenCalledTimes(1);
    await relireDatesVisibles(liste, vi.fn(), T + DELAI_RELECTURE_MS);
    expect(relireDatesAction).toHaveBeenCalledTimes(2);
  });

  it("une autre plage se relit tout de suite", async () => {
    relireDatesAction.mockResolvedValue({ ok: true, donnees: { datesChangees: 0 } });
    await relireDatesVisibles(ids(2), vi.fn(), T);
    await relireDatesVisibles(ids(2), vi.fn(), T);
    expect(relireDatesAction).toHaveBeenCalledTimes(2);
  });
});

describe("RelectureAuChargement", () => {
  it("ne rend rien", () => {
    const m = monter(RelectureAuChargement, { ids: ["a"] });
    expect(m.rendre()).toBeNull();
  });
});
