/** D14 : « Placer dans le calendrier » crée un créneau PAR compte, avec le bon compte ; sans compte stocké, comportement d'avant (V1-J). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ ajouterEntree: vi.fn(), planifier: vi.fn(), archiver: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("@/app/(studio)/calendrier/actions/ajouter", () => ({ ajouterEntree: m.ajouterEntree }));
vi.mock("@/app/(studio)/ecrire/stock/actions", () => ({ planifierEntreeStockAction: m.planifier, archiverEntreeStockAction: m.archiver, listerComptesStockAction: async () => [] }));

import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";
import type { MessageStock } from "@/domaine/stock-messages";
import { AVERTISSEMENT_COMPTE_PAR_DEFAUT, placerTexteDansCalendrier } from "@/components/ecrire/ListeStock";

const texte = (extra: Partial<MessageStock> = {}): MessageStock => ({ id: "stk-1", texte: "Un message", reseaux: ["linkedin", "facebook"], priorite: "normale", etat: "en-stock", creeLe: "2026-12-01T10:00:00Z", ...extra });
const CHOIX = { jour: "2099-01-05", heure: "09:00", reseau: "linkedin" as const };
let n = 0;
beforeEach(() => {
  vi.clearAllMocks();
  n = 0;
  m.ajouterEntree.mockImplementation(async () => ({ ok: true, donnees: { id: `manuel-${++n}` } }));
  m.planifier.mockResolvedValue({ ok: true, donnees: {} });
});

describe("D14 · placer avec le compte", () => {
  it("un compte stocké : un créneau sur CE compte, pas d'avertissement « compte par défaut »", async () => {
    const r = await placerTexteDansCalendrier(texte({ comptes: ["x:li:page"] }), CHOIX, "cle-1");
    expect(m.ajouterEntree).toHaveBeenCalledTimes(1);
    expect(m.ajouterEntree).toHaveBeenCalledWith(expect.objectContaining({ compteCible: "x:li:page", reseau: "linkedin" }));
    expect(r).toEqual({ ok: true, avertissement: "" });
    expect(m.planifier).toHaveBeenCalledWith("stk-1", "manuel-1");
  });
  it("deux comptes : deux créneaux frères, chacun avec son compte et sa propre clé de rejeu", async () => {
    await placerTexteDansCalendrier(texte(), { ...CHOIX, comptes: ["x:li:page", "x:li:profil"] }, "cle-1");
    const appels = m.ajouterEntree.mock.calls.map((c) => c[0]);
    expect(appels.map((a) => a.compteCible)).toEqual(["x:li:page", "x:li:profil"]);
    expect(new Set(appels.map((a) => a.cle)).size).toBe(2);
    expect(m.planifier).toHaveBeenCalledTimes(1);
    expect(m.planifier).toHaveBeenCalledWith("stk-1", "manuel-1");
  });
  it("sans compte stocké ni coché : compte par défaut et avertissement, comme avant", async () => {
    const r = await placerTexteDansCalendrier(texte(), CHOIX, "cle-1");
    expect(m.ajouterEntree).toHaveBeenCalledWith(expect.objectContaining({ compteCible: COMPTE_PAR_DEFAUT, cle: "cle-1" }));
    expect(r).toEqual({ ok: true, avertissement: AVERTISSEMENT_COMPTE_PAR_DEFAUT });
  });
  it("un compte Facebook stocké n'est pas utilisé pour un placement LinkedIn", async () => {
    await placerTexteDansCalendrier(texte({ comptes: ["x:fb:2", "x:li:page"] }), CHOIX, "cle-1");
    expect(m.ajouterEntree.mock.calls.map((c) => c[0].compteCible)).toEqual(["x:li:page"]);
  });
  it("un créneau refusé (date passée) : rien n'est lié au texte, aucun autre créneau créé", async () => {
    m.ajouterEntree.mockResolvedValueOnce({ ok: false, aConfirmer: "passe", message: "À confirmer." });
    const r = await placerTexteDansCalendrier(texte(), { ...CHOIX, comptes: ["x:li:page", "x:li:profil"] }, "cle-1");
    expect(r).toMatchObject({ ok: false, aConfirmer: "passe" });
    expect(m.ajouterEntree).toHaveBeenCalledTimes(1);
    expect(m.planifier).not.toHaveBeenCalled();
  });
});
