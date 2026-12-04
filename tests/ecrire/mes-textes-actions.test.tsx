/**
 * V1-J : « Mes textes » — « Placer dans le calendrier » et « Archiver » sont branchés.
 * Le stock ne garde que le réseau : le texte est placé sur le compte par défaut, avec un avertissement visible.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  ajouterEntree: vi.fn(),
  planifier: vi.fn(),
  archiver: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh, push: () => undefined }) }));
vi.mock("@/app/(studio)/calendrier/actions/ajouter", () => ({ ajouterEntree: m.ajouterEntree }));
vi.mock("@/app/(studio)/ecrire/stock/actions", () => ({ planifierEntreeStockAction: m.planifier, archiverEntreeStockAction: m.archiver }));

import { COMPTE_PAR_DEFAUT } from "@/domaine/plan-editorial/compte-par-defaut";
import type { MessageStock } from "@/domaine/stock-messages";
import { ListeStock, archiverTexteStock, placerTexteDansCalendrier } from "@/components/ecrire/ListeStock";

const texte = (extra: Partial<MessageStock> = {}): MessageStock => ({ id: "stk-1", texte: "Un message à faire passer", reseaux: ["linkedin"], priorite: "normale", etat: "en-stock", creeLe: "2026-12-01T10:00:00Z", ...extra });
const CHOIX = { jour: "2099-01-05", heure: "09:00", reseau: "linkedin" as const };

beforeEach(() => {
  vi.clearAllMocks();
  m.ajouterEntree.mockResolvedValue({ ok: true, donnees: { id: "manuel-abc" } });
  m.planifier.mockResolvedValue({ ok: true, donnees: {} });
  m.archiver.mockResolvedValue({ ok: true, donnees: {} });
});

describe("V1-J · Mes textes", () => {
  it("chaque texte à placer montre « Placer dans le calendrier » et « Archiver »", () => {
    const html = renderToStaticMarkup(<ListeStock entrees={[texte()]} />);
    expect(html).toContain("Placer dans le calendrier");
    expect(html).toContain("Archiver");
  });

  it("placer : crée l'entrée sur le compte par défaut, puis lie le texte à ce créneau, avec l'avertissement", async () => {
    const r = await placerTexteDansCalendrier(texte(), CHOIX, "cle-1");
    expect(m.ajouterEntree).toHaveBeenCalledWith(expect.objectContaining({ jour: "2099-01-05", heure: "09:00", reseau: "linkedin", compteCible: COMPTE_PAR_DEFAUT, cle: "cle-1", textes: { linkedin: { texte: "Un message à faire passer", premierCommentaire: "" } } }));
    expect(m.planifier).toHaveBeenCalledWith("stk-1", "manuel-abc");
    expect(r.ok).toBe(true);
    expect(r.ok && r.avertissement).toMatch(/compte par défaut/i);
  });

  it("une date passée ou voisine demande confirmation : rien n'est lié au texte", async () => {
    m.ajouterEntree.mockResolvedValue({ ok: false, aConfirmer: "passe", message: "Date dans le passé : à confirmer.", avertissement: "Cette date est passée." });
    const r = await placerTexteDansCalendrier(texte(), CHOIX, "cle-1");
    expect(r).toMatchObject({ ok: false, aConfirmer: "passe" });
    expect(m.planifier).not.toHaveBeenCalled();
  });

  it("la confirmation est renvoyée à l'ajout", async () => {
    await placerTexteDansCalendrier(texte(), { ...CHOIX, confirmer: true }, "cle-1");
    expect(m.ajouterEntree).toHaveBeenCalledWith(expect.objectContaining({ confirmerPasse: true, confirmerProximite: true }));
  });

  it("échec du lien avec le créneau : le message est dit", async () => {
    m.planifier.mockResolvedValue({ ok: false, message: "Ce message est archivé." });
    expect(await placerTexteDansCalendrier(texte(), CHOIX, "cle-1")).toMatchObject({ ok: false, message: "Ce message est archivé." });
  });

  it("archiver : le résultat est lu (ok ou message d'erreur)", async () => {
    expect(await archiverTexteStock("stk-1")).toEqual({ ok: true });
    m.archiver.mockResolvedValue({ ok: false, message: "Ce message n'est plus dans le stock." });
    expect(await archiverTexteStock("stk-1")).toEqual({ ok: false, message: "Ce message n'est plus dans le stock." });
  });
});
