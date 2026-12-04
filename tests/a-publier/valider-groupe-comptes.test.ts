/**
 * V1-D : l'envoi groupé ne part jamais sans compte là où il faut en cocher un, et dit TOUTES les erreurs.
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


const F = await import("@/components/publication/finitions-envoi");

const ligne = (cle: string, reseau: string, choix?: string[], memorises: string[] = []) => ({ cle, reseau, compte: choix ? { choix: choix.map((id) => ({ id, nom: id })), memorises } : {} });

describe("envoi groupé par compte", () => {
  it("un réseau à un seul compte part tel quel", () => {
    const p = F.preparerEnvoiGroupe([ligne("a", "linkedin")]);
    expect(p.aEnvoyer).toEqual([{ cle: "a", comptes: undefined }]);
    expect(p.aCocher).toEqual([]);
  });

  it("un réseau à comptes : part avec les comptes mémorisés", () => {
    const p = F.preparerEnvoiGroupe([ligne("a", "facebook", ["p1", "p2"], ["p2"])]);
    expect(p.aEnvoyer).toEqual([{ cle: "a", comptes: ["p2"] }]);
  });

  it("un réseau à comptes sans compte mémorisé : exclu, et dit", () => {
    const p = F.preparerEnvoiGroupe([ligne("a", "facebook", ["p1", "p2"]), ligne("b", "linkedin")]);
    expect(p.aEnvoyer.map((x) => x.cle)).toEqual(["b"]);
    expect(p.aCocher).toEqual(["a"]);
  });

  it("TikTok reste exclu (l'accord ne se donne qu'à la main)", () => {
    expect(F.preparerEnvoiGroupe([ligne("t", "tiktok")]).aEnvoyer).toEqual([]);
  });

  it("toutes les erreurs sont listées, pas seulement la première", () => {
    expect(F.phraseErreursGroupe(["Erreur A", "Erreur B"])).toContain("Erreur A");
    expect(F.phraseErreursGroupe(["Erreur A", "Erreur B"])).toContain("Erreur B");
    expect(F.phraseErreursGroupe([])).toBe("");
  });

  it("la liste ne s'arrête plus à la première erreur", async () => {
    const { readFileSync } = await import("node:fs");
    const s = readFileSync("src/components/publication/LignesAPublier.tsx", "utf8");
    const bloc = s.slice(s.indexOf("function validerGroupe"), s.indexOf("return (", s.indexOf("function validerGroupe")));
    expect(bloc).not.toMatch(/break;/);
    expect(bloc).toContain("preparerEnvoiGroupe");
  });
});
