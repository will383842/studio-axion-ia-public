/**
 * V1-C : « Maintenant » doit donner une date à venir (quelques minutes), sinon refus DATE_PASSEE.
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


describe("« Maintenant » dans la feuille Envoyer", () => {
  it("la date envoyée est dans le futur d'au moins deux minutes", async () => {
    const { dateEnvoi } = await import("@/components/publication/FeuilleEnvoyer");
    const t0 = Date.now();
    const iso = dateEnvoi("maintenant", "");
    expect(Date.parse(iso) - t0).toBeGreaterThanOrEqual(2 * 60_000);
  });

  it("une date « maintenant » ainsi calculée passe le contrôle du serveur", async () => {
    const { dateEnvoi } = await import("@/components/publication/FeuilleEnvoyer");
    await cocherTout();
    await pub.envoyerVersBuffer(VIDEO, ["instagram"], dateEnvoi("maintenant", ""));
    expect(envoyer).toHaveBeenCalledTimes(1);
  });

  it("« Demain 9 h » et « Choisir » restent inchangés", async () => {
    const { dateEnvoi } = await import("@/components/publication/FeuilleEnvoyer");
    expect(new Date(dateEnvoi("demain", "")).getHours()).toBe(9);
    expect(dateEnvoi("choisir", "2030-01-02T10:30")).toBe(new Date("2030-01-02T10:30").toISOString());
  });
});
