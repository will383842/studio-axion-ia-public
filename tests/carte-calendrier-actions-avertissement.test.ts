/**
 * Branchement des actions du calendrier sur les services « carte » : l'annulation du retrait passe par `annulerCarteServeur`,
 * et l'avertissement de remise en ordre est ajouté (visible, non bloquant) à la phrase montrée à l'écran.
 * Doublures seulement : aucun appel réseau.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => undefined }));
// Dépendances lourdes (base, pg) remplacées : seules `essayer` et `ErreurStudio` comptent ici, avec leur comportement réel.
vi.mock("@/services/_commun", () => {
  class ErreurStudio extends Error { constructor(public code: string, message: string) { super(message); } }
  return {
    ErreurStudio,
    depots: () => ({}),
    maintenant: () => "2026-12-10T10:00:00.000Z",
    sousVerrou: async (f: () => Promise<unknown>) => f(),
    essayer: async (f: () => Promise<unknown>) => {
      try { return { ok: true, donnees: await f() }; } catch (e) { if (e instanceof ErreurStudio) return { ok: false, message: e.message, code: e.code }; throw e; }
    },
  };
});
vi.mock("@/donnees/memoire", () => ({ appliquerLot: async () => undefined }));
vi.mock("@/services/plan-vers-publication", () => ({ PHRASES_RETRAIT: {}, RefusRetrait: class extends Error {}, retirerVisuel: async () => ({}) }));
vi.mock("@/services/deplacer-programmation", () => ({ CODES_DEPLACEMENT: {}, modifierTexteProgrammeServeur: async () => ({}) }));

// Le composant d'écran (radix-ui) n'a rien à faire ici : seule la lecture de la clé de fiche est utilisée.
vi.mock("@/components/calendrier/FicheEntree", () => ({
  lireCleFiche: (cle: string) => {
    const m = /^(publication|creneau):(.+)\|(\w+)$/.exec(cle);
    return m ? { cle, origine: m[1], id: m[2], reseau: m[3] } : null;
  },
}));

const AVERT = "Le calendrier n'a pas pu être remis en ordre.";
const carte = vi.hoisted(() => ({
  annulerCarteServeur: vi.fn(),
  retirerCarteServeur: vi.fn(),
  deplacerCarteServeur: vi.fn(),
  creneauDeLaCarteServeur: vi.fn(),
}));
vi.mock("@/services/carte-calendrier-creneau", async () => ({ messageAvecAvertissement: (await vi.importActual<typeof import("@/services/carte-calendrier-creneau")>("@/services/carte-calendrier-creneau")).messageAvecAvertissement, ...carte }));
const ancien = vi.hoisted(() => ({ annulerRetraitServeur: vi.fn() }));
vi.mock("@/services/retirer-programmation", () => ({ CODES_RETRAIT: {}, retirerProgrammationServeur: async () => ({}), ...ancien }));

const { annulerRetraitAction, retirerProgrammationAction } = await import("@/app/(studio)/calendrier/actions/retirer");
const { deplacerProgrammationAction, retirerProgrammationDepuisApercuAction } = await import("@/app/(studio)/calendrier/actions/deplacer");

beforeEach(() => vi.clearAllMocks());

describe("actions du calendrier : carte + avertissement", () => {
  it("annuler le retrait passe par annulerCarteServeur (jamais le service brut) et montre l'avertissement", async () => {
    carte.annulerCarteServeur.mockResolvedValue({ ok: true, creneauId: "cre_1-reprise", message: "Remise.", avertissement: AVERT });
    const r = await annulerRetraitAction("cre_1");
    expect(carte.annulerCarteServeur).toHaveBeenCalledWith("cre_1");
    expect(ancien.annulerRetraitServeur).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: true, donnees: { message: `Remise. ${AVERT}` } });
  });
  it("sans avertissement, la phrase reste celle du service", async () => {
    carte.annulerCarteServeur.mockResolvedValue({ ok: true, creneauId: "c", message: "Remise." });
    expect(await annulerRetraitAction("cre_1")).toMatchObject({ ok: true, donnees: { message: "Remise." } });
  });
  it("déplacer : l'avertissement s'ajoute à la phrase", async () => {
    carte.deplacerCarteServeur.mockResolvedValue({ ok: true, etat: "deplace", message: "Déplacée.", creneauId: "cre_1", avertissement: AVERT });
    const r = await deplacerProgrammationAction("creneau:cre_1|pinterest", "2026-12-16", "fabc");
    expect(r).toMatchObject({ ok: true, donnees: { message: `Déplacée. ${AVERT}` } });
  });
  it("retirer depuis l'aperçu : l'avertissement s'ajoute à la phrase", async () => {
    carte.creneauDeLaCarteServeur.mockResolvedValue("cre_1");
    carte.retirerCarteServeur.mockResolvedValue({ ok: true, etat: "retire", message: "Retirée.", creneauId: "cre_1", annulableJusquA: "x", avertissement: AVERT });
    const r = await retirerProgrammationDepuisApercuAction("publication:pub-1|pinterest", "retirer");
    expect(r).toMatchObject({ ok: true, donnees: { message: `Retirée. ${AVERT}` } });
  });
  it("retirer (CAL-22) passe par retirerCarteServeur et montre l'avertissement", async () => {
    carte.retirerCarteServeur.mockResolvedValue({ ok: true, etat: "retire", message: "Retirée.", creneauId: "cre_1", annulableJusquA: "x", avertissement: AVERT });
    const r = await retirerProgrammationAction("creneau:cre_1|pinterest", "retirer");
    expect(carte.retirerCarteServeur).toHaveBeenCalledWith("cre_1");
    expect(r).toMatchObject({ ok: true, donnees: { message: `Retirée. ${AVERT}` } });
  });
});
