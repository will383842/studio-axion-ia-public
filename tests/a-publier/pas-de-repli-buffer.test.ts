/**
 * V1-D : quand l'outil est Zernio, la liste des comptes à cocher ne retombe jamais sur les comptes Buffer.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";
import type { CanalPublication } from "@/fournisseurs/types";

delete process.env.BUFFER_API_KEY;
process.env.FOURNISSEUR_PUBLICATION = "simulation";
vi.hoisted(() => { process.env.ZERNIO_API_KEY = "cle-factice-essai"; });
process.env.R2_ACCOUNT_ID = "compte-essai";
process.env.R2_ACCESS_KEY_ID = "ACCES-ESSAI";
process.env.R2_SECRET_ACCESS_KEY = "secret-essai";
process.env.R2_BUCKET = "seau-essai";
process.env.FOURNISSEUR_STOCKAGE = "r2";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const apub = await import("@/services/a-publier");
const { ecrireParametre } = await import("@/services/_commun");
const { PARAM_CANAUX_ZERNIO, comptesACocherZernio, enregistrerCanauxZernio, canauxZernioEnregistres } = await import("@/services/comptes-envoi-zernio");
const { injecterClientZernio } = await import("@/services/zernio");
const { creerFauxClientZernio } = await import("../zernio/aides/faux-zernio");

const MDP = "essai-a-publier-comptes";
const canal = (id: string, nom: string, service: string, genre?: string): CanalPublication => ({ id, organisationId: "zernio", nom, service, deconnecte: false, ...(genre ? { genre } : {}) });
const CANAUX = [
  canal("exemple-ig-1", "Compte exemple A", "instagram"),
  canal("exemple-ig-2", "Compte exemple B", "instagram"),
  canal("exemple-fb-1:fb:p1", "Page exemple 1", "facebook", "page"),
  canal("exemple-fb-1:fb:p2", "Page exemple 2", "facebook", "page"),
  canal("exemple-li-1", "Compte exemple LinkedIn", "linkedin"),
];

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  vi.unstubAllGlobals();
  reinitialiserDepots();
  await exemplesCommeVraies(depots(), { plusExemples: true });
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await ecrireParametre("reseaux.parDefaut", ["linkedin", "instagram", "facebook"]);
  injecterClientZernio(creerFauxClientZernio().client);
  for (const v of await depots().videos.lister(() => true)) await depots().videos.modifier(v.id, { etapeEditoriale: "validee" });
});


vi.mock("@/services/buffer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/buffer")>()),
  vueEnvoiBuffer: async () => ({ mode: "brouillon", comptes: { linkedin: { choix: [{ id: "buffer-li-1", nom: "Compte Buffer 1" }, { id: "buffer-li-2", nom: "Compte Buffer 2" }], memorises: ["buffer-li-1"] } } }),
}));

describe("pas de repli sur Buffer", () => {
  it("LinkedIn n'a qu'un compte Zernio : aucune case Buffer n'est proposée", async () => {
    await ecrireParametre(PARAM_CANAUX_ZERNIO, { lusLe: "2026-11-01T08:00:00Z", canaux: CANAUX });
    const l = (await apub.vueAPublier()).lignes.find((x) => x.reseau === "linkedin");
    expect(l?.compte.choix).toBeUndefined();
    expect(l?.compte.memorises ?? []).toEqual([]);
  });
});
