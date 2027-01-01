/** G3 · photo changée sur le site ⇒ visuel refait tant que le post n'est pas parti. Tout est injecté, données fictives. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { depots, reinitialiserDepots } from "@/donnees/memoire";
import { ecrireParametre } from "@/services/_commun";
import type { CanalPublication } from "@/fournisseurs/types";
import type { CollaborateurDuSite } from "@/services/collaborateurs/collaborateurs-du-site";
import { PARAM_DERNIERE, PARAM_REGLAGES, tourCollaborateurs, type DependancesCollaborateurs } from "@/services/collaborateurs/collaborateurs-posts-auto";

const CLE = "aaaaaaaaaaaaaaaa";
const CANAUX: CanalPublication[] = [
  { id: "li", organisationId: "z", nom: "Profil fictif", service: "linkedin", genre: "profile", deconnecte: false },
  { id: "ig", organisationId: "z", nom: "Instagram fictif", service: "instagram", deconnecte: false },
  { id: "fb", organisationId: "z", nom: "Axion-IA.com", service: "facebook", genre: "page", deconnecte: false },
];
const collab = (urlPhoto: string): CollaborateurDuSite => ({ cle: CLE, prenom: "Prénom-test", genre: "n", lieu: "en Isère", urlPage: "https://exemple.test/p", urlPhoto, secteurs: [], publieLe: "2026-12-01T09:00:00Z" });
const creneaux = async () => (await depots().creneauxEditoriaux.lister((c) => c.id.startsWith("collab-"))).sort((a, b) => a.id.localeCompare(b.id));

function deps(photo: string, maintenant: string): DependancesCollaborateurs {
  return {
    maintenant: () => new Date(maintenant),
    lireCollaborateurs: async () => ({ ok: true as const, enLigne: [collab(photo)] }),
    canaux: async () => CANAUX,
    visuel: vi.fn(async (c, reseau) => ({ visuelId: `vis-${c.urlPhoto}-${reseau}` })),
    texte: async (_c, r) => ({ texte: `T ${r}`, premierCommentaire: "" }),
    envoyerEtats: async () => ({ ok: true }),
  };
}

beforeEach(async () => {
  reinitialiserDepots();
  await ecrireParametre(PARAM_REGLAGES, { actif: true });
});

describe("G3 · photo changée", () => {
  it("adresse de photo différente, posts pas partis : les trois visuels sont refaits", async () => {
    await tourCollaborateurs(deps("https://exemple.test/a.png", "2026-12-07T10:00:00.000Z"));
    expect((await creneaux()).every((c) => c.visuelId?.includes("a.png"))).toBe(true);
    await ecrireParametre(PARAM_DERNIERE, null);
    await tourCollaborateurs(deps("https://exemple.test/b.png", "2026-12-09T10:00:00.000Z"));
    const cs = await creneaux();
    expect(cs).toHaveLength(3);
    expect(cs.every((c) => c.visuelId?.includes("b.png"))).toBe(true);
    expect(cs.every((c) => c.statut === "a_valider")).toBe(true);
  });
  it("même photo : aucun nouveau rendu", async () => {
    await tourCollaborateurs(deps("https://exemple.test/a.png", "2026-12-07T10:00:00.000Z"));
    await ecrireParametre(PARAM_DERNIERE, null);
    const d = deps("https://exemple.test/a.png", "2026-12-09T10:00:00.000Z");
    await tourCollaborateurs(d);
    expect(d.visuel).not.toHaveBeenCalled();
  });
  it("post déjà validé ou programmé : visuel laissé tel quel", async () => {
    await tourCollaborateurs(deps("https://exemple.test/a.png", "2026-12-07T10:00:00.000Z"));
    const un = (await creneaux())[0];
    await depots().creneauxEditoriaux.enregistrer({ ...un, statut: "valide" } as never);
    await ecrireParametre(PARAM_DERNIERE, null);
    await tourCollaborateurs(deps("https://exemple.test/b.png", "2026-12-09T10:00:00.000Z"));
    const apres = (await creneaux()).find((c) => c.id === un.id)!;
    expect(apres.visuelId).toContain("a.png");
  });
});
