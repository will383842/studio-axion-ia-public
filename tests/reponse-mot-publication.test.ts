/** T10 PR3 · réponse privée au mot d'une publication : décision pure + porte (registre « une réponse par personne et par publication »). Données fictives. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decisionReponseMot, type EntreeDecisionReponseMot, type PublicationReponseMot } from "@/domaine/guide-reseau/reponse-mot-publication";

vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({})) }));
const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { porteReponseMotPublication, PARAM_REPONSES_MOT_PUBLICATION } = await import("@/services/parcours-reponse-mot");
const { lireParametre } = await import("@/services/_commun");

const pub = (extra: Partial<PublicationReponseMot> = {}): PublicationReponseMot => ({
  id: "pub-1", reseau: "instagram", statut: "programmee", via: "zernio", motCommentaire: "GUIDE", guideId: "gde-aaaaaa",
  idPostPlateforme: "post-fictif-1", reponseAutoMot: true, ...extra,
});
const entree = (extra: Partial<EntreeDecisionReponseMot> = {}, p: PublicationReponseMot[] = [pub()]): EntreeDecisionReponseMot => ({
  interrupteurGlobal: true, reseau: "instagram", idPostPlateforme: "post-fictif-1", texteCommentaire: "GUIDE", publications: p, dejaServi: false, ...extra,
});

describe("décision pure", () => {
  it("mot exact : répond avec le guide lié", () => {
    expect(decisionReponseMot(entree())).toEqual({ action: "repondre", publicationId: "pub-1", mot: "GUIDE", guideId: "gde-aaaaaa" });
  });
  it("mot exact malgré casse, accents et ponctuation de bord", () => {
    expect(decisionReponseMot(entree({ texteCommentaire: " guide ! " })).action).toBe("repondre");
  });
  it.each(["GUIDES", "GUIDE merci", "AUTRE", "", null, undefined, "STOP"])("autre mot (%s) : silence", (t) => {
    expect(decisionReponseMot(entree({ texteCommentaire: t as string | null }))).toEqual({ action: "silence", motif: "mot_different" });
  });
  it("le mot d'une AUTRE publication ne répond pas ici", () => {
    const autre = pub({ id: "pub-2", motCommentaire: "OUTIL", idPostPlateforme: "post-fictif-2" });
    expect(decisionReponseMot(entree({ texteCommentaire: "OUTIL" }, [pub(), autre]))).toEqual({ action: "silence", motif: "mot_different" });
  });
  it("interrupteur global éteint : silence", () => {
    expect(decisionReponseMot(entree({ interrupteurGlobal: false }))).toEqual({ action: "silence", motif: "interrupteur_eteint" });
  });
  it("réponse automatique éteinte ou absente : silence", () => {
    expect(decisionReponseMot(entree({}, [pub({ reponseAutoMot: false })]))).toEqual({ action: "silence", motif: "auto_eteinte" });
    expect(decisionReponseMot(entree({}, [pub({ reponseAutoMot: undefined })]))).toEqual({ action: "silence", motif: "auto_eteinte" });
  });
  it.each(["linkedin", "tiktok", "youtube", "pinterest", "x"])("réseau non admis (%s) : silence", (r) => {
    expect(decisionReponseMot(entree({ reseau: r }, [pub({ reseau: r as PublicationReponseMot["reseau"] })]))).toEqual({ action: "silence", motif: "reseau_non_admis" });
  });
  it("Story : jamais de réponse", () => {
    expect(decisionReponseMot(entree({}, [pub({ story: true })]))).toEqual({ action: "silence", motif: "reseau_non_admis" });
  });
  it("réseau du commentaire différent de celui de la publication : silence", () => {
    expect(decisionReponseMot(entree({ reseau: "facebook" })).action).toBe("silence");
  });
  it("publication retirée, en échec ou simulée : silence", () => {
    expect(decisionReponseMot(entree({}, [pub({ retireeLe: "2026-12-01T10:00:00.000Z" })]))).toEqual({ action: "silence", motif: "publication_inactive" });
    expect(decisionReponseMot(entree({}, [pub({ statut: "echec" })])).action).toBe("silence");
    expect(decisionReponseMot(entree({}, [pub({ via: "simulation" })])).action).toBe("silence");
  });
  it("deux publications actives pour le même post : silence (ambigu)", () => {
    expect(decisionReponseMot(entree({}, [pub(), pub({ id: "pub-2" })]))).toEqual({ action: "silence", motif: "publication_ambigue" });
  });
  it("guide absent : silence", () => {
    expect(decisionReponseMot(entree({}, [pub({ guideId: undefined })]))).toEqual({ action: "silence", motif: "guide_absent" });
  });
  it("personne déjà servie : silence", () => {
    expect(decisionReponseMot(entree({ dejaServi: true }))).toEqual({ action: "silence", motif: "deja_servi" });
  });
  it("post inconnu, sans mot ou sans identifiant : hors périmètre (parcours existant inchangé)", () => {
    expect(decisionReponseMot(entree({ idPostPlateforme: "autre-post" }))).toEqual({ action: "hors_perimetre" });
    expect(decisionReponseMot(entree({ idPostPlateforme: null }))).toEqual({ action: "hors_perimetre" });
    expect(decisionReponseMot(entree({}, [pub({ motCommentaire: undefined })]))).toEqual({ action: "hors_perimetre" });
  });
});

describe("porte (registre d'idempotence)", () => {
  const charge = (extra: Record<string, unknown> = {}) => ({ reseau: "instagram", idPostPlateforme: "post-fictif-1", idCommentaire: "com-fictif-1", motSeul: "GUIDE", ...extra });
  const appel = (c: Record<string, unknown>, extra: { interrupteurGlobal?: boolean; empreinteAuteur?: string } = {}) =>
    porteReponseMotPublication({ interrupteurGlobal: true, charge: c, empreinteAuteur: "emp-personne-A", maintenantMs: Date.parse("2026-12-02T10:00:00Z"), ...extra });
  beforeEach(async () => {
    reinitialiserDepots();
    await depots().publications.enregistrer({ ...pub(), id: "pub-1" } as never);
  });
  it("mot exact : répond et réserve la place", async () => {
    expect((await appel(charge())).action).toBe("repondre");
    expect(Object.keys(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {}))).toEqual(["emp-personne-A|pub-1"]);
  });
  it("le même commentaire rejoué repasse (report, réessai)", async () => {
    await appel(charge());
    expect((await appel(charge())).action).toBe("repondre");
  });
  it("doublon : un AUTRE commentaire de la même personne sur la même publication est écarté", async () => {
    await appel(charge());
    expect(await appel(charge({ idCommentaire: "com-fictif-2" }))).toEqual({ action: "silence", motif: "deja_servi" });
  });
  it("personne déjà servie, deux commentaires simultanés : un seul passe", async () => {
    const r = await Promise.all([appel(charge({ idCommentaire: "c-a" })), appel(charge({ idCommentaire: "c-b" }))]);
    expect(r.filter((x) => x.action === "repondre")).toHaveLength(1);
  });
  it("une autre personne est servie", async () => {
    await appel(charge());
    expect((await appel(charge({ idCommentaire: "com-fictif-3" }), { empreinteAuteur: "emp-personne-B" })).action).toBe("repondre");
  });
  it("interrupteur éteint : silence et aucune écriture", async () => {
    expect(await appel(charge(), { interrupteurGlobal: false })).toEqual({ action: "silence", motif: "interrupteur_eteint" });
    expect(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {})).toEqual({});
  });
  it("autre mot ou réseau non admis : silence et aucune écriture", async () => {
    expect((await appel(charge({ motSeul: "AUTRE" }))).action).toBe("silence");
    expect((await appel(charge({ reseau: "linkedin" }))).action).toBe("silence");
    expect(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {})).toEqual({});
  });
  it("réponse automatique éteinte (défaut) : silence", async () => {
    await depots().publications.enregistrer({ ...pub({ reponseAutoMot: undefined }), id: "pub-1" } as never);
    expect(await appel(charge())).toEqual({ action: "silence", motif: "auto_eteinte" });
  });
  it("le registre ne contient aucun identifiant brut ni texte", async () => {
    await appel(charge());
    const brut = JSON.stringify(await lireParametre(PARAM_REPONSES_MOT_PUBLICATION, {}));
    expect(brut).not.toContain("com-fictif-1");
    expect(brut).not.toContain("GUIDE");
    expect(brut).not.toContain("post-fictif-1");
  });
});
