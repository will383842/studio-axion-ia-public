import { describe, expect, it } from "vitest";
import { verifierRequete, type RequeteZernio } from "@/fournisseurs/publication/zernio-client";
import { creerFauxClientZernio, postExemple, type ReponsePreparee } from "./aides/faux-zernio";

// Horloge fictive : 2026-11-01T08:00:00Z.
const MAINTENANT = Date.parse("2026-11-01T08:00:00Z");
const CLE_J = "studio-exemple-cle-journal";
const ACTUEL = "2026-11-03T10:00:00Z";
const VISE = "2026-11-04T09:30:00Z";
const programme = (partiel = {}, scheduledFor = ACTUEL) => ({
  statut: 200,
  corps: { post: postExemple({ status: "scheduled", scheduledFor, metadata: { origine: "studio", studioCle: CLE_J }, ...partiel }) },
});
const OK_PUT: ReponsePreparee = { statut: 200, corps: { post: postExemple() } };
const demande = (partiel = {}) => ({ postId: "exemple-post-1", cleJournal: CLE_J, dateAttendue: ACTUEL, scheduledFor: VISE, ...partiel });
const put = (corps: unknown): RequeteZernio => ({ methode: "PUT", chemin: "/v1/posts/exemple-post-1", corps });
const puts = (faux: { appels: { methode: string }[] }) => faux.appels.filter((a) => a.methode === "PUT");

describe("replanifier · chemin nominal", () => {
  it("GET avant, PUT au corps exactement { scheduledFor }, GET après", async () => {
    const { client, faux } = creerFauxClientZernio([programme(), OK_PUT, programme({}, VISE)]);
    const r = await client.replanifier(demande());
    expect(r.etat).toBe("replanifie");
    expect(faux.appels.map((a) => a.methode)).toEqual(["GET", "PUT", "GET"]);
    expect(faux.appels[1].json).toStrictEqual({ scheduledFor: VISE });
  });

  it("déjà à la date visée : aucun PUT", async () => {
    const { client, faux } = creerFauxClientZernio([programme({}, VISE)]);
    expect((await client.replanifier(demande())).etat).toBe("deja-fait");
    expect(puts(faux)).toHaveLength(0);
  });

  it("date chez Zernio différente de celle attendue : conflit, aucun PUT", async () => {
    const { client, faux } = creerFauxClientZernio([programme({}, "2026-11-03T12:00:00Z")]);
    expect((await client.replanifier(demande())).etat).toBe("conflit");
    expect(puts(faux)).toHaveLength(0);
  });

  it("écart de 60 s toléré sur la date attendue", async () => {
    const { client } = creerFauxClientZernio([programme({}, "2026-11-03T10:00:45Z"), OK_PUT, programme({}, VISE)]);
    expect((await client.replanifier(demande())).etat).toBe("replanifie");
  });
});

describe("replanifier · refus avant le réseau ou avant le PUT", () => {
  it.each([
    ["date passée", "2026-11-01T07:00:00Z"],
    ["date à moins de 30 min", "2026-11-01T08:29:00Z"],
    ["date illisible", "demain"],
    ["fraction non nulle", "2026-11-04T09:30:00.400Z"],
  ])("%s : aucune requête", async (_n, scheduledFor) => {
    const { client, faux } = creerFauxClientZernio([]);
    expect((await client.replanifier(demande({ scheduledFor }))).etat).toBe("refuse");
    expect(faux.appels).toHaveLength(0);
  });

  it.each([
    ["post publié", { status: "published" }],
    ["post brouillon", { status: "draft" }],
    ["post en cours de publication", { status: "publishing" }],
    ["origine étrangère", { metadata: { origine: "autre", studioCle: CLE_J } }],
    ["sans métadonnées", { metadata: undefined }],
    ["clé différente", { metadata: { origine: "studio", studioCle: "studio-autre" } }],
    ["deux réseaux", { platforms: [{ platform: "instagram", accountId: "a" }, { platform: "facebook", accountId: "b" }] }],
  ])("%s : refuse, aucun PUT", async (_n, partiel) => {
    const { client, faux } = creerFauxClientZernio([programme(partiel)]);
    expect((await client.replanifier(demande())).etat).toBe("refuse");
    expect(puts(faux)).toHaveLength(0);
  });

  it("date propre au réseau différente de la date générale : à vérifier, aucun PUT", async () => {
    const plateforme = { platform: "instagram", accountId: "exemple-compte-1", status: "scheduled", scheduledFor: "2026-11-03T15:00:00Z" };
    const { client, faux } = creerFauxClientZernio([programme({ platforms: [plateforme] })]);
    expect((await client.replanifier(demande())).etat).toBe("a-verifier");
    expect(puts(faux)).toHaveLength(0);
  });

  it("interrupteur coupé : erreur envoi-coupe, aucune requête", async () => {
    const { client, faux } = creerFauxClientZernio([programme()], { envoiAutorise: () => false });
    await expect(client.replanifier(demande())).rejects.toMatchObject({ code: "envoi-coupe" });
    expect(faux.appels).toHaveLength(0);
  });
});

