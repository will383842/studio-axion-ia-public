/** G4 · texte et lien de chaque post de collaborateur. Source fictive, aucun appel réel. */
import { describe, expect, it, vi } from "vitest";
import { expressionsBannieDans } from "@/domaine/controles-visuel/texte";
import { motsInterditsEnvoiZernio } from "@/fournisseurs/publication/mots-interdits-envoi";
import { analyserCharte } from "@/domaine/ecriture-post/charte-voix";
import { nombresAffirmes } from "@/domaine/nombres-fr";
import { lieuPublic } from "@/domaine/collaborateurs/lieu";
import { ecrireTexteCollaborateur, motsInterditsCollaborateur } from "@/services/collaborateurs/texte-collaborateur";
import type { CollaborateurDuSite } from "@/services/collaborateurs/collaborateurs-du-site";

const URL_PAGE = "https://axion-ia.com/fr/equipe/prenom-test";
const c = (o: Partial<CollaborateurDuSite & { extrait: string }> = {}): CollaborateurDuSite & { extrait?: string } => ({
  cle: "aaaaaaaaaaaaaaaa", prenom: "Prénom-test", genre: "f", lieu: "en Isère", urlPage: URL_PAGE, urlPhoto: "https://exemple.test/p.png", secteurs: ["Secteur test", "Autre secteur"], publieLe: "2026-12-01T09:00:00Z", ...o,
});
const occurrences = (t: string, sous: string) => t.split(sous).length - 1;

describe("G4 · repli contrôlé", () => {
  it("secteur et extrait piégés : retirés du texte, lien présent une seule fois", async () => {
    const piege = c({ secteurs: ["Commercial LinkedIn Qualiopi 12 rue X www.piege.com"], extrait: "Apporteur à Grenoble pour 500 € https://piege.test" });
    for (const reseau of ["linkedin", "instagram", "facebook"] as const) {
      const { texte } = await ecrireTexteCollaborateur(piege, reseau);
      expect(texte).not.toMatch(/linkedin|commercial|apporteur|qualiopi|grenoble|piege|500/i);
      expect(motsInterditsCollaborateur(texte)).toEqual([]);
      expect(occurrences(texte, "axion-ia.com/fr/equipe/prenom-test")).toBe(1);
    }
  });
  it("la longueur réserve la place du lien", async () => {
    const r = await ecrireTexteCollaborateur(c({ secteurs: Array.from({ length: 80 }, (_, i) => `Secteur ${i}`) }), "instagram");
    expect(r.texte.length).toBeLessThanOrEqual(2200);
  });
});

describe("G4 · texte sans appel (repli déterministe)", () => {
  it.each(["linkedin", "facebook"] as const)("%s : lien https ajouté UNE fois, à la fin", async (reseau) => {
    const r = await ecrireTexteCollaborateur(c(), reseau);
    expect(occurrences(r.texte, URL_PAGE)).toBe(1);
    expect(r.texte.trimEnd().endsWith(URL_PAGE)).toBe(true);
  });
  it("instagram : adresse écrite en clair (sans https), une fois, à la fin", async () => {
    const r = await ecrireTexteCollaborateur(c(), "instagram");
    expect(r.texte).not.toContain("https://");
    expect(occurrences(r.texte, "axion-ia.com/fr/equipe/prenom-test")).toBe(1);
    expect(r.texte.trimEnd().endsWith("axion-ia.com/fr/equipe/prenom-test")).toBe(true);
  });
  it("dit « Axion-IA.com », vouvoie, aucun interdit, aucun mot refusé à l'envoi", async () => {
    for (const reseau of ["linkedin", "instagram", "facebook"] as const) {
      const { texte } = await ecrireTexteCollaborateur(c(), reseau);
      expect(texte).toContain("Axion-IA.com");
      expect(texte).toContain("collaboratrice du réseau Axion-IA.com");
      const a = analyserCharte(texte);
      expect(a.tutoiement).toBe(false);
      expect(a.interdits).toEqual([]);
      expect(motsInterditsEnvoiZernio(texte)).toEqual([]);
      expect(expressionsBannieDans(texte)).toEqual([]);
      expect(motsInterditsCollaborateur(texte)).toEqual([]);
      expect(texte).not.toMatch(/linkedin/i);
    }
  });
  it("collaborateur (m, n) : « collaborateur du réseau Axion-IA.com »", async () => {
    expect((await ecrireTexteCollaborateur(c({ genre: "m" }), "facebook")).texte).toContain("collaborateur du réseau Axion-IA.com");
    expect((await ecrireTexteCollaborateur(c({ genre: "n" }), "facebook")).texte).not.toContain("collaboratrice");
  });
  it("Grenoble ⇒ « en Isère » (la garde d'envoi refuse le mot)", async () => {
    expect(lieuPublic("Grenoble")).toBe("en Isère");
    expect(lieuPublic("Lyon")).toBe("Lyon");
    const { texte } = await ecrireTexteCollaborateur(c({ lieu: "Grenoble" }), "linkedin");
    expect(texte).toContain("en Isère");
    expect(texte).not.toMatch(/grenoble/i);
  });
  it("aucun chiffre absent de la source (le lien est ajouté après le contrôle)", async () => {
    const { texte } = await ecrireTexteCollaborateur(c({ urlPage: "https://axion-ia.com/fr/equipe/prenom-test-2" }), "linkedin");
    expect(nombresAffirmes(texte.replace(/\S*axion-ia\.com\S*/g, "")).length).toBe(0);
  });
  it("tient dans la longueur du réseau, premier commentaire vide", async () => {
    const r = await ecrireTexteCollaborateur(c({ secteurs: Array.from({ length: 40 }, (_, i) => `Secteur très long numéro ${"x".repeat(30)}${i}`) }), "instagram");
    expect(r.texte.length).toBeLessThanOrEqual(2200);
    expect(r.premierCommentaire).toBe("");
  });
});

