/** D7 : une rapatriée replanifiable se glisse (et garde « chez Zernio ») ; une rapatriée « créée dans Zernio » reste fixe, avec sa phrase. */
import { describe, expect, it } from "vitest";
import { peutGlisser } from "@/components/calendrier/GrilleSemaine";
import { entreeDepuisPublication, type PublicationApercu } from "@/components/calendrier/apercu-reseau";

const MAINTENANT = "2026-12-04T09:00:00Z";
const AUJ = "2026-12-04";
const base: PublicationApercu = {
  id: "p1", reseau: "linkedin", statut: "programmee", via: "zernio", date: "2026-12-10T08:30:00Z", texte: "Texte",
  etatEnvoi: "envoye", idExterne: "post-1", rapatrieeLe: "2026-12-01T00:00:00Z", cleEnvoi: "a".repeat(64), origineDiffuseur: "studio",
};

describe("entreeDepuisPublication : rapatriée replanifiable", () => {
  const e = entreeDepuisPublication(base, MAINTENANT);
  it("pose replanifiable, garde chezDiffuseur, plus de raisonFixe", () => {
    expect(e.replanifiable).toBe(true);
    expect(e.chezDiffuseur).toBe(true);
    expect(e.raisonFixe).toBeUndefined();
  });
  it("peutGlisser est vrai", () => {
    expect(peutGlisser(e, AUJ)).toBe(true);
  });
});

describe("entreeDepuisPublication : rapatriée créée dans Zernio", () => {
  it.each([
    ["origine externe", { origineDiffuseur: "externe" as const }],
    ["origine absente", { origineDiffuseur: undefined }],
    ["sans clé d'envoi", { cleEnvoi: undefined }],
    ["brouillon rapatrié", { statut: "brouillon" }],
  ])("%s : fixe, avec la phrase", (_n, sur) => {
    const e = entreeDepuisPublication({ ...base, ...sur } as PublicationApercu, MAINTENANT);
    expect(e.replanifiable).toBeUndefined();
    expect(e.chezDiffuseur).toBe(true);
    expect(e.raisonFixe).toContain("créée directement dans Zernio");
    expect(peutGlisser(e, AUJ)).toBe(false);
  });
});

describe("peutGlisser : les autres cartes ne changent pas", () => {
  it("une carte de créneau reste soumise à chezDiffuseur", () => {
    expect(peutGlisser({ cle: "creneau:c1|linkedin", etat: "programme", jour: "2026-12-10", chezDiffuseur: true }, AUJ)).toBe(false);
    expect(peutGlisser({ cle: "creneau:c1|linkedin", etat: "programme", jour: "2026-12-10" }, AUJ)).toBe(true);
  });
  it("une rapatriée replanifiable d'un jour passé ne se glisse pas", () => {
    expect(peutGlisser({ cle: "publication:p1|linkedin", etat: "programme", jour: "2026-12-01", replanifiable: true, chezDiffuseur: true }, AUJ)).toBe(false);
  });
});
