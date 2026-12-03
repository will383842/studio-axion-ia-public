/** St-2 · jeton de relais de 15 min pour l'envoi sur le site : durée en paramètre, défaut (30 jours) inchangé. */
import { describe, expect, it } from "vitest";
import { creerJetonMediaBuffer, DUREE_JETON_MEDIA_BUFFER_SEC, verifierJetonMediaBuffer } from "@/lib/jeton-media-buffer";
import { adresseRelaisMedias } from "@/services/relais-medias";

const ENV = { SESSION_SECRET: "s".repeat(48) };
const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
const MIN = 60_000;

describe("jeton de relais court", () => {
  it("par défaut : 30 jours, comme avant", () => {
    const j = creerJetonMediaBuffer("f1", T0, ENV);
    expect(DUREE_JETON_MEDIA_BUFFER_SEC).toBe(30 * 24 * 3600);
    expect(verifierJetonMediaBuffer(j, T0 + 29 * 24 * 3600_000, ENV)).toBe("f1");
    expect(verifierJetonMediaBuffer(j, T0 + 31 * 24 * 3600_000, ENV)).toBeNull();
  });
  it("durée de 15 min : valable à 14 min, expiré à 15 min, même fichier rendu", () => {
    const j = creerJetonMediaBuffer("f1", T0, ENV, 15 * 60);
    expect(verifierJetonMediaBuffer(j, T0 + 14 * MIN, ENV)).toBe("f1");
    expect(verifierJetonMediaBuffer(j, T0 + 15 * MIN, ENV)).toBeNull();
    expect(verifierJetonMediaBuffer(j, T0 + 16 * MIN, ENV)).toBeNull();
  });
  it("un jeton court n'est pas falsifiable en rallongeant sa durée", () => {
    const [charge, signature] = creerJetonMediaBuffer("f1", T0, ENV, 15 * 60).split(".");
    const faux = Buffer.from(JSON.stringify({ fichierId: "f1", exp: Math.floor(T0 / 1000) + 30 * 24 * 3600 })).toString("base64url");
    expect(verifierJetonMediaBuffer(`${faux}.${signature}`, T0 + 20 * MIN, ENV)).toBeNull();
    expect(charge).not.toBe(faux);
  });
  it("une durée invalide (nulle, négative, non finie) est refusée", () => {
    for (const d of [0, -5, Number.NaN, Infinity]) expect(() => creerJetonMediaBuffer("f1", T0, ENV, d)).toThrow();
  });
  it("adresse du relais : durée en 3e paramètre, hôte et préfixe du contrat", () => {
    process.env.SESSION_SECRET = "s".repeat(48);
    const court = adresseRelaisMedias("f1", "image.png", 15 * 60);
    const url = new URL(court);
    expect(url.hostname).toBe("studio.axion-ia.com");
    expect(url.pathname.startsWith("/api/medias-publics/")).toBe(true);
    expect(url.pathname.endsWith("/image.png")).toBe(true);
    const jeton = url.pathname.split("/")[3];
    expect(verifierJetonMediaBuffer(jeton, Date.now() + 14 * MIN)).toBe("f1");
    expect(verifierJetonMediaBuffer(jeton, Date.now() + 16 * MIN)).toBeNull();
    const long = new URL(adresseRelaisMedias("f1", "image.png")).pathname.split("/")[3];
    expect(verifierJetonMediaBuffer(long, Date.now() + 29 * 24 * 3600_000)).toBe("f1");
  });
});