describe("G4 · texte écrit par un appel injecté (validé avant usage)", () => {
  it("texte valide du modèle : gardé, lien ajouté par le code", async () => {
    const appeler = vi.fn(async () => "Axion-IA.com accueille Prénom-test, collaboratrice du réseau Axion-IA.com en Isère. Découvrez sa page.");
    const r = await ecrireTexteCollaborateur(c(), "linkedin", { appeler });
    expect(r.texte).toContain("Découvrez sa page.");
    expect(occurrences(r.texte, URL_PAGE)).toBe(1);
  });
  it.each([
    ["un lien écrit par le modèle", "Axion-IA.com : https://exemple.test/x"],
    ["un chiffre absent de la source", "Axion-IA.com vous présente Prénom-test, 12 ans d'expérience."],
    ["un mot du plan interdit", "Axion-IA.com : Prénom-test, apporteur d'affaires du réseau."],
    ["le tutoiement", "Axion-IA.com : découvre sa page, tu verras."],
    ["la mention du profil LinkedIn", "Axion-IA.com : retrouvez Prénom-test sur LinkedIn."],
    ["un texte sans « Axion-IA.com »", "Bonjour, voici Prénom-test."],
  ])("refuse %s ⇒ repli déterministe (2 essais au plus)", async (_n, mauvais) => {
    const appeler = vi.fn(async () => mauvais);
    const r = await ecrireTexteCollaborateur(c(), "linkedin", { appeler });
    expect(appeler).toHaveBeenCalledTimes(2);
    expect(r.texte).toContain("collaboratrice du réseau Axion-IA.com");
    expect(r.texte).not.toContain(mauvais);
  });
  it("appel en panne ou sans réponse : repli, jamais d'exception", async () => {
    expect((await ecrireTexteCollaborateur(c(), "facebook", { appeler: async () => { throw new Error("x"); } })).texte).toContain("Axion-IA.com");
    expect((await ecrireTexteCollaborateur(c(), "facebook", { appeler: async () => null })).texte).toContain("Axion-IA.com");
  });
});

describe("G4 · extrait de la présentation (facultatif)", () => {
  it("la lecture du site accepte un extrait, et le texte le reprend", async () => {
    const { lireCollaborateursDuSite } = await import("@/services/collaborateurs/collaborateurs-du-site");
    const ligne = { ...c(), extrait: "Une phrase fictive de présentation." };
    const f = vi.fn(async () => new Response(JSON.stringify({ schemaVersion: 1, luLe: "2026-12-07T10:00:00.000Z", enLigne: [ligne] }), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
    const r = await lireCollaborateursDuSite({ env: { SITE_GUIDES_RESEAU_SECRET: "x".repeat(40), SITE_VIDEOS_URL: "https://exemple.test" }, fetch: f });
    expect(r.ok && r.enLigne[0].extrait).toBe("Une phrase fictive de présentation.");
    expect((await ecrireTexteCollaborateur(ligne, "linkedin")).texte).toContain("Une phrase fictive de présentation.");
  });
});
