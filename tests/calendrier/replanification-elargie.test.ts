/** D7 : `cheminDe` ouvre le déplacement d'une publication rapatriée PROGRAMMÉE par le Studio (clé d'envoi connue), et d'un brouillon local. */
import { describe, expect, it } from "vitest";
import { cheminDe, PHRASES_REPLANIFICATION } from "@/domaine/calendrier/replanification";

const rapatriee = { via: "zernio" as const, statut: "programmee" as const, etatEnvoi: "envoye" as const, idExterne: "post-1", cleEnvoi: "a".repeat(64), rapatrieeLe: "2026-12-01T00:00:00Z", origineDiffuseur: "studio" as const };

describe("cheminDe : rapatriée replanifiable", () => {
  it("programmée, origine studio, clé d'envoi : zernio-programme", () => {
    expect(cheminDe(rapatriee)).toBe("zernio-programme");
  });
  it("origine import-buffer : zernio-programme aussi", () => {
    expect(cheminDe({ ...rapatriee, origineDiffuseur: "import-buffer" })).toBe("zernio-programme");
  });
  it("sans clé d'envoi : rapatriee", () => {
    expect(cheminDe({ ...rapatriee, cleEnvoi: undefined })).toBe("rapatriee");
  });
  it("sans idExterne : rapatriee", () => {
    expect(cheminDe({ ...rapatriee, idExterne: undefined })).toBe("rapatriee");
  });
  it("origine inconnue, absente ou externe (créée dans Zernio) : rapatriee", () => {
    expect(cheminDe({ ...rapatriee, origineDiffuseur: undefined })).toBe("rapatriee");
    expect(cheminDe({ ...rapatriee, origineDiffuseur: "externe" })).toBe("rapatriee");
  });
  it("rapatriée en brouillon : rapatriee", () => {
    expect(cheminDe({ ...rapatriee, statut: "brouillon" })).toBe("rapatriee");
  });
  it("rapatriée dont l'envoi n'est pas « envoyé » : rapatriee", () => {
    expect(cheminDe({ ...rapatriee, etatEnvoi: "a-verifier" })).toBe("rapatriee");
  });
});

describe("cheminDe : brouillon local", () => {
  it("manuel, brouillon, sans idExterne ni envoi commencé : local", () => {
    expect(cheminDe({ via: "manuel", statut: "brouillon" })).toBe("local");
    expect(cheminDe({ via: "manuel", statut: "brouillon", etatEnvoi: "absent" })).toBe("local");
  });
  it("brouillon avec idExterne ou envoi commencé : inchangé (a-verifier)", () => {
    expect(cheminDe({ via: "manuel", statut: "brouillon", idExterne: "x" })).toBe("a-verifier");
    expect(cheminDe({ via: "manuel", statut: "brouillon", envoiCommenceLe: "2026-12-01T00:00:00Z" })).toBe("a-verifier");
  });
});

describe("cheminDe : le reste ne bouge pas", () => {
  it.each([
    [{ statut: "publiee", via: "zernio" }, "publiee"],
    [{ statut: "programmee", via: "simulation" }, "simulation"],
    [{ statut: "programmee", via: "zernio", retireeLe: "2026-12-01T00:00:00Z" }, "retiree"],
    [{ statut: "echec", via: "zernio", idExterne: "x" }, "a-verifier"],
    [{ statut: "programmee", via: "zernio", etatEnvoi: "en-cours" }, "en-cours"],
    [{ statut: "programmee", via: "zernio", idExterne: "x", etatEnvoi: "envoye" }, "zernio-programme"],
    [{ statut: "brouillon", via: "zernio", idExterne: "x" }, "zernio-brouillon"],
    [{ statut: "programmee", via: "manuel" }, "local"],
  ] as const)("%j → %s", (p, attendu) => {
    expect(cheminDe(p as never)).toBe(attendu);
  });
  it("la phrase « rapatriee » dit où se déplace la publication", () => {
    expect(PHRASES_REPLANIFICATION.rapatriee).toBe("Cette publication a été créée directement dans Zernio (ou y est en brouillon) : déplacez-la dans Zernio, le Studio suivra.");
  });
});
