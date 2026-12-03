import { describe, expect, it, vi } from "vitest";
import type { LotEcritures } from "@/domaine/depots";
import type { EnvoiPlanifie } from "@/domaine/envoi-planifie";
import type { Publication } from "@/domaine/types";
import { appliquerDateDiffuseur, changementDateDepuisDiffuseur, replanificationEnVol, type DepsAlignement } from "@/services/aligner-date-diffuseur";
import type { PostZernio } from "@/fournisseurs/publication/zernio-client";
import type { CreneauPlan } from "@/services/plan-editorial";

const STUDIO = "2026-12-05T08:30:00.000Z";
const ancien = "2026-12-01T00:00:00Z";
const pub = (sur: Partial<Publication> = {}): Publication =>
  ({ id: "pub_1", visuelId: "vis_1", reseau: "linkedin", statut: "programmee", via: "zernio", date: STUDIO, texte: "T", idExterne: "post-1", etatEnvoi: "envoye", cleEnvoi: "a".repeat(64), creeLe: ancien, modifieLe: ancien, ...sur }) as Publication;
const post = (sur: Partial<PostZernio> = {}): PostZernio => ({ _id: "post-1", status: "scheduled", scheduledFor: "2026-12-06T09:00:00.000Z", platforms: [], ...sur });
const o = (sur = {}) => ({ suitDiffuseur: true, replanificationEnVol: false, ...sur });

describe("changementDateDepuisDiffuseur", () => {
  it("écart : suivre la date de Zernio (réglage vrai)", () => {
    expect(changementDateDepuisDiffuseur(pub(), post(), o())).toEqual({ genre: "suivre", date: "2026-12-06T09:00:00.000Z" });
  });
  it("réglage faux : signaler (L0-11), et plus rien si déjà signalé", () => {
    expect(changementDateDepuisDiffuseur(pub(), post(), o({ suitDiffuseur: false }))).toEqual({ genre: "signaler", dateExterne: "2026-12-06T09:00:00.000Z" });
    expect(changementDateDepuisDiffuseur(pub({ dateExterne: "2026-12-06T09:00:00.000Z" }), post(), o({ suitDiffuseur: false }))).toEqual({ genre: "aucun" });
  });
  it("tolérance de 60 s", () => {
    expect(changementDateDepuisDiffuseur(pub(), post({ scheduledFor: "2026-12-05T08:31:00.000Z" }), o())).toEqual({ genre: "aucun" });
    expect(changementDateDepuisDiffuseur(pub(), post({ scheduledFor: "2026-12-05T08:31:00.001Z" }), o()).genre).toBe("suivre");
  });
  it("replanification du Studio en vol : aucun", () => {
    expect(changementDateDepuisDiffuseur(pub(), post(), o({ replanificationEnVol: true }))).toEqual({ genre: "aucun" });
  });
  it.each([
    ["publiée chez Zernio", pub(), post({ status: "published" })],
    ["publication publiée", pub({ statut: "publiee" }), post()],
    ["publication en échec", pub({ statut: "echec" }), post()],
    ["rapatriée (RAP-2 s'en charge)", pub({ rapatrieeLe: ancien }), post()],
    ["retirée", pub({ retireeLe: ancien }), post()],
    ["date illisible chez Zernio", pub(), post({ scheduledFor: "pas une date" })],
    ["date absente chez Zernio", pub(), post({ scheduledFor: undefined })],
    ["date du Studio illisible", pub({ date: "illisible" }), post()],
  ])("%s : aucun", (_n, p, po) => {
    expect(changementDateDepuisDiffuseur(p, po, o())).toEqual({ genre: "aucun" });
  });
  it("brouillon chez Zernio : suivi aussi", () => {
    expect(changementDateDepuisDiffuseur(pub({ statut: "brouillon" }), post({ status: "draft" }), o()).genre).toBe("suivre");
  });
});

