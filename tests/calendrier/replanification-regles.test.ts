import { describe, expect, it } from "vitest";
import { cheminDe, controlerDate, instantVise, libelleDate, phraseSucces, PHRASES_REPLANIFICATION } from "@/domaine/calendrier/replanification";

describe("instantVise · Europe/Paris", () => {
  it("heure d'hiver (UTC+1)", () => {
    expect(instantVise("2026-12-10", "09:30")).toEqual({ ok: true, iso: "2026-12-10T08:30:00Z" });
  });
  it("heure d'été (UTC+2)", () => {
    expect(instantVise("2026-07-10", "09:30")).toEqual({ ok: true, iso: "2026-07-10T07:30:00Z" });
  });
  it("veille et lendemain du passage à l'heure d'été (29/03/2026)", () => {
    expect(instantVise("2026-03-28", "10:00")).toEqual({ ok: true, iso: "2026-03-28T09:00:00Z" });
    expect(instantVise("2026-03-29", "10:00")).toEqual({ ok: true, iso: "2026-03-29T08:00:00Z" });
  });
  it("veille et lendemain du retour à l'heure d'hiver (25/10/2026)", () => {
    expect(instantVise("2026-10-24", "10:00")).toEqual({ ok: true, iso: "2026-10-24T08:00:00Z" });
    expect(instantVise("2026-10-25", "10:00")).toEqual({ ok: true, iso: "2026-10-25T09:00:00Z" });
  });
  it("heure inexistante : 02:30 le 29/03/2026 est refusée", () => {
    expect(instantVise("2026-03-29", "02:30")).toEqual({ ok: false, refus: "heure-inexistante" });
  });
  it("heure répétée (02:30 le 25/10/2026) : première occurrence", () => {
    expect(instantVise("2026-10-25", "02:30")).toEqual({ ok: true, iso: "2026-10-25T00:30:00Z" });
  });
  it.each(["", "2026-13-01", "2026-02-30", "10/12/2026", "2026-12-1"])("jour illisible : %j", (jour) => {
    expect(instantVise(jour, "09:00")).toEqual({ ok: false, refus: "jour-illisible" });
  });
  it.each(["", "9:00", "24:00", "09:60", "09h00"])("heure illisible : %j", (heure) => {
    expect(instantVise("2026-12-10", heure)).toEqual({ ok: false, refus: "heure-illisible" });
  });
});

describe("controlerDate · jamais passée, jamais à moins de 30 min", () => {
  const maintenant = new Date("2026-12-03T10:00:00Z");
  const actuel = "2026-12-05T10:00:00Z";
  it("marge de 30 min à la minute près", () => {
    expect(controlerDate("2026-12-03T10:29:00Z", actuel, maintenant)).toBe("trop-proche");
    expect(controlerDate("2026-12-03T10:29:59Z", actuel, maintenant)).toBe("trop-proche");
    expect(controlerDate("2026-12-03T10:30:00Z", actuel, maintenant)).toBeNull();
    expect(controlerDate("2026-12-03T10:31:00Z", actuel, maintenant)).toBeNull();
  });
  it("date passée", () => {
    expect(controlerDate("2026-12-03T09:59:00Z", actuel, maintenant)).toBe("date-passee");
  });
  it("date d'origine passée : refusée même si la nouvelle est valable", () => {
    expect(controlerDate("2026-12-08T10:00:00Z", "2026-12-02T10:00:00Z", maintenant)).toBe("passee");
  });
  it("date d'origine illisible : refusée", () => {
    expect(controlerDate("2026-12-08T10:00:00Z", "n'importe quoi", maintenant)).toBe("passee");
  });
  it("même instant : inchangée", () => {
    expect(controlerDate(actuel, actuel, maintenant)).toBe("inchangee");
  });
});

describe("cheminDe", () => {
  const base = { statut: "programmee", via: "manuel" } as const;
  it("manuel sans indice d'envoi : local (absent ou indéfini)", () => {
    expect(cheminDe({ ...base })).toBe("local");
    expect(cheminDe({ ...base, etatEnvoi: "absent" })).toBe("local");
  });
  it("manuel avec identifiant chez le diffuseur ou envoi commencé : pas local", () => {
    expect(cheminDe({ ...base, idExterne: "x" })).toBe("a-verifier");
    expect(cheminDe({ ...base, envoiCommenceLe: "2026-12-01T00:00:00Z" })).toBe("a-verifier");
  });
  it("Zernio envoyé et programmé : zernio-programme", () => {
    expect(cheminDe({ statut: "programmee", via: "zernio", etatEnvoi: "envoye", idExterne: "post-1" })).toBe("zernio-programme");
  });
  it("Zernio brouillon : zernio-brouillon", () => {
    expect(cheminDe({ statut: "brouillon", via: "zernio", etatEnvoi: "envoye", idExterne: "post-1" })).toBe("zernio-brouillon");
  });
  it("Zernio sans identifiant : à vérifier", () => {
    expect(cheminDe({ statut: "programmee", via: "zernio", etatEnvoi: "envoye" })).toBe("a-verifier");
  });
  it.each([
    ["publiée", { statut: "publiee", via: "zernio" }, "publiee"],
    ["échec", { statut: "echec", via: "zernio" }, "a-verifier"],
    ["simulation", { statut: "programmee", via: "simulation" }, "simulation"],
    ["rapatriée", { statut: "programmee", via: "zernio", rapatrieeLe: "2026-12-01T00:00:00Z", idExterne: "p" }, "rapatriee"],
    ["retirée", { statut: "programmee", via: "zernio", retireeLe: "2026-12-01T00:00:00Z" }, "retiree"],
    ["envoi en cours", { statut: "programmee", via: "zernio", etatEnvoi: "en-cours" }, "en-cours"],
    ["envoi à vérifier", { statut: "programmee", via: "zernio", etatEnvoi: "a-verifier", idExterne: "p" }, "a-verifier"],
    ["ancien outil", { statut: "programmee", via: "buffer" }, "a-verifier"],
  ] as const)("%s", (_n, p, attendu) => {
    expect(cheminDe(p)).toBe(attendu);
  });
});

describe("phrases", () => {
  it("libellé et phrase de succès", () => {
    expect(libelleDate("2026-12-10", "09:30")).toBe("jeudi 10 décembre à 09:30 (heure de Paris)");
    expect(phraseSucces("2026-12-10", "09:30", true)).toBe("Déplacée au jeudi 10 décembre à 09:30 (heure de Paris), aussi chez Zernio.");
    expect(phraseSucces("2026-12-10", "09:30", false)).toContain("seul le calendrier du Studio change");
  });
  it("chaque refus a une phrase non vide", () => {
    for (const v of Object.values(PHRASES_REPLANIFICATION)) expect(v.length).toBeGreaterThan(10);
  });
});