describe("replanifier · réponses de Zernio", () => {
  it("400 de validation : refuse avec un motif, rien n'est relu comme changé", async () => {
    const { client, faux } = creerFauxClientZernio([programme(), { statut: 400, corps: { error: "Validation failed for instagram" } }]);
    const r = await client.replanifier(demande());
    expect(r.etat).toBe("refuse");
    expect(faux.appels.map((a) => a.methode)).toEqual(["GET", "PUT"]);
  });

  it("503 : GET après obligatoire, jamais de renvoi ; ancienne date relue ⇒ à vérifier", async () => {
    const { client, faux } = creerFauxClientZernio([programme(), { statut: 503, corps: {} }, programme()]);
    const r = await client.replanifier(demande());
    expect(r.etat).toBe("a-verifier");
    expect(faux.appels.map((a) => a.methode)).toEqual(["GET", "PUT", "GET"]);
  });

  it("503 puis relecture à la date visée : succès, un seul PUT", async () => {
    const { client, faux } = creerFauxClientZernio([programme(), { statut: 503, corps: {} }, programme({}, VISE)]);
    const r = await client.replanifier(demande());
    expect(r.etat).toBe("replanifie");
    expect(faux.appels.map((a) => a.methode)).toEqual(["GET", "PUT", "GET"]);
  });

  it("503 puis relecture impossible : à vérifier", async () => {
    const { client, faux } = creerFauxClientZernio([programme(), { statut: 503, corps: {} }, { statut: 503, corps: {} }]);
    expect((await client.replanifier(demande())).etat).toBe("a-verifier");
    expect(puts(faux)).toHaveLength(1);
  });

  it("400 : le motif ne contient jamais la clé d'API", async () => {
    const { client } = creerFauxClientZernio([programme(), { statut: 400, corps: { error: "Validation failed" } }]);
    const r = await client.replanifier(demande());
    expect(r.etat).toBe("refuse");
    if (r.etat === "refuse") expect(r.raison).not.toMatch(/sk_|Bearer/);
  });

  it("GET après avec une autre date : à vérifier", async () => {
    const { client } = creerFauxClientZernio([programme(), OK_PUT, programme({}, ACTUEL)]);
    expect((await client.replanifier(demande())).etat).toBe("a-verifier");
  });

  it("GET après avec un statut autre que programmé : à vérifier", async () => {
    const { client } = creerFauxClientZernio([programme(), OK_PUT, programme({ status: "publishing" }, VISE)]);
    expect((await client.replanifier(demande())).etat).toBe("a-verifier");
  });
});

describe("replanifier · porte publique et liste fermée", () => {
  it("requete() refuse toujours { scheduledFor } seul, sans réseau", async () => {
    const { client, faux } = creerFauxClientZernio([OK_PUT]);
    await expect(client.requete(put({ scheduledFor: VISE }))).rejects.toMatchObject({ code: "chemin-refuse", avantReseau: true });
    expect(faux.appels).toHaveLength(0);
  });

  it("verifierRequete accepte { scheduledFor } valide et le classe replanifier-post", () => {
    expect(verifierRequete(put({ scheduledFor: VISE }), new Set(), MAINTENANT)).toBe("replanifier-post");
  });

  it.each([
    ["date à moins de 30 min", { scheduledFor: "2026-11-01T08:29:59Z" }],
    ["date passée", { scheduledFor: "2020-01-01T00:00:00Z" }],
    ["fuseau décalé", { scheduledFor: "2026-11-04T10:30:00+01:00" }],
    ["avec du texte", { scheduledFor: VISE, content: "x" }],
    ["avec isDraft vrai", { scheduledFor: VISE, isDraft: true }],
    ["avec publishNow", { scheduledFor: VISE, publishNow: true }],
    ["avec un réseau", { scheduledFor: VISE, platforms: [] }],
  ])("verifierRequete refuse %s", (_n, corps) => {
    expect(() => verifierRequete(put(corps), new Set(), MAINTENANT)).toThrow();
  });
});
