/**
 * Pinterest, R1b : les règles du lien (R1) branchées dans l'import en lot — le planificateur reçoit le lien normalisé
 * de chaque épingle prête et (tableau, lien normalisé) de chaque créneau déjà pris du compte. Dépôts en mémoire, faux
 * stockage, AUCUN appel réseau. Données fictives (axion-ia.com). NB : la règle K1 « même lien et même tableau déjà
 * programmés » refuse en amont, avant le planificateur, toute ligne de même lien sur un tableau déjà retenu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { CanalPublication } from "@/fournisseurs/types";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots, appliquerLot } = await import("@/donnees/memoire");
const { analyserLot, importerLot } = await import("@/services/epingles/import-lot");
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
const IDEES = `${COMPTE}:pin:111`;
const GUIDES = `${COMPTE}:pin:333`;
const ASTUCES = `${COMPTE}:pin:555`;
const CANAUX: CanalPublication[] = [
  { id: IDEES, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false },
  { id: GUIDES, organisationId: "zernio", nom: "Compte · Guides", service: "pinterest", genre: "tableau", deconnecte: false },
  { id: ASTUCES, organisationId: "zernio", nom: "Compte · Astuces", service: "pinterest", genre: "tableau", deconnecte: false },
];
let images: Record<string, { cle: string; debut: Uint8Array; taille: number; sha256: string }>;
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
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test")));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("R1b · règles du lien branchées dans l'import", () => {
  it("3 lignes, même URL (Idées, Guides, Idées), heures 08:30/12:30/17:30 : Idées et Guides le même jour (2 au plus, tableaux différents), la 3e refusée en amont (même lien et même tableau, K1)", async () => {
    deposer(1); deposer(2); deposer(3);
    const url = "https://axion-ia.com/meme-lien";
    const r = await analyserLot(deps(), saisie(json(
      ligne(1, { url, tableau: "Idées" }),
      ligne(2, { url, tableau: "Guides" }),
      ligne(3, { url, tableau: "Idées" }),
    ), { heures: ["08:30", "12:30", "17:30"] }));
    expect(r.lignes.map((l) => l.statut)).toEqual(["pret", "pret", "refusee"]);
    expect(r.lignes[0].placement).toMatchObject({ jour: "2099-01-05", heure: "08:30", tableau: IDEES });
    expect(r.lignes[1].placement).toMatchObject({ jour: "2099-01-05", heure: "12:30", tableau: GUIDES });
    // Le planificateur (R1) n'aurait de toute façon pas posé la 3e avant J+3 ; le contrôle K1 la refuse avant.
    expect(r.lignes[2].raisons.join()).toContain("même lien et même tableau");
  });

  it("lien X déjà sur Idées le jour J : Guides posé le jour J à une autre heure (>= 2 h), Idées refusé (même lien et même tableau)", async () => {
    deposer(1); deposer(2); deposer(3);
    const url = "https://axion-ia.com/lien-x";
    const premier = await importerLot(deps(), saisie(json(ligne(1, { url, tableau: "Idées" })), { heures: ["08:30"] }));
    expect(premier.crees).toBe(1);
    const creneau = (await depots().creneauxEditoriaux.lister())[0];
    expect(creneau.jourVise).toBe("2099-01-05");
    const r = await analyserLot(deps(), saisie(json(
      ligne(2, { url, tableau: "Guides" }),
      ligne(3, { url, tableau: "Idées" }),
    )));
    expect(r.lignes.map((l) => l.statut)).toEqual(["pret", "refusee"]);
    // « pas avant J+3 » sur Idées : le contrôle K1 est encore plus strict (refus net).
    expect(r.lignes[1].raisons.join()).toContain("même lien et même tableau");
    const p = r.lignes[0].placement!;
    expect(p.jour).toBe("2099-01-05"); // même jour : autre tableau, 2 au plus
    expect(p.heure).not.toBe("08:30"); // autre heure : 08:30 est prise
    const ecartMinutes = Math.abs(Date.parse(p.instant) - Date.parse(creneau.heuresParReseau.pinterest!)) / 60_000;
    expect(ecartMinutes).toBeGreaterThanOrEqual(120);
  });

  it("le même lien écrit avec « ?utm_source=x » est traité comme le même lien (refus même tableau, espacement de 3 jours sinon)", async () => {
    deposer(1); deposer(2); deposer(3);
    const url = "https://axion-ia.com/lien-utm";
    await importerLot(deps(), saisie(json(ligne(1, { url, tableau: "Idées" })), { heures: ["08:30"] }));
    const r = await analyserLot(deps(), saisie(json(
      ligne(2, { url: `${url}?utm_source=x`, tableau: "Idées" }),
      ligne(3, { url: `${url}?utm_source=x`, tableau: "Guides" }),
    ), { heures: ["08:30"] }));
    expect(r.lignes[0].statut).toBe("refusee");
    expect(r.lignes[0].raisons.join()).toContain("même lien et même tableau");
    expect(r.lignes[1].statut).toBe("pret");
    // Seule heure du lot déjà prise le jour J ; même lien normalisé → au moins 3 jours d'écart : J+3.
    expect(r.lignes[1].placement).toMatchObject({ jour: "2099-01-08", heure: "08:30" });
  });

  it("lot sans liens communs : placements identiques à avant (J 08:30, 12:30, 17:30)", async () => {
    deposer(1); deposer(2); deposer(3);
    const r = await analyserLot(deps(), saisie(json(
      ligne(1, { tableau: "Idées" }),
      ligne(2, { tableau: "Guides" }),
      ligne(3, { tableau: "Idées" }),
    ), { heures: ["08:30", "12:30", "17:30"] }));
    expect(r.lignes.map((l) => l.statut)).toEqual(["pret", "pret", "pret"]);
    expect(r.lignes.map((l) => `${l.placement?.jour} ${l.placement?.heure}`)).toEqual(["2099-01-05 08:30", "2099-01-05 12:30", "2099-01-05 17:30"]);
  });

  it("même lien sur Idées, Guides et Astuces, heures 08:30/12:30/17:30 : 2 le jour J, le 3e le J+3 à 08:30 (sans la règle du lien, il tomberait le jour J à 17:30)", async () => {
    deposer(1); deposer(2); deposer(3);
    const url = "https://axion-ia.com/meme-article-trois-tableaux";
    const r = await analyserLot(deps(), saisie(json(
      ligne(1, { url, tableau: "Idées" }),
      ligne(2, { url, tableau: "Guides" }),
      ligne(3, { url, tableau: "Astuces" }),
    ), { heures: ["08:30", "12:30", "17:30"] }));
    expect(r.lignes.map((l) => l.statut)).toEqual(["pret", "pret", "pret"]);
    expect(r.lignes[0].placement).toMatchObject({ jour: "2099-01-05", heure: "08:30", tableau: IDEES });
    expect(r.lignes[1].placement).toMatchObject({ jour: "2099-01-05", heure: "12:30", tableau: GUIDES });
    // 2 épingles du même lien au plus le même jour ; la 3e attend 3 jours (J+3).
    expect(r.lignes[2].placement).toMatchObject({ jour: "2099-01-08", heure: "08:30", tableau: ASTUCES });
  });
});
