/**
 * TC2 : un créneau gardé « en proposé » avec un mot à commenter ne peut être ni validé ni envoyé tant que la réponse automatique (TC3) n'existe pas.
 * Faux dépôt, aucun appel réel, données fictives.
 */
import { describe, expect, it, vi } from "vitest";
import { creneauEnvoyable } from "@/domaine/plan-editorial/envoyable";
import { validerEntree, type DepsValiderEntree } from "@/services/valider-entree";
import type { CreneauPlan } from "@/services/plan-editorial";

const MAINT = new Date("2026-11-20T10:00:00Z");
const MOTS = { facebook: { mot: "GUIDE", guideId: "guide-a" } };
const creneau = (o: Partial<CreneauPlan> = {}): CreneauPlan =>
  ({ id: "c1", jourVise: "2026-12-03", heuresParReseau: { facebook: "2026-12-03T08:00:00.000Z" }, compteCible: "compte-fictif-1", statut: "propose", decalages: 0, visuelId: "v1", ...o }) as CreneauPlan;

function faux(c: CreneauPlan) {
  let courant = c;
  const enregistrer = vi.fn(async (x: CreneauPlan) => { courant = x; return x; });
  const envoyer = vi.fn(async () => undefined);
  const deps: DepsValiderEntree = { obtenir: async () => courant, enregistrer, versAValider: async () => { courant = { ...courant, statut: "a_valider" }; }, reglagesOuverts: async () => true, envoyer };
  return { deps, enregistrer, envoyer };
}

describe("TC2 · un créneau avec un mot ne part pas", () => {
  it("la validation est refusée, sans écriture ni envoi", async () => {
    const f = faux(creneau({ motsParReseau: MOTS } as Partial<CreneauPlan>));
    const r = await validerEntree(f.deps, "c1", "f", MAINT);
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.message).toContain("reste « proposée »");
    expect(f.enregistrer).not.toHaveBeenCalled();
    expect(f.envoyer).not.toHaveBeenCalled();
  });
  it("sans mot, la validation passe comme avant", async () => {
    const f = faux(creneau());
    expect((await validerEntree(f.deps, "c1", "f", MAINT)).ok).toBe(true);
  });
  it("un créneau validé qui porte un mot n'est jamais envoyable (tour, essai, envoi direct)", () => {
    const base = { statut: "valide", valideeLe: "2026-11-20T09:00:00Z" };
    expect(creneauEnvoyable(base)).toBe(true);
    expect(creneauEnvoyable({ ...base, motsParReseau: MOTS })).toBe(false);
    expect(creneauEnvoyable({ ...base, motsParReseau: {} })).toBe(true);
  });
});
