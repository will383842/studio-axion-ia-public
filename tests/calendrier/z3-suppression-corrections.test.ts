import { describe, expect, it, vi } from "vitest";
import { ecarterDoublonsEnvoi } from "@/domaine/doublon-envoi";
import type { Publication } from "@/domaine/types";
import { ErreurZernio } from "@/fournisseurs/publication/zernio-erreurs";
import { PHRASES_SUPPRESSION, supprimerEntree, type DepsSuppression } from "@/services/supprimer-entree";

const base = (o: Partial<Publication> = {}): Publication =>
  ({ id: "p1", reseau: "instagram", statut: "programmee", via: "zernio", date: "2026-12-10T10:00:00.000Z", texte: "t", idExterne: "z1", cleEnvoi: "studio-aaa", canalId: "c1", creeLe: "x", modifieLe: "x", ...o }) as Publication;

type Retrait = { etat: "retire" | "refuse" | "a-verifier"; raison: string };
function deps(p: Publication | null, o: { retirer?: () => Promise<Retrait>; lirePost?: () => Promise<unknown>; autres?: Publication[] } = {}) {
  const ecrit: { id: string; m: Partial<Publication> }[] = [];
  const retirer = vi.fn(o.retirer ?? (async (): Promise<Retrait> => ({ etat: "retire", raison: "ok" })));
  const lirePost = vi.fn(o.lirePost ?? (async () => ({})));
  const d: DepsSuppression = {
    publication: async () => p,
    ecrire: async (id, m) => void ecrit.push({ id, m }),
    client: { retirer, lirePost: lirePost as never },
    autresLignesDuPost: async () => o.autres ?? [],
    maintenant: () => "2026-12-03T10:00:00.000Z",
  };
  return { d, ecrit, retirer, lirePost };
}

describe("Z3 · 1 : envoi sans idExterne (réponse perdue)", () => {
  for (const etat of ["en-cours", "a-verifier", "envoye"] as const) {
    it(`${etat}, cleEnvoi rempli, idExterne vide : rien retiré, rien écrit`, async () => {
      const { d, ecrit, retirer } = deps(base({ idExterne: undefined, etatEnvoi: etat }));
      const r = await supprimerEntree(d, "p1");
      expect(r).toEqual({ ok: false, message: PHRASES_SUPPRESSION.desaccord });
      expect(ecrit).toHaveLength(0);
      expect(retirer).not.toHaveBeenCalled();
    });
  }
});

describe("Z3 · 2 : ligne en double cachée", () => {
  it("(a) les autres lignes du même post reçoivent aussi retireeLe", async () => {
    const autre = base({ id: "p2", rapatrieeLe: "x" });
    const { d, ecrit } = deps(base({ rapatrieeLe: "x" }), { autres: [autre] });
    expect((await supprimerEntree(d, "p1")).ok).toBe(true);
    expect(ecrit.map((e) => e.id)).toEqual(["p1", "p2"]);
    expect(ecrit[1].m.retireeLe).toBeTruthy();
  });
  it("(b) post introuvable chez le diffuseur : retrait local confirmé, sans retirer()", async () => {
    const { d, ecrit, retirer } = deps(base(), { lirePost: async () => { throw new ErreurZernio("introuvable", "404"); } });
    const r = await supprimerEntree(d, "p1");
    expect(r).toEqual({ ok: true, message: PHRASES_SUPPRESSION.faiteLocale });
    expect(retirer).not.toHaveBeenCalled();
    expect(ecrit[0].m.retireeLe).toBeTruthy();
  });
  it("(b) lecture impossible (autre erreur) : l'entrée reste", async () => {
    const { d, ecrit } = deps(base(), { lirePost: async () => { throw new Error("réseau"); } });
    expect((await supprimerEntree(d, "p1")).ok).toBe(false);
    expect(ecrit.some((e) => e.m.retireeLe)).toBe(false);
  });
});

describe("Z3 · 4 : garder ne touche pas etatEnvoi", () => {
  it("refus de suppression d'une publication « envoyé » : etatEnvoi laissé tel quel", async () => {
    const { d, ecrit } = deps(base({ etatEnvoi: "envoye" }), { retirer: async () => ({ etat: "refuse", raison: "déjà parti" }) });
    expect((await supprimerEntree(d, "p1")).ok).toBe(false);
    expect(ecrit).toHaveLength(1);
    expect("etatEnvoi" in ecrit[0].m).toBe(false);
    expect(ecrit[0].m.erreur).toBeTruthy();
  });
});

describe("Z3 · 5 : envoi coupé", () => {
  it("message dédié, rien supprimé", async () => {
    const { d, ecrit } = deps(base(), { lirePost: async () => { throw new ErreurZernio("envoi-coupe", "coupé"); } });
    const r = await supprimerEntree(d, "p1");
    expect(r).toEqual({ ok: false, message: PHRASES_SUPPRESSION.envoiCoupe });
    expect(PHRASES_SUPPRESSION.envoiCoupe).toBe("L'envoi vers le diffuseur est coupé par un réglage : rien n'a été supprimé.");
    expect(ecrit.some((e) => e.m.retireeLe)).toBe(false);
  });
  it("envoi coupé levé par retirer()", async () => {
    const { d } = deps(base(), { retirer: async () => { throw new ErreurZernio("envoi-coupe", "coupé"); } });
    expect((await supprimerEntree(d, "p1")).message).toBe(PHRASES_SUPPRESSION.envoiCoupe);
  });
});

describe("Z3 · 6 : essai refusé côté serveur", () => {
  it("via simulation : refus, aucune écriture, aucun appel", async () => {
    const { d, ecrit, retirer, lirePost } = deps(base({ via: "simulation", idExterne: undefined }));
    const r = await supprimerEntree(d, "p1");
    expect(r.ok).toBe(false);
    expect(ecrit).toHaveLength(0);
    expect(retirer).not.toHaveBeenCalled();
    expect(lirePost).not.toHaveBeenCalled();
  });
});

describe("Z3 · 7 : doublon sans canalId", () => {
  const rap = (id: string, canalId?: string) => ({ id, reseau: "instagram" as const, via: "zernio" as const, statut: "programmee" as const, idExterne: "z1", rapatrieeLe: "2026-12-01T00:00:00Z", canalId, date: "2026-12-10T10:00:00Z" });
  it("deux lignes sans canalId restent visibles", () => {
    expect(ecarterDoublonsEnvoi([rap("a"), rap("b")], [])).toHaveLength(2);
  });
  it("avec canalId, une seule (la première par id)", () => {
    expect(ecarterDoublonsEnvoi([rap("b", "c"), rap("a", "c")], []).map((p) => p.id)).toEqual(["a"]);
  });
});
