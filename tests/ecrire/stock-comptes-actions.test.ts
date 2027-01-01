/** D14 : l'action de création vérifie les comptes contre les canaux enregistrés, rejoue sans doublon, n'écrit rien sur refus. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => undefined }));
let canaux: unknown = null;
vi.mock("@/services/comptes-envoi-zernio", async (o) => ({ ...(await o<typeof import("@/services/comptes-envoi-zernio")>()), canauxZernioEnregistres: async () => canaux }));

const canal = (id: string, service: string, nom = id) => ({ id, organisationId: "o", nom, service });
beforeEach(() => {
  canaux = { lusLe: "x", canaux: [canal("x:li:page", "linkedin", "Axion IA"), canal("x:li:profil", "linkedin", "Prénom Test"), canal("x:fb:2", "facebook"), canal("ig-1", "instagram")] };
});
const base = { texte: "Message d'essai D14", reseaux: ["linkedin" as const], priorite: "normale" as const };

describe("D14 · creerEntreeStockAction avec comptes", () => {
  it("compte connu, bon réseau : enregistré avec ses comptes", async () => {
    const { creerEntreeStockAction } = await import("@/app/(studio)/ecrire/stock/actions");
    const r = await creerEntreeStockAction({ ...base, comptes: ["x:li:page"], cle: "d14-ok" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.donnees.comptes).toEqual(["x:li:page"]);
  });
  it("compte inconnu des canaux : refus « Compte inconnu. », rien d'écrit", async () => {
    const { creerEntreeStockAction } = await import("@/app/(studio)/ecrire/stock/actions");
    const { depots } = await import("@/services/_commun");
    const avant = (await depots().stockMessages.lister()).length;
    const r = await creerEntreeStockAction({ ...base, comptes: ["x:li:fantome"], cle: "d14-inconnu" });
    expect(r).toMatchObject({ ok: false, message: "Compte inconnu." });
    expect((await depots().stockMessages.lister()).length).toBe(avant);
  });
  it("compte d'un autre réseau que ceux du message, ou d'un réseau sans plusieurs comptes : refus", async () => {
    const { creerEntreeStockAction } = await import("@/app/(studio)/ecrire/stock/actions");
    expect((await creerEntreeStockAction({ ...base, comptes: ["x:fb:2"], cle: "d14-autre-reseau" })).ok).toBe(false);
    expect((await creerEntreeStockAction({ ...base, reseaux: ["instagram"], comptes: ["ig-1"], cle: "d14-insta" })).ok).toBe(false);
  });
  it("canaux jamais lus : un compte est refusé, un texte sans compte passe comme avant", async () => {
    canaux = null;
    const { creerEntreeStockAction } = await import("@/app/(studio)/ecrire/stock/actions");
    expect((await creerEntreeStockAction({ ...base, comptes: ["x:li:page"], cle: "d14-null-1" })).ok).toBe(false);
    expect((await creerEntreeStockAction({ ...base, cle: "d14-null-2" })).ok).toBe(true);
  });
  it("rejeu : mêmes comptes (dans un autre ordre) → même entrée ; comptes différents → refus sans écriture", async () => {
    const { creerEntreeStockAction } = await import("@/app/(studio)/ecrire/stock/actions");
    const { depots } = await import("@/services/_commun");
    const r1 = await creerEntreeStockAction({ ...base, comptes: ["x:li:page", "x:li:profil"], cle: "d14-rejeu" });
    const avant = (await depots().stockMessages.lister()).length;
    const r2 = await creerEntreeStockAction({ ...base, comptes: ["x:li:profil", "x:li:page"], cle: "d14-rejeu" });
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok && r2.ok) expect(r2.donnees.id).toBe(r1.donnees.id);
    const r3 = await creerEntreeStockAction({ ...base, comptes: ["x:li:page"], cle: "d14-rejeu" });
    expect(r3.ok).toBe(false);
    expect((await depots().stockMessages.lister()).length).toBe(avant);
  });
  it("une entrée créée avant D14 (sans comptes) se rejoue à l'identique sans comptes", async () => {
    const { creerEntreeStockAction } = await import("@/app/(studio)/ecrire/stock/actions");
    const r1 = await creerEntreeStockAction({ ...base, cle: "d14-ancien" });
    const r2 = await creerEntreeStockAction({ ...base, cle: "d14-ancien" });
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok) expect("comptes" in r1.donnees).toBe(false);
  });
  it("listerComptesStockAction : les comptes LinkedIn et Facebook seulement, sans lever", async () => {
    const { listerComptesStockAction } = await import("@/app/(studio)/ecrire/stock/actions");
    expect((await listerComptesStockAction()).map((c) => c.id)).toEqual(["x:li:page", "x:li:profil", "x:fb:2"]);
    canaux = null;
    expect(await listerComptesStockAction()).toEqual([]);
  });
});
