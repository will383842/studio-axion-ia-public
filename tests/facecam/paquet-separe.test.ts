/** CODE-131 : le paquet des compositions peut être construit par un processus à part (réglage éteint par défaut). */
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { construirePaquetSepare, paquetPartage, paquetSepareActif, type EnfantPaquet } from "../../studio-rendu/src/paquet-separe";

function faux() {
  const e = new EventEmitter() as EventEmitter & { send: ReturnType<typeof vi.fn>; kill: ReturnType<typeof vi.fn> };
  e.send = vi.fn();
  e.kill = vi.fn(() => void e.emit("close", null, "SIGKILL"));
  const lancer = vi.fn(() => e as unknown as EnfantPaquet);
  return { e, lancer };
}

describe("CODE-131 · paquet construit à part", () => {
  it("éteint par défaut ; seul « 1 » l'allume", () => {
    expect(paquetSepareActif({})).toBe(false);
    expect(paquetSepareActif({ STUDIO_RENDU_PAQUET_SEPARE: "0" })).toBe(false);
    expect(paquetSepareActif({ STUDIO_RENDU_PAQUET_SEPARE: "1" })).toBe(true);
  });

  it("demande le paquet à l'enfant et rend son adresse", async () => {
    const { e, lancer } = faux();
    const p = construirePaquetSepare("entree.ts", undefined, { lancer });
    expect(e.send).toHaveBeenCalledWith({ type: "paquet", entree: "entree.ts" });
    e.emit("message", { type: "fini", serveUrl: "/tmp/paquet" });
    e.emit("close", 0, null);
    await expect(p).resolves.toBe("/tmp/paquet");
  });

  it("dit clairement l'échec, et il se réessaie", async () => {
    for (const finir of [
      (e: EventEmitter) => (e.emit("message", { type: "erreur", message: "module introuvable" }), e.emit("close", 1, null)),
      (e: EventEmitter) => e.emit("close", null, "SIGKILL"),
      (e: EventEmitter) => e.emit("error", new Error("fork impossible")),
    ]) {
      const { e, lancer } = faux();
      const p = construirePaquetSepare("entree.ts", undefined, { lancer });
      finir(e);
      await expect(p).rejects.toMatchObject({ erreur: { code: "indisponible", reessayable: true, message: expect.stringMatching(/paquet des compositions n'a pas pu être construit/) } });
    }
  });

  it("l'annulation tue l'enfant ; déjà annulé, aucun enfant n'est lancé", async () => {
    const { e, lancer } = faux();
    const c = new AbortController();
    const p = construirePaquetSepare("entree.ts", c.signal, { lancer });
    c.abort();
    await expect(p).rejects.toThrow(/arrêtée/);
    expect(e.kill).toHaveBeenCalledWith("SIGKILL");
    const autre = faux();
    await expect(construirePaquetSepare("entree.ts", c.signal, { lancer: autre.lancer })).rejects.toThrow(/arrêtée/);
    expect(autre.lancer).not.toHaveBeenCalled();
  });

  it("paquet partagé : un seul départ ; il n'est arrêté que quand plus personne ne l'attend", async () => {
    const signaux: AbortSignal[] = [];
    let finir: (v: string) => void = () => {};
    const obtenir = paquetPartage((signal) => {
      signaux.push(signal);
      return new Promise<string>((ok, ko) => {
        finir = ok;
        signal.addEventListener("abort", () => ko(new Error("tué")));
      });
    });
    const a = new AbortController();
    const b = new AbortController();
    const pa = obtenir(a.signal);
    const pb = obtenir(b.signal);
    expect(signaux).toHaveLength(1);
    a.abort();
    await expect(pa).rejects.toThrow(/arrêtée/);
    expect(signaux[0].aborted).toBe(false);
    b.abort();
    await expect(pb).rejects.toThrow(/arrêtée/);
    expect(signaux[0].aborted).toBe(true);
    // Après l'arrêt, la demande suivante repart ; une réussite reste en cache.
    const pc = obtenir();
    expect(signaux).toHaveLength(2);
    finir("/tmp/paquet");
    await expect(pc).resolves.toBe("/tmp/paquet");
    await expect(obtenir()).resolves.toBe("/tmp/paquet");
    expect(signaux).toHaveLength(2);
  });
});
