/**
 * V1-D : l'état d'une ligne « À publier » se calcule par compte : un envoi sur le 1er compte ne passe pas le réseau entier en « programmée ».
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


const apubz = await import("@/services/a-publier-zernio");
const F = await import("@/components/publication/finitions-envoi");

async function envoyerSur(videoId: string, reseau: "instagram", canalId: string) {
  await depots().publications.enregistrer({
    id: `pub-${canalId}`, videoId, reseau, statut: "programmee", via: "zernio", date: new Date(Date.now() + 86_400_000).toISOString(), texte: "", canalId,
    creeLe: new Date().toISOString(), modifieLe: new Date().toISOString(),
  } as never);
}

describe("état par compte", () => {
  it("un envoi sur le 1er compte : la ligne reste à valider, le 1er compte est dit programmé", async () => {
    await ecrireParametre(PARAM_CANAUX_ZERNIO, { lusLe: "2026-11-01T08:00:00Z", canaux: CANAUX });
    const l = (await apub.vueAPublier()).lignes.find((x) => x.reseau === "instagram")!;
    await envoyerSur(l.videoId, "instagram", "exemple-ig-1");
    const c = (await apubz.complementsAPublier())[l.cle];
    expect(c.etat).toBe("aucun");
    expect(c.parCompte?.["exemple-ig-1"]).toBe("programmee");
    expect(c.parCompte?.["exemple-ig-2"]).toBeUndefined();
  });

  it("tous les comptes envoyés : la ligne passe en « programmée »", async () => {
    await ecrireParametre(PARAM_CANAUX_ZERNIO, { lusLe: "2026-11-01T08:00:00Z", canaux: CANAUX });
    const l = (await apub.vueAPublier()).lignes.find((x) => x.reseau === "instagram")!;
    await envoyerSur(l.videoId, "instagram", "exemple-ig-1");
    await envoyerSur(l.videoId, "instagram", "exemple-ig-2");
    expect((await apubz.complementsAPublier())[l.cle].etat).toBe("programmee");
  });

  it("réseau à un seul compte : comportement d'avant", async () => {
    const l = (await apub.vueAPublier()).lignes.find((x) => x.reseau === "linkedin")!;
    await depots().publications.enregistrer({ id: "pub-li", videoId: l.videoId, reseau: "linkedin", statut: "programmee", via: "zernio", date: new Date(Date.now() + 86_400_000).toISOString(), texte: "", creeLe: new Date().toISOString(), modifieLe: new Date().toISOString() } as never);
    expect((await apubz.complementsAPublier())[l.cle].etat).toBe("programmee");
  });

  it("« Valider » reste proposé tant qu'un compte coché n'est pas pris, même si le réseau est « programmé »", () => {
    const base = { etat: "programmee" as const, reseau: "instagram", accordTiktok: false };
    expect(F.actionPrincipale(base).type).toBe("repasser");
    expect(F.actionPrincipale({ ...base, compteAEnvoyer: true }).type).toBe("valider");
    expect(F.actionPrincipale({ ...base, etat: "publiee", compteAEnvoyer: true }).type).toBe("valider");
  });
});
