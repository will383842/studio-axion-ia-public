/** D7 : `replanifierPublication` sur une rapatriée programmée : Zernio replanifie → un seul lot local ; Zernio refuse → aucune écriture. */
import { describe, expect, it, vi } from "vitest";
import type { LotEcritures } from "@/domaine/depots";
import type { Publication } from "@/domaine/types";
import { replanifierPublication, type DepsReplanification } from "@/services/replanifier-publication";

const MAINTENANT = new Date("2026-12-03T10:00:00Z");
const CLE = "a".repeat(64);
const ancien = "2026-12-01T00:00:00Z";
const rapatriee = { id: "pub_1", reseau: "linkedin", statut: "programmee", via: "zernio", date: "2026-12-05T08:30:00Z", texte: "T", idExterne: "post-1", etatEnvoi: "envoye", cleEnvoi: CLE, rapatrieeLe: ancien, origineDiffuseur: "studio", creeLe: ancien, modifieLe: ancien } as Publication;

function monde(reponse: unknown) {
  const lots: LotEcritures[] = [];
  const marques: Record<string, string> = {};
  const replanifier = vi.fn(async () => reponse as never);
  const deps = {
    publication: async (id: string) => (id === rapatriee.id ? rapatriee : null),
    envoiDeLaPublication: async () => null,
    creneau: async () => null,
    creneauxDeSource: async () => [],
    envoisDuCreneau: async () => [],
    zernio: { replanifier },
    appliquer: async (lot: LotEcritures) => void lots.push(lot),
    etats: { lire: async (c: string) => marques[c], noter: async (c: string, v: string) => void (marques[c] = v) },
    notifier: async () => undefined,
    maintenant: () => MAINTENANT,
  } as unknown as DepsReplanification;
  return { deps, lots, replanifier };
}
const demande = { publicationId: "pub_1", reseau: "linkedin" as const, jour: "2026-12-10", heure: "09:30", cleFormulaire: "cle-1" };

describe("rapatriée programmée par le Studio", () => {
  it("Zernio replanifie : un seul lot local, publication à la nouvelle date", async () => {
    const m = monde({ etat: "replanifie", post: { _id: "post-1", status: "scheduled", platforms: [] } });
    const r = await replanifierPublication(m.deps, demande);
    expect(r).toMatchObject({ ok: true, etat: "replanifie" });
    expect(m.replanifier).toHaveBeenCalledTimes(1);
    expect(m.lots).toHaveLength(1);
    const p = m.lots[0].enregistrer.find((e) => e.collection === "publications")!.entite as Publication;
    expect(p.date).toBe("2026-12-10T08:30:00.000Z");
  });
  it("Zernio refuse : aucune écriture", async () => {
    const m = monde({ etat: "refuse", raison: "Validation failed." });
    const r = await replanifierPublication(m.deps, demande);
    expect(r).toMatchObject({ ok: false });
    expect(m.lots).toHaveLength(0);
  });
  it("origine externe (créée dans Zernio) : refus avant tout appel Zernio", async () => {
    const m = monde({ etat: "replanifie", post: { _id: "post-1", status: "scheduled", platforms: [] } });
    const externe = { ...rapatriee, origineDiffuseur: "externe" } as Publication;
    m.deps.publication = async () => externe;
    const r = await replanifierPublication(m.deps, demande);
    expect(r).toMatchObject({ ok: false });
    expect(m.replanifier).not.toHaveBeenCalled();
    expect(m.lots).toHaveLength(0);
  });
});
