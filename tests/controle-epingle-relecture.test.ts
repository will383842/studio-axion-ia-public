/**
 * Corrections de la relecture du contrôle SEO avant départ : un test par bloquant, rouge sans le correctif.
 * Données fictives, aucun réseau (la lecture de la page est simulée au niveau du module de lecture).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { controlerEpingleAvantDepart, motColle, type EntreeControleDepart, type PageLue } from "@/domaine/epingles/controle-avant-depart";
import { controlerDemandeAvantEnvoi } from "@/services/epingles/controle-epingle-depart";
import { lirePageCible, viderCacheLecturePage } from "@/services/epingles/lecture-page-cible";
import { INTERRUPTEURS_PUBLICATION, CLE_CONTROLE_EPINGLE_ACTIF, interrupteurAllume, trouverInterrupteurPublication } from "@/domaine/interrupteurs/registre";

const LIEN = "https://axion-ia.com/fr/blog/formation-ia-dirigeants";
const TITRE = "Formation IA 2026 : le guide pour dirigeants de PME";
const ALT = `Visuel vertical bleu et orange montrant un dirigeant devant un tableau de bord, avec le titre ${TITRE} inscrit en grand au centre.`;
const MAINTENANT = "2026-11-10T08:00:00Z";

const page = (corps: string, h1 = "Formation IA 2026 pour dirigeants"): PageLue => ({
  etat: "lue", statut: 200, redirigee: false,
  html: `<html><head><title>t</title><link rel="canonical" href="${LIEN}"></head><body><main><h1>${h1}</h1><p>${corps}</p></main></body></html>`,
});
const entree = (ep: Partial<EntreeControleDepart["epingle"]> = {}, p: Partial<EntreeControleDepart> = {}): EntreeControleDepart => ({
  reseau: "pinterest", epingle: { id: "vis_a", titre: TITRE, texteAlternatif: ALT, lien: LIEN, dateEnvoi: "2026-11-12T10:00:00Z", ...ep },
  page: page("formation dirigeants entreprise ".repeat(150)), autres: [], maintenant: MAINTENANT, ...p,
});
const bloquants = (e: EntreeControleDepart) => controlerEpingleAvantDepart(e).bloquants.map((c) => c.regle);

describe("1 · mot collé : les marques ne sont plus bloquées", () => {
  it("ChatGPT, OpenAI, LinkedIn, WhatsApp, DeepSeek passent", () => {
    for (const m of ["ChatGPT", "OpenAI", "LinkedIn", "WhatsApp", "DeepSeek", "iOS", "macOS"]) expect(motColle(`Formation ${m} pour dirigeants`), m).toBeUndefined();
  });
  it("FormationIA (minuscule + sigle + fin ou minuscule) et un mot de plus de 25 lettres restent bloqués", () => {
    expect(motColle("FormationIA pour dirigeants")).toBe("FormationIA");
    expect(motColle("FormationIAavancée pour dirigeants")).toBe("FormationIAavancée");
    expect(motColle(`Formation ${"a".repeat(26)}`)).toBeDefined();
  });
  it("dans le H1 de la page : un H1 avec ChatGPT ne bloque pas la règle 4", () => {
    expect(bloquants(entree({}, { page: page("formation dirigeants entreprise ".repeat(150), "Formation ChatGPT et LinkedIn pour dirigeants") }))).not.toContain(4);
  });
});

describe("2 · lecture : seuls 404, 410 et redirection condamnent la page", () => {
  const rep = (statut: number, entetes: Record<string, string> = {}) => async () => ({ status: statut, headers: new Headers(entetes), text: async () => "<html></html>" }) as Pick<Response, "status" | "headers" | "text">;
  beforeEach(() => viderCacheLecturePage());
  it("401, 403, 408, 425 : incertain", async () => {
    for (const s of [401, 403, 408, 425]) expect(await lirePageCible(LIEN, { http: rep(s), cacheMs: 0 }), String(s)).toMatchObject({ etat: "incertaine" });
  });
  it("tout 403 avec cf-mitigated, ou un autre statut inattendu : incertain", async () => {
    expect(await lirePageCible(LIEN, { http: rep(403, { "cf-mitigated": "challenge" }), cacheMs: 0 })).toMatchObject({ etat: "incertaine" });
    expect(await lirePageCible(LIEN, { http: rep(418), cacheMs: 0 })).toMatchObject({ etat: "incertaine" });
  });
  it("404, 410 et redirection : lus, donc bloquants", async () => {
    for (const s of [404, 410, 301]) expect(await lirePageCible(LIEN, { http: rep(s), cacheMs: 0 }), String(s)).toMatchObject({ etat: "lue", statut: s });
    expect(bloquants(entree({}, { page: { etat: "lue", statut: 410, redirigee: false, html: "" } }))).toContain(1);
  });
  it("le domaine n'a que des avertissements pour un statut douteux", () => {
    const r = controlerEpingleAvantDepart(entree({}, { page: { etat: "lue", statut: 403, redirigee: false, html: "<html></html>" } }));
    expect(r.bloquants.map((c) => c.regle)).not.toContain(1);
  });
});

describe("4 · règle 8 : min(2, mots distinctifs)", () => {
  it("un seul mot distinctif, présent : passe ; absent : bloque ; aucun mot distinctif : rien", () => {
    const seul = { titre: "Formation IA 2026 : le guide", titreVisuel: "" };
    expect(bloquants(entree(seul, { page: page("formation ".repeat(400)) }))).not.toContain(8);
    expect(bloquants(entree(seul, { page: page("cuisine jardin voyage ".repeat(200), "Cuisine de saison") }))).toContain(8);
    expect(bloquants(entree({ titre: "IA 2026 : le tout", titreVisuel: "" }, { page: page("cuisine jardin voyage ".repeat(200), "Cuisine de saison") }))).not.toContain(8);
  });
});

describe("5 · règle 7 à l'envoi", () => {
  it("aucun texte alternatif fourni : règle sautée (avertissement), pas de blocage", () => {
    const r = controlerEpingleAvantDepart(entree({ texteAlternatif: "" }, { moment: "envoi" }));
    expect(r.bloquants.map((c) => c.regle)).not.toContain(7);
    expect(r.avertissements.map((c) => c.regle)).toContain(7);
    expect(bloquants(entree({ texteAlternatif: "" }))).toContain(7);
  });
  it("texte générique déjà programmé : avertissement à l'envoi, refus à la validation", () => {
    const generique = { texteAlternatif: `Image verticale avec le titre ${TITRE} et l'adresse axion-ia.com` };
    const envoi = controlerEpingleAvantDepart(entree(generique, { moment: "envoi" }));
    expect(envoi.bloquants.map((c) => c.regle)).not.toContain(7);
    expect(envoi.avertissements.map((c) => c.regle)).toContain(7);
    expect(bloquants(entree(generique))).toContain(7);
  });
  it("controlerDemandeAvantEnvoi : une demande Pinterest sans alt n'est pas refusée pour la règle 7", async () => {
    const deps = { lirePage: async () => page("formation dirigeants entreprise ".repeat(150)), lireSitemaps: vi.fn(async () => undefined), lireReglage: async () => undefined, maintenant: () => MAINTENANT };
    const r = await controlerDemandeAvantEnvoi({ reseau: "pinterest", texte: "", date: "2026-11-12T10:00:00Z", epingle: { titre: TITRE, lien: LIEN } }, deps);
    expect(r?.bloquants.map((c) => c.regle)).not.toContain(7);
    // À l'envoi, les sitemaps ne sont pas lus (et la règle 11 n'en parle pas).
    expect(deps.lireSitemaps).not.toHaveBeenCalled();
    expect(r?.avertissements.map((c) => c.regle)).not.toContain(11);
  });
});

describe("6 · mots-clés du titre", () => {
  it("intelligence artificielle, agent, GPT, LLM, Copilot, RAG sont acceptés ; « orage » non", () => {
    for (const t of [
      "Intelligence artificielle en PME : le guide pour dirigeants", "Agent commercial autonome : le guide pour dirigeants de PME",
      "GPT en entreprise : le guide pour dirigeants de PME à lire", "LLM en entreprise : le guide pour dirigeants de PME à lire",
      "Copilot en entreprise : le guide pour dirigeants de PME à lire", "RAG en entreprise : le guide pour dirigeants de PME à lire",
    ]) expect(bloquants(entree({ titre: t, titreVisuel: t, texteAlternatif: ALT.replace(TITRE, t) })), t).not.toContain(6);
    expect(bloquants(entree({ titre: "Un orage de nouveautés pour les dirigeants de PME" }))).toContain(6);
  });
});

describe("7 · hors Pinterest : seuls les liens https://axion-ia.com/fr/… sont contrôlés", () => {
  const deps = { lirePage: async () => page("x", "H1"), lireReglage: async () => undefined, maintenant: () => MAINTENANT };
  it("racine, /fr seul, /fr avec paramètre : acceptés, aucune lecture", async () => {
    const lirePage = vi.fn(deps.lirePage);
    for (const lien of ["https://axion-ia.com", "https://axion-ia.com/fr", "https://axion-ia.com/fr?ref=a", "https://axion-ia.com/?x=1"]) {
      const r = await controlerDemandeAvantEnvoi({ reseau: "linkedin", texte: `À lire : ${lien}`, date: MAINTENANT }, { ...deps, lirePage });
      expect(r, lien).toBeUndefined();
    }
    expect(lirePage).not.toHaveBeenCalled();
    expect(controlerEpingleAvantDepart(entree({ lien: "https://axion-ia.com/fr?ref=a" }, { reseau: "instagram" })).ok).toBe(true);
    expect(controlerEpingleAvantDepart(entree({ lien: "https://axion-ia.com/" }, { reseau: "tiktok" }))).toMatchObject({ ok: true, bloquants: [], avertissements: [] });
  });
  it("un lien /fr/… est contrôlé (règle 2 sur noindex)", async () => {
    const noindex: PageLue = { etat: "lue", statut: 200, redirigee: false, html: `<head><meta name="robots" content="noindex"><link rel="canonical" href="${LIEN}"></head>` };
    const r = await controlerDemandeAvantEnvoi({ reseau: "linkedin", texte: `À lire : ${LIEN}`, date: MAINTENANT }, { ...deps, lirePage: async () => noindex });
    expect(r?.bloquants.map((c) => c.regle)).toEqual([2]);
  });
});

describe("interrupteur publication.controle_epingle_actif", () => {
  it("déclaré au registre, allumé par défaut, seule la valeur false l'éteint, basculable", () => {
    const def = trouverInterrupteurPublication("controle-epingle")!;
    expect(def.cle).toBe("publication.controle_epingle_actif");
    expect(CLE_CONTROLE_EPINGLE_ACTIF).toBe(def.cle);
    expect(INTERRUPTEURS_PUBLICATION).toContain(def);
    expect(interrupteurAllume(def, undefined)).toBe(true);
    expect(interrupteurAllume(def, true)).toBe(true);
    expect(interrupteurAllume(def, false)).toBe(false);
  });
});
