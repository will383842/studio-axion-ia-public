/**
 * Plan du jour : « Retirer » une entrée « propose » (confirmation en page, session exigée, archivée, jamais effacée).
 * Dépôts en mémoire, aucun appel réel, données fictives.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const exigerSession = vi.fn(async () => ({ id: "s1" }));
vi.mock("@/services/auth", () => ({ exigerSession: () => exigerSession() }));
import { reinitialiserDepots } from "@/donnees/memoire";
import { retirerEntreeProposee } from "@/app/(studio)/calendrier/actions/retirer-proposee";
import { PlanDuJour } from "@/components/calendrier/PlanDuJour";
import type { CreneauDuJour } from "@/app/(studio)/calendrier/charger-plan";
import type { CreneauPlan } from "@/services/plan-editorial";

let d: ReturnType<typeof reinitialiserDepots>;
const creneau = (o: Partial<CreneauPlan> & { id: string }): CreneauPlan => ({ jourVise: "2026-12-10", heuresParReseau: { linkedin: "2026-12-10T08:00:00.000Z" }, compteCible: "compte-fictif-1", videoId: "v1", statut: "propose", decalages: 0, ...o });
beforeEach(() => { d = reinitialiserDepots(); exigerSession.mockClear(); });

describe("action retirerEntreeProposee", () => {
  it("exige la session, archive la proposition sans l'effacer", async () => {
    await d.creneauxEditoriaux.enregistrer(creneau({ id: "c1" }));
    const r = await retirerEntreeProposee({ id: "c1" });
    expect(r.ok).toBe(true);
    expect(exigerSession).toHaveBeenCalled();
    expect((await d.creneauxEditoriaux.obtenir("c1"))?.statut).toBe("archive");
  });
  it.each(["a_valider", "valide", "programme", "publie", "echec", "archive"] as const)("refuse le statut « %s », sans rien écrire", async (statut) => {
    await d.creneauxEditoriaux.enregistrer(creneau({ id: "c2", statut }));
    const r = await retirerEntreeProposee({ id: "c2" });
    expect(r.ok).toBe(false);
    expect((await d.creneauxEditoriaux.obtenir("c2"))?.statut).toBe(statut);
  });
  it("entrée introuvable : refus clair", async () => {
    const r = await retirerEntreeProposee({ id: "nope" });
    expect(r).toMatchObject({ ok: false });
  });
  it("sans session, rien n'est archivé", async () => {
    await d.creneauxEditoriaux.enregistrer(creneau({ id: "c3" }));
    exigerSession.mockRejectedValueOnce(new Error("non connecté"));
    await expect(retirerEntreeProposee({ id: "c3" })).rejects.toThrow();
    expect((await d.creneauxEditoriaux.obtenir("c3"))?.statut).toBe("propose");
  });
});

describe("PlanDuJour : bouton Retirer", () => {
  const base: CreneauDuJour = { id: "c1", jourVise: "2026-12-10", reseaux: ["linkedin"], heure: "09:00", titre: "Mon titre" };
  const rendre = (c: CreneauDuJour[]) => renderToStaticMarkup(createElement(PlanDuJour, { creneaux: c }));
  it("« Retirer » seulement pour une entrée proposée, sans confirmation tant qu'on n'a pas cliqué", () => {
    const h = rendre([{ ...base, statut: "propose" }, { ...base, id: "c2", statut: "a_valider" }]);
    expect(h.match(/>Retirer</g)).toHaveLength(1);
    expect(h).not.toContain("Confirmer");
  });
  it("la page porte l'ancre du panneau", () => {
    expect(rendre([{ ...base, statut: "propose" }])).toContain('id="plan-du-jour"');
  });
  it("pas de window.confirm", () => {
    expect(readFileSync("src/components/calendrier/RetirerProposee.tsx", "utf8")).not.toMatch(/\bconfirm\(/);
  });
});
