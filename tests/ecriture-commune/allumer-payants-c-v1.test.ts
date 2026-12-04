/**
 * ALLUMER-PAYANTS-c-v1 : les trois mémoires d'écriture de Claude sont ALLUMÉES par défaut
 * (`ecriture.memoireCasConcret`, `ecriture.memoireCentrale`, `ecriture.memoireTableau`).
 * Seule une valeur `false` ÉCRITE les éteint ; une autre valeur écrite ne les éteint pas ;
 * une lecture qui échoue rend le défaut sûr (éteint), sans exception, et l'écriture continue.
 * Doubles seulement : dépôts en mémoire, aucun fournisseur appelé, aucun réseau.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const centrale = await import("@/services/memoire-centrale");
const casConcret = await import("@/services/memoire-cas-concret");
const tableau = await import("@/services/tableau-scripts/memoire");
// Import lourd du cas concret préchargé (sinon le premier test peut dépasser son délai).
await import("@/services/cas-concret-scripts");

type CleMemoire = {
  cle: string;
  reglage: string;
  allumee: () => Promise<boolean>;
};

const CLES: CleMemoire[] = [
  { cle: "ecriture.memoireCasConcret", reglage: casConcret.REGLAGE_MEMOIRE_CAS_CONCRET, allumee: () => casConcret.memoireCasConcretAllumee() },
  { cle: "ecriture.memoireCentrale", reglage: centrale.REGLAGE_MEMOIRE_CENTRALE, allumee: () => centrale.memoireCentraleAllumee() },
  { cle: "ecriture.memoireTableau", reglage: tableau.PARAM_MEMOIRE_TABLEAU, allumee: () => tableau.memoireTableauAllumee() },
];

/** Tout appel réseau est un échec du test : la mémoire ne doit appeler aucun fournisseur. */
const reseau = vi.fn(async () => {
  throw new Error("réseau interdit dans les tests");
});

beforeEach(() => {
  reinitialiserDepots();
  reseau.mockClear();
  vi.stubGlobal("fetch", reseau);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  expect(reseau, "la mémoire elle-même n'appelle aucun fournisseur").not.toHaveBeenCalled();
});

describe.each(CLES)("$cle", ({ cle, reglage, allumee }) => {
  it("la constante de réglage porte bien cette clé", () => {
    expect(reglage).toBe(cle);
  });

  it("absent : allumé", async () => {
    expect(await allumee()).toBe(true);
  });

  it("`false` écrit : éteint", async () => {
    await ecrireParametre(reglage, false);
    expect(await allumee()).toBe(false);
  });

  it("une autre valeur écrite (`true`, 1, \"oui\") n'éteint pas : seule `false` éteint", async () => {
    for (const valeur of [true, 1, "oui"]) {
      reinitialiserDepots();
      await ecrireParametre(reglage, valeur);
      expect(await allumee(), `valeur écrite ${JSON.stringify(valeur)}`).toBe(true);
    }
  });

  it("lecture qui échoue : éteint (défaut sûr, jamais d'exception)", async () => {
    const commun = await import("@/services/_commun");
    const panne = vi.spyOn(commun, "lireParametre").mockRejectedValue(new Error("base indisponible"));
    const bruit = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await allumee()).toBe(false);
    panne.mockRestore();
    bruit.mockRestore();
  });
});
