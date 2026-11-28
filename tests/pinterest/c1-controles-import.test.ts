/** C1 · contrôles ajoutés dans l'import d'épingles existant : prix, mots interdits (preuves), lien qui répond. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { CanalPublication } from "@/fournisseurs/types";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots, appliquerLot } = await import("@/donnees/memoire");
const { analyserLot, importerLot } = await import("@/services/epingles/import-lot");
const { contientPrix } = await import("@/domaine/epingles/prix");
const { creerVerifierLien } = await import("@/services/epingles/verifier-lien");
const { sousVerrou } = await import("@/services/_commun");

/* --- Image factice : en-tête PNG valide --- */
function png(l: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, l);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

const COMPTE = "compte-pin";
const CANAUX: CanalPublication[] = [
  { id: `${COMPTE}:pin:111`, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false },
  { id: `${COMPTE}:pin:333`, organisationId: "zernio", nom: "Compte · Guides", service: "pinterest", genre: "tableau", deconnecte: false },
];
let images: Record<string, { cle: string; debut: Uint8Array; taille: number; sha256: string }>;
let fetchFaux: ReturnType<typeof vi.fn>;
const ligne = (n: number, p: Record<string, unknown> = {}) => ({ titre: `Titre ${n}`, description: `Description ${n}`, url: `https://axion-ia.com/page-${n}`, tableau: "Idées", texteAlternatif: `Alt ${n}`, contenuIA: n % 2 === 0, image: `img${n}.png`, ...p });
const json = (...l: unknown[]) => JSON.stringify({ version: 1, epingles: l });
const deposer = (n: number, p: { sha?: string; octets?: Uint8Array } = {}) => { images[`img${n}.png`] = { cle: `epingles/pinterest/2x3/img${n}.png`, debut: p.octets ?? png(1000, 1500), taille: 4000, sha256: p.sha ?? String(n).padStart(64, "0") }; };
const saisie = (j: string, p: Record<string, unknown> = {}) => ({ json: j, compte: COMPTE, jourDepart: "2099-01-05", heures: ["08:30", "12:30", "17:30", "21:00"], ...p });

