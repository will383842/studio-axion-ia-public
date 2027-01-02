/**
 * L'avis de réception (C-10) et la boucle écrivent le même travail : aucune des deux écritures n'efface l'autre.
 * Dépôt en mémoire, aucun réseau.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Travail } from "@/domaine/types";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { sousVerrou } = await import("@/services/_commun");
const { porterALEncart } = await import("@/services/envoi-facecam");
const { ecrireAvancement } = await import("@/services/travaux");

const NOW = "2026-11-08T10:00:00.000Z";
const TRAVAIL = { id: "trav-avis", type: "fabrication", cibleId: "v-avis", titre: "Essai", etapes: [], statut: "en_cours", progression: 0, tentatives: 1, cleIdempotence: "v-avis", creeLe: NOW, modifieLe: NOW, debuteLe: NOW, parametres: { version: "complete", chaine: { tour: 0 } } } as unknown as Travail;
const lire = async () => (await depots().travaux.obtenir(TRAVAIL.id))!;

beforeEach(async () => {
  reinitialiserDepots();
  await depots().travaux.enregistrer(TRAVAIL);
});

describe("l'avis de réception et la boucle", () => {
  it("écrits au même instant : l'état de la chaîne et l'avis sont tous deux gardés", async () => {
    const boucle = () => sousVerrou(async () => void (await depots().travaux.modifier(TRAVAIL.id, { parametres: { ...(await lire()).parametres, chaine: { tour: 1 } } })));
    // La boucle écrit juste après la lecture de l'avis, avant son écriture : l'instant qui effaçait son avancée.
    const table = depots().travaux;
    const obtenir = table.obtenir.bind(table);
    let tour: Promise<void> | undefined;
    const espion = vi.spyOn(table, "obtenir").mockImplementationOnce(async (id) => {
      const lu = await obtenir(id);
      tour = boucle();
      await new Promise((r) => setTimeout(r, 10));
      return lu;
    });
    await porterALEncart(TRAVAIL.id, "Son faible.");
    await tour;
    espion.mockRestore();
    expect((await lire()).parametres).toMatchObject({ chaine: { tour: 1 }, avisEnvoi: "Son faible." });
  });

  it("posé pendant un tour de la boucle : le tour est écrit, l'avis reste", async () => {
    const lu = { travail: structuredClone(await lire()), commande: {}, moteur: { id: "montage-facecam", estimer: async () => ({ lignes: [] }), etapes: () => [] } } as never;
    await new Promise((r) => setTimeout(r, 5));
    await porterALEncart(TRAVAIL.id, "Son faible.");
    const tour = { ...TRAVAIL, parametres: { ...TRAVAIL.parametres, chaine: { tour: 1 } } } as Travail;
    const { ecrit } = await sousVerrou(() => ecrireAvancement(lu, { travail: tour }));
    expect(ecrit).toBe(true);
    expect((await lire()).parametres).toMatchObject({ chaine: { tour: 1 }, avisEnvoi: "Son faible." });
  });
});