describe("appliquerDateDiffuseur", () => {
  function monde(p = pub()) {
    const lots: LotEcritures[] = [];
    const envoi = { id: "e1", cle: "e1", videoId: "vis_1", creneauId: "cre_1", cleDiffuseur: p.cleEnvoi, reseau: "linkedin", versionCreneau: 0, jour: "2026-12-05", heure: "09:30", statut: "programme", creeLe: ancien, modifieLe: ancien } as EnvoiPlanifie;
    const creneau = { id: "cre_1", jourVise: "2026-12-05", heuresParReseau: { linkedin: STUDIO, instagram: "2026-12-07T09:00:00Z" }, compteCible: "c", visuelId: "vis_1", statut: "programme", decalages: 0, creeLe: ancien, modifieLe: ancien } as CreneauPlan;
    const deps: DepsAlignement = {
      publication: vi.fn(async () => p),
      envoiDeLaPublication: async () => envoi,
      creneau: async () => creneau,
      appliquer: async (lot) => void lots.push(lot),
      maintenant: () => new Date("2026-12-03T10:00:00Z"),
    };
    return { deps, lots };
  }

  it("un seul lot : publication, envoi et heure de ce réseau seulement ; dateExterne retiré", async () => {
    const m = monde(pub({ dateExterne: "2026-12-06T09:00:00.000Z" }));
    expect(await appliquerDateDiffuseur(m.deps, pub({ dateExterne: "2026-12-06T09:00:00.000Z" }), "2026-12-06T09:00:00.000Z")).toBe(true);
    expect(m.lots).toHaveLength(1);
    const par = (c: string) => m.lots[0].enregistrer.find((e) => e.collection === c)!.entite as never as Record<string, unknown>;
    expect(par("publications")).toMatchObject({ date: "2026-12-06T09:00:00.000Z" });
    expect(par("publications").dateExterne).toBeUndefined();
    expect(par("envoisPlanifies")).toMatchObject({ jour: "2026-12-06", heure: "10:00" });
    expect(par("creneauxEditoriaux").heuresParReseau).toEqual({ linkedin: "2026-12-06T09:00:00.000Z", instagram: "2026-12-07T09:00:00Z" });
  });

  it("publication changée depuis la lecture : rien n'est écrit", async () => {
    const m = monde(pub({ modifieLe: "2026-12-03T09:59:00Z" }));
    expect(await appliquerDateDiffuseur(m.deps, pub(), "2026-12-06T09:00:00.000Z")).toBe(false);
    expect(m.lots).toHaveLength(0);
  });

  it("date illisible ou écriture refusée : faux, jamais d'exception", async () => {
    const m = monde();
    expect(await appliquerDateDiffuseur(m.deps, pub(), "pas une date")).toBe(false);
    m.deps.appliquer = async () => {
      throw new Error("refus");
    };
    expect(await appliquerDateDiffuseur(m.deps, pub(), "2026-12-06T09:00:00.000Z")).toBe(false);
  });
});

describe("replanificationEnVol", () => {
  const T = Date.parse("2026-12-03T10:00:00Z");
  const marque = (v: string | undefined) => async () => v;
  it("marque récente : en vol", async () => {
    expect(await replanificationEnVol(marque("2026-12-03T09:55:00Z"), "pub_1", T)).toBe(true);
  });
  it("marque vide, absente, ancienne ou illisible : pas en vol", async () => {
    expect(await replanificationEnVol(marque(""), "pub_1", T)).toBe(false);
    expect(await replanificationEnVol(marque(undefined), "pub_1", T)).toBe(false);
    expect(await replanificationEnVol(marque("2026-12-03T09:40:00Z"), "pub_1", T)).toBe(false);
    expect(await replanificationEnVol(marque("n'importe quoi"), "pub_1", T)).toBe(false);
  });
  it("lecture en erreur : pas en vol", async () => {
    expect(await replanificationEnVol(async () => { throw new Error("x"); }, "pub_1", T)).toBe(false);
  });
});
