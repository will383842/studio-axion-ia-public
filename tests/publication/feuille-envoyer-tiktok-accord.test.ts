/**
 * V1-C : la case d'accord TikTok cochée à l'écran est transmise jusqu'à l'envoi (sinon refus TIKTOK_CASE).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { exemplesCommeVraies } from "../helpers/videos-reelles";
import { preparerMotDePasse } from "../helpers/g1a";

// Clé factice posée avant l'inscription des fournisseurs : Zernio est inscrit, son client est un faux (aucun appel réseau).
vi.hoisted(() => { process.env.ZERNIO_API_KEY = "cle-factice-essai"; });
// Stockage R2 configuré (signature locale, aucun appel) : l'adresse donnée à l'outil est une adresse signée.
process.env.R2_ACCOUNT_ID = "compte-essai";
process.env.R2_ACCESS_KEY_ID = "ACCES-ESSAI";
process.env.R2_SECRET_ACCESS_KEY = "secret-essai";
process.env.R2_BUCKET = "seau-essai";
process.env.FOURNISSEUR_STOCKAGE = "r2";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const pub = await import("@/services/publications");
const { fournisseurParId } = await import("@/fournisseurs");
const { injecterClientZernio } = await import("@/services/zernio");
const { creerFauxClientZernio } = await import("../zernio/aides/faux-zernio");

const MDP = "essai-premier-commentaire";
const VIDEO = "v-15";
const DEMAIN = new Date(Date.now() + 26 * 3600_000).toISOString();
const COMMENTAIRE = "Le lien : axion-ia.com";
const CANAUX = {
  linkedinPage: { id: "canal-li-page", organisationId: "org-exemple", nom: "Exemple LI page", service: "linkedin", genre: "page", deconnecte: false },
  linkedinProfil: { id: "canal-li-profil", organisationId: "org-exemple", nom: "Exemple LI profil", service: "linkedin", genre: "profile", deconnecte: false },
  instagram: { id: "canal-ig", organisationId: "org-exemple", nom: "Exemple IG", service: "instagram", deconnecte: false },
  tiktok: { id: "canal-tt", organisationId: "org-exemple", nom: "Exemple TikTok", service: "tiktok", deconnecte: false },
};

// Faux client Zernio : l'outil est l'espion du fournisseur ; chaque envoi accepté rend un identifiant distinct.
let envoyer: ReturnType<typeof brancherZernio>;
function brancherZernio(canaux: object[] = [CANAUX.linkedinPage, CANAUX.instagram, CANAUX.tiktok]) {
  injecterClientZernio(creerFauxClientZernio().client);
  const zernio = fournisseurParId("publication", "zernio");
  vi.spyOn(zernio, "listerCanaux").mockResolvedValue(canaux as never);
  let n = 0;
  return vi.spyOn(zernio, "envoyer").mockImplementation(async () => ({ idExterne: `ext-${++n}`, via: "zernio", statut: "programmee" }));
}
const demande = (i: number) => envoyer.mock.calls[i][0] as unknown as Record<string, unknown>;
async function cocherTout(videoId = VIDEO) {
  for (const c of ["image", "son", "sousTitres", "mentionIA", "droits"] as const) await pub.cocherAvantDePublier(videoId, c, true);
}

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  vi.restoreAllMocks();
  reinitialiserDepots();
  await exemplesCommeVraies(depots(), { plusExemples: true });
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  envoyer = brancherZernio();
});


describe("accord TikTok transmis par la feuille Envoyer", () => {
  it("sans accord : refus TIKTOK_CASE, rien n'est envoyé", async () => {
    await cocherTout();
    const refus = await pub.envoyerVersBuffer(VIDEO, ["tiktok"], DEMAIN).then(() => null, (e: unknown) => e);
    expect((refus as { code?: string } | null)?.code).toBe("TIKTOK_CASE");
    expect(envoyer).not.toHaveBeenCalled();
  });

  it("avec accord (cochée à l'écran) : l'envoi part avec le consentement", async () => {
    await cocherTout();
    await pub.envoyerVersBuffer(VIDEO, ["tiktok"], DEMAIN, { accordTiktok: true });
    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(demande(0))).toContain('"consentementTiktok":true');
  });

  it("l'action serveur transmet la case", async () => {
    const actions = readFileSync(join(__dirname, "../../src/app/(studio)/videos/actions.ts"), "utf8");
    expect(actions).toMatch(/accordTiktok/);
    const feuille = readFileSync(join(__dirname, "../../src/components/publication/FeuilleEnvoyer.tsx"), "utf8");
    expect(feuille).toMatch(/envoyerVersBufferAction\([^;]*accordTiktok/);
  });
});