function deps() {
  const d = depots();
  return {
    maintenant: () => "2098-12-01T08:00:00.000Z",
    domaineSite: async () => "axion-ia.com",
    canaux: async () => CANAUX,
    heuresCadence: async () => ({ heures: ["08:30", "12:30", "17:30", "21:00"], ecartMinMinutes: 210 }),
    image: async (nom: string) => images[nom] ?? null,
    appliquerLot,
    verrou: sousVerrou,
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}

beforeEach(() => {
  reinitialiserDepots();
  images = {};
  fetchFaux = vi.fn(() => Promise.reject(new Error("aucun appel réel dans ce test")));
  vi.stubGlobal("fetch", fetchFaux);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const signe = String.fromCharCode(0x20ac);
const montant = "12" + " " + signe;

describe("C1 · contientPrix (pur)", () => {
  it("vrai pour montant + signe euro, « 12 euros », « 3 k eur », « TTC », « H.T. »", () => {
    expect(contientPrix(montant)).toBe(true);
    expect(contientPrix("12 euros")).toBe(true);
    expect(contientPrix("3 k eur")).toBe(true);
    expect(contientPrix("TTC")).toBe(true);
    expect(contientPrix("H.T.")).toBe(true);
  });
  it("faux pour « HTML », « le prix d'un outil », « tarif », texte vide", () => {
    expect(contientPrix("HTML")).toBe(false);
    expect(contientPrix("le prix d'un outil")).toBe(false);
    expect(contientPrix("tarif")).toBe(false);
    expect(contientPrix("")).toBe(false);
  });
});

describe("C1 · prix refusé dans le schéma du lot", () => {
  it("titre avec un montant → « refusee », raison « prix interdit »", async () => {
    const r = await analyserLot(deps(), saisie(json(ligne(1, { titre: "Titre " + montant }))));
    expect(r.lignes[0].statut).toBe("refusee");
    expect(r.lignes[0].raisons.join(" ")).toContain("prix interdit");
  });
  it("description avec un montant → « refusee », raison « prix interdit »", async () => {
    const r = await analyserLot(deps(), saisie(json(ligne(1, { description: "Desc " + montant }))));
    expect(r.lignes[0].statut).toBe("refusee");
    expect(r.lignes[0].raisons.join(" ")).toContain("prix interdit");
  });
  it("texte alternatif avec un montant → « refusee », raison « prix interdit »", async () => {
    const r = await analyserLot(deps(), saisie(json(ligne(1, { texteAlternatif: "Alt " + montant }))));
    expect(r.lignes[0].statut).toBe("refusee");
    expect(r.lignes[0].raisons.join(" ")).toContain("prix interdit");
  });
});

describe("C1 · mots interdits déjà contrôlés (preuves)", () => {
  const ville = ["Gre", "noble"].join("");
  it("description avec « aucun gain garanti » → raison « mot interdit »", async () => {
    const r = await analyserLot(deps(), saisie(json(ligne(1, { description: "Texte aucun gain garanti" }))));
    expect(r.lignes[0].statut).toBe("refusee");
    expect(r.lignes[0].raisons.join(" ")).toContain("mot interdit");
  });
  it("titre avec la ville interdite → raison « mot interdit »", async () => {
    const r = await analyserLot(deps(), saisie(json(ligne(1, { titre: "Titre " + ville }))));
    expect(r.lignes[0].statut).toBe("refusee");
    expect(r.lignes[0].raisons.join(" ")).toContain("mot interdit");
  });
});

describe("C1 · lien vérifié dans analyserLot", () => {
  it("verifierLien qui refuse l'URL de la ligne 2 : ligne 2 refusée, ligne 1 prête", async () => {
    deposer(1); deposer(2);
    const verifierLien = vi.fn(async (url: string) => (url.includes("page-2") ? "lien : ne répond pas (code 404)" : null));
    const r = await analyserLot({ ...deps(), verifierLien }, saisie(json(ligne(1), ligne(2))));
    expect(r.lignes.map((l) => l.statut)).toEqual(["pret", "refusee"]);
    expect(r.lignes[1].raisons.join(" ")).toContain("404");
  });
  it("lien mort + image manquante : refusée, jamais « en attente d'image »", async () => {
    deposer(1);
    const verifierLien = vi.fn(async (url: string) => (url.includes("page-2") ? "lien : ne répond pas (code 404)" : null));
    const r = await analyserLot({ ...deps(), verifierLien }, saisie(json(ligne(1), ligne(2))));
    expect(r.lignes[1].statut).toBe("refusee");
    expect(r.imagesAttendues).toEqual([]);
    expect(r.lignes[1].raisons.join(" ")).toContain("404");
  });
  it("même URL sur deux lignes (tableaux différents) → UNE seule vérification", async () => {
    deposer(1); deposer(2);
    const verifierLien = vi.fn(async () => null);
    const url = "https://axion-ia.com/page-commune";
    const r = await analyserLot({ ...deps(), verifierLien }, saisie(json(ligne(1, { url, tableau: "Idées" }), ligne(2, { url, tableau: "Guides" }))));
    expect(verifierLien).toHaveBeenCalledTimes(1);
    expect(r.lignes.map((l) => l.statut)).toEqual(["pret", "pret"]);
  });
  it("sans verifierLien : aucun appel réseau", async () => {
    deposer(1);
    const r = await analyserLot(deps(), saisie(json(ligne(1))));
    expect(fetchFaux).not.toHaveBeenCalled();
    expect(r.lignes[0].statut).toBe("pret");
  });
});

describe("C1 · creerVerifierLien", () => {
  const reponse = (status: number) => new Response(null, { status });
  it("statut 200 → null", async () => {
    expect(await creerVerifierLien({ appeler: vi.fn(async () => reponse(200)) })("https://exemple.fr/p")).toBeNull();
  });
  it("statut 404 → raison contenant « 404 »", async () => {
    expect(await creerVerifierLien({ appeler: vi.fn(async () => reponse(404)) })("https://exemple.fr/p")).toContain("404");
  });
  it("statut 301 → raison contenant « redirige »", async () => {
    expect(await creerVerifierLien({ appeler: vi.fn(async () => reponse(301)) })("https://exemple.fr/p")).toContain("redirige");
  });
  it("HEAD 405 puis GET 200 → null, 2 appels, le 2e en GET", async () => {
    const appeler = vi.fn(async (_url: unknown, init?: { method?: string }) => (init?.method === "GET" ? reponse(200) : reponse(405)));
    expect(await creerVerifierLien({ appeler })("https://exemple.fr/p")).toBeNull();
    expect(appeler).toHaveBeenCalledTimes(2);
    expect(appeler.mock.calls[1][1]).toMatchObject({ method: "GET" });
  });
  it("appeler qui ne répond jamais (delaiMs 50) → raison contenant « délai »", async () => {
    const appeler = vi.fn(() => new Promise<Response>(() => {}));
    expect(await creerVerifierLien({ appeler, delaiMs: 50 })("https://exemple.fr/p")).toContain("délai");
  });
  it("appeler qui lève → raison", async () => {
    const appeler = vi.fn(async () => { throw new Error("réseau"); });
    expect(await creerVerifierLien({ appeler })("https://exemple.fr/p")).toContain("ne répond pas");
  });
  it("adresse non https → raison, appeler jamais appelé", async () => {
    const appeler = vi.fn(async () => reponse(200));
    expect(await creerVerifierLien({ appeler })("http://exemple.fr/p")).toContain("non https");
    expect(appeler).not.toHaveBeenCalled();
  });
});

describe("C1b · contournements du contrôle de prix (audit Opus #1830)", () => {
  const zw = String.fromCharCode(0x200b), shy = String.fromCharCode(0x00ad), cyrE = String.fromCharCode(0x0435);
  it("caractères invisibles et homoglyphes ne cachent pas un prix", () => {
    expect(contientPrix("12" + zw + "eur")).toBe(true);
    expect(contientPrix("12 eu" + shy + "ros")).toBe(true);
    expect(contientPrix("12 " + cyrE + "uros")).toBe(true);
    expect(contientPrix("1490 H" + zw + "T")).toBe(true);
  });
  it("autres signes monétaires, HT/TTC en minuscules ou sans point final, « prix : 1490 »", () => {
    expect(contientPrix("12 $")).toBe(true);
    expect(contientPrix("12 " + String.fromCharCode(0xa3))).toBe(true);
    expect(contientPrix("1 490 HT")).toBe(true);
    expect(contientPrix("1.490,00 EUR")).toBe(true);
    expect(contientPrix("1490 ht")).toBe(true);
    expect(contientPrix("990 ttc")).toBe(true);
    expect(contientPrix("1490 h.t.")).toBe(true);
    expect(contientPrix("1490 T.T.C")).toBe(true);
    expect(contientPrix("Prix : 1490")).toBe(true);
    expect(contientPrix("tarif 990")).toBe(true);
  });
  it("années, pourcentages, heures et mots courants restent acceptés", () => {
    expect(contientPrix("Les tendances 2027")).toBe(false);
    expect(contientPrix("30 % de temps gagné")).toBe(false);
    expect(contientPrix("8 h par semaine")).toBe(false);
    expect(contientPrix("10 heures gagnées")).toBe(false);
    expect(contientPrix("HTTPS et HTML")).toBe(false);
    expect(contientPrix("le prix d'un outil")).toBe(false);
  });
});

describe("C1b · vérification des liens hors du verrou global", () => {
  it("importerLot appelle verifierLien avant de prendre le verrou", async () => {
    deposer(1);
    let dansVerrou = false;
    const appelsDansVerrou: boolean[] = [];
    const verifierLien = vi.fn(async () => { appelsDansVerrou.push(dansVerrou); return null; });
    const verrou = async <T>(f: () => Promise<T>): Promise<T> => { dansVerrou = true; try { return await f(); } finally { dansVerrou = false; } };
    const res = await importerLot({ ...deps(), verifierLien, verrou } as never, saisie(json(ligne(1))));
    expect(appelsDansVerrou.length).toBeGreaterThan(0);
    expect(appelsDansVerrou.every((x) => !x)).toBe(true);
    expect(res.rapport.lignes[0].statut).toBe("pret");
  });
});
