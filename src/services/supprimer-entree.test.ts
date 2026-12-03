import { describe, expect, it, vi } from "vitest";
import type { Publication } from "@/domaine/types";
import { signalDesaccord, supprimerEntree, type DepsSuppression } from "./supprimer-entree";

const base = (o: Partial<Publication> = {}): Publication =>
  ({ id: "p1", reseau: "instagram", statut: "programmee", via: "zernio", date: "2026-12-10T10:00:00.000Z", texte: "t", idExterne: "z1", cleEnvoi: "studio-aaa", creeLe: "x", modifieLe: "x", ...o }) as Publication;

type Retrait = { etat: "retire" | "refuse" | "a-verifier"; raison: string };
function deps(p: Publication | null, retirer: ReturnType<typeof vi.fn<() => Promise<Retrait>>> = vi.fn(async (): Promise<Retrait> => ({ etat: "retire", raison: "ok" })), lirePost = vi.fn(async () => ({}))) {
  const ecrit: Partial<Publication>[] = [];
  const d: DepsSuppression = {
    publication: async () => p,
    ecrire: async (_id, m) => void ecrit.push(m),
    client: { retirer, lirePost: lirePost as never },
    maintenant: () => "2026-12-03T10:00:00.000Z",
  };
  return { d, ecrit, retirer, lirePost };
}

describe("supprimerEntree", () => {
  it("supprime chez Zernio puis retire l'entrée, une seule", async () => {
    const { d, ecrit, retirer } = deps(base());
    const r = await supprimerEntree(d, "p1");
    expect(r.ok).toBe(true);
    expect(retirer).toHaveBeenCalledTimes(1);
    expect(ecrit).toHaveLength(1);
    expect(ecrit[0].retireeLe).toBeTruthy();
  });
  it("sans post chez Zernio : retrait local, aucun appel", async () => {
    const { d, ecrit, retirer } = deps(base({ idExterne: undefined, cleEnvoi: undefined, via: "manuel" }));
    expect((await supprimerEntree(d, "p1")).ok).toBe(true);
    expect(retirer).not.toHaveBeenCalled();
    expect(ecrit[0].retireeLe).toBeTruthy();
  });
  it("échec chez Zernio : l'entrée reste, avec une raison lisible", async () => {
    const { d, ecrit } = deps(base(), vi.fn(async (): Promise<Retrait> => ({ etat: "refuse", raison: "déjà parti" })));
    const r = await supprimerEntree(d, "p1");
    expect(r.ok).toBe(false);
    expect(ecrit.some((m) => m.retireeLe)).toBe(false);
    expect(ecrit[0].etatEnvoi).toBeUndefined();
    expect(ecrit[0].erreur).toMatch(/Zernio|diffuseur/i);
  });
  it("erreur réseau : l'entrée reste", async () => {
    const { d, ecrit } = deps(base(), vi.fn(async (): Promise<Retrait> => { throw new Error("réseau"); }));
    expect((await supprimerEntree(d, "p1")).ok).toBe(false);
    expect(ecrit.some((m) => m.retireeLe)).toBe(false);
  });
  it("refuse une publication déjà publiée", async () => {
    const { d, ecrit, retirer } = deps(base({ statut: "publiee" }));
    expect((await supprimerEntree(d, "p1")).ok).toBe(false);
    expect(retirer).not.toHaveBeenCalled();
    expect(ecrit).toHaveLength(0);
  });
});

describe("signalDesaccord", () => {
  it("raison lisible si à vérifier, rien sinon", () => {
    expect(signalDesaccord(base({ etatEnvoi: "a-verifier" }))?.raison).toMatch(/diffuseur/i);
    expect(signalDesaccord(base({ etatEnvoi: "a-verifier", erreur: "Refusé" }))?.raison).toBe("Refusé");
    expect(signalDesaccord(base())).toBeNull();
    expect(signalDesaccord(base({ etatEnvoi: "a-verifier", retireeLe: "x" }))).toBeNull();
  });
});
