/** T10 PR2 · registre « mot à commenter par publication » : liste, recherche, conflits, mots pour l'aperçu (fonctions pures). */
import { describe, expect, it } from "vitest";
import {
  detecterConflitsMots,
  listerMotsPublications,
  motsPourApercu,
  publicationActivePourMot,
  publicationsDuMot,
  type PublicationMot,
} from "@/domaine/guide-reseau/registre-mots-publication";

const p = (id: string, extra: Partial<PublicationMot> = {}): PublicationMot => ({
  id,
  reseau: "instagram",
  statut: "programmee",
  via: "zernio",
  motCommentaire: "GUIDE",
  guideId: "gde-aaaaaa",
  ...extra,
});

describe("publicationActivePourMot", () => {
  it("accepte un post programmé avec un mot valide", () => expect(publicationActivePourMot(p("a"))).toBe(true));
  it("accepte brouillon et publiée", () => {
    expect(publicationActivePourMot(p("a", { statut: "brouillon" }))).toBe(true);
    expect(publicationActivePourMot(p("a", { statut: "publiee" }))).toBe(true);
  });
  it.each([
    ["échec", { statut: "echec" as const }],
    ["retirée", { retireeLe: "2026-12-01T10:00:00.000Z" }],
    ["simulation", { via: "simulation" as const }],
    ["Story", { story: true }],
    ["réseau sans mot", { reseau: "pinterest" as const }],
    ["mot absent", { motCommentaire: undefined }],
    ["mot invalide", { motCommentaire: "x" }],
    ["mot d'opposition", { motCommentaire: "STOP" }],
  ])("refuse : %s", (_n, extra) => expect(publicationActivePourMot(p("a", extra))).toBe(false));
});

describe("listerMotsPublications", () => {
  it("normalise le mot et ignore les publications sans mot", () => {
    const r = listerMotsPublications([p("a", { motCommentaire: " guidé! " }), p("b", { motCommentaire: undefined }), p("c", { reseau: "tiktok" })]);
    expect(r).toEqual([{ publicationId: "a", reseau: "instagram", reseauSite: "instagram", mot: "GUIDE", guideId: "gde-aaaaaa" }]);
  });
  it("guide vide ou absent : null", () => {
    expect(listerMotsPublications([p("a", { guideId: undefined }), p("b", { guideId: "  " })]).map((e) => e.guideId)).toEqual([null, null]);
  });
});

describe("publicationsDuMot", () => {
  const pubs = [p("a"), p("b", { reseau: "facebook" }), p("c", { motCommentaire: "PRIX" })];
  it("trouve par mot normalisé (casse, accents)", () => {
    expect(publicationsDuMot(pubs, "guide").map((e) => e.publicationId)).toEqual(["a", "b"]);
    expect(publicationsDuMot(pubs, "Prîx !").map((e) => e.publicationId)).toEqual(["c"]);
  });
  it("filtre par réseau", () => expect(publicationsDuMot(pubs, "GUIDE", "facebook").map((e) => e.publicationId)).toEqual(["b"]));
  it("mot invalide ou inconnu : vide", () => {
    expect(publicationsDuMot(pubs, "x")).toEqual([]);
    expect(publicationsDuMot(pubs, "INCONNU")).toEqual([]);
  });
});

describe("detecterConflitsMots", () => {
  it("même mot, même réseau, guides différents : conflit", () => {
    const r = detecterConflitsMots([p("a"), p("b", { guideId: "gde-bbbbbb" })]);
    expect(r).toEqual([{ mot: "GUIDE", reseau: "instagram", publicationIds: ["a", "b"], guides: ["gde-aaaaaa", "gde-bbbbbb"] }]);
  });
  it("un guide renseigné contre un guide absent : conflit", () => {
    const r = detecterConflitsMots([p("a"), p("b", { guideId: undefined })]);
    expect(r).toHaveLength(1);
    expect(r[0].guides).toEqual([null, "gde-aaaaaa"]);
  });
  it("même guide : pas de conflit", () => expect(detecterConflitsMots([p("a"), p("b")])).toEqual([]));
  it("réseaux différents : pas de conflit", () => {
    expect(detecterConflitsMots([p("a"), p("b", { reseau: "facebook", guideId: "gde-bbbbbb" })])).toEqual([]);
  });
  it("mots différents : pas de conflit", () => {
    expect(detecterConflitsMots([p("a"), p("b", { motCommentaire: "PRIX", guideId: "gde-bbbbbb" })])).toEqual([]);
  });
  it("une publication inactive ne crée pas de conflit", () => {
    expect(detecterConflitsMots([p("a"), p("b", { guideId: "gde-bbbbbb", statut: "echec" })])).toEqual([]);
    expect(detecterConflitsMots([p("a"), p("b", { guideId: "gde-bbbbbb", retireeLe: "2026-12-01T10:00:00.000Z" })])).toEqual([]);
  });
  it("le mot est comparé normalisé (guide / GUIDE / Guidé)", () => {
    expect(detecterConflitsMots([p("a", { motCommentaire: "guide" }), p("b", { motCommentaire: "Guidé", guideId: "gde-bbbbbb" })])).toHaveLength(1);
    expect(detecterConflitsMots([p("a", { motCommentaire: "guide" }), p("b", { motCommentaire: "GUIDE" })])).toHaveLength(0);
  });
});

describe("motsPourApercu", () => {
  const pubs = [p("a"), p("b", { motCommentaire: "prix" }), p("c", { reseau: "facebook" }), p("d", { motCommentaire: undefined })];
  it("mots sans doublon, triés", () => expect(motsPourApercu(pubs)).toEqual(["GUIDE", "PRIX"]));
  it("filtre par réseau", () => expect(motsPourApercu(pubs, "facebook")).toEqual(["GUIDE"]));
  it("aucune publication : liste vide", () => expect(motsPourApercu([])).toEqual([]));
});
