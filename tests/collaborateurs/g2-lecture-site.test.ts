/** G2 · lecture signée de la liste des pages (GET /api/content-gen/collaborateurs-pages) : jamais de levée, motifs clairs. */
import { describe, expect, it, vi } from "vitest";
import { CHEMIN_COLLABORATEURS_PAGES, envoyerEtatsPosts, lireCollaborateursDuSite } from "@/services/collaborateurs/collaborateurs-du-site";

const SECRET = "x".repeat(40);
const ENV = { GUIDES_RESEAU_HMAC_SECRET: SECRET, SITE_GUIDES_RESEAU_SECRET: SECRET, SITE_VIDEOS_URL: "https://exemple.test" };
const rep = (statut: number, corps: unknown) => vi.fn(async () => new Response(JSON.stringify(corps), { status: statut, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
const ligne = { cle: "aaaaaaaaaaaaaaaa", prenom: "Prénom-test", genre: "f", lieu: "en Isère", urlPage: "https://exemple.test/fr/equipe/x", urlPhoto: "https://exemple.test/p.webp", secteurs: ["Test"], publieLe: "2026-12-01T09:00:00.000Z" };

describe("G2 · lireCollaborateursDuSite", () => {
  it("sans secret ou sans adresse : non relié, aucun appel", async () => {
    const f = rep(200, {});
    expect(await lireCollaborateursDuSite({ env: {}, fetch: f })).toEqual({ ok: false, raison: "non_relie" });
    expect(f).not.toHaveBeenCalled();
  });
  it("appel GET signé sur la bonne route, chaîne de requête vide", async () => {
    const f = rep(200, { schemaVersion: 1, luLe: "2026-12-07T10:00:00.000Z", enLigne: [ligne] });
    const r = await lireCollaborateursDuSite({ env: ENV, fetch: f });
    expect(r).toEqual({ ok: true, enLigne: [ligne] });
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://exemple.test${CHEMIN_COLLABORATEURS_PAGES}`);
    expect(init.method).toBe("GET");
    expect(Object.keys(init.headers as object)).toEqual(expect.arrayContaining(["x-axion-signature", "x-axion-nonce", "x-axion-horodatage"]));
  });
  it("503 (jamais interprété comme une liste vide), 401, réponse invalide", async () => {
    expect(await lireCollaborateursDuSite({ env: ENV, fetch: rep(503, { erreur: "lecture_impossible" }) })).toEqual({ ok: false, raison: "indisponible" });
    expect(await lireCollaborateursDuSite({ env: ENV, fetch: rep(401, {}) })).toEqual({ ok: false, raison: "refuse" });
    expect(await lireCollaborateursDuSite({ env: ENV, fetch: rep(200, { schemaVersion: 2, enLigne: [] }) })).toEqual({ ok: false, raison: "reponse_invalide" });
  });
  it("champ inconnu ajouté par le site : ignoré", async () => {
    const r = await lireCollaborateursDuSite({ env: ENV, fetch: rep(200, { schemaVersion: 1, luLe: "2026-12-07T10:00:00.000Z", enLigne: [{ ...ligne, nouveau: 1 }] }) });
    expect(r.ok).toBe(true);
  });
});

describe("G2 · envoyerEtatsPosts (POST vers G6)", () => {
  it("POST signé, par lots de 100 au plus, corps sans texte", async () => {
    const f = rep(200, { recu: 1, ignores: 0 });
    const posts = Array.from({ length: 150 }, (_, i) => ({ cle: "aaaaaaaaaaaaaaaa", reseau: "instagram" as const, cleStudio: `collab-aaaaaaaaaaaaaaaa-instagram-${i}`, etat: "a_valider" as const }));
    const r = await envoyerEtatsPosts(posts, { env: ENV, fetch: f });
    expect(r).toEqual({ ok: true });
    expect(f).toHaveBeenCalledTimes(2);
    const [, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string).posts).toHaveLength(100);
  });
  it("site qui refuse ou ne répond pas : échec rendu sans lever", async () => {
    expect((await envoyerEtatsPosts([{ cle: "a".repeat(16), reseau: "linkedin", cleStudio: "collab-x", etat: "a_valider" }], { env: ENV, fetch: rep(503, {}) })).ok).toBe(false);
  });
});
