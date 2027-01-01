/** X-27 : le bouton « Version complète ». Rendu côté serveur (pas de jsdom) ; le clic passe par la fonction extraite. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { demanderVersionComplete, etatAffiche, VersionComplete, VueVersionComplete, type EtatVersionComplete, type TravailVersionComplete } from "@/components/facecam/VersionComplete";

const lancer = async () => ({ ok: true as const, donnees: { travailId: "t-1" } });
const rendre = (retoucheSautee: boolean) => renderToStaticMarkup(createElement(VersionComplete, { retoucheSautee, demander: lancer }));
const vue = (etat: EtatVersionComplete, message?: string) => renderToStaticMarkup(createElement(VueVersionComplete, { etat, message, surClic: () => undefined }));

describe("VersionComplete", () => {
  it("absent d'une vidéo déjà complète", () => {
    expect(rendre(false)).toBe("");
  });

  it("le bouton, la phrase, une zone à toucher d'au moins 44 px, ni durée ni prix", () => {
    const html = rendre(true);
    expect(html).toContain("Version complète</button>");
    expect(html).toContain("Plus long : la vidéo actuelle reste en place pendant ce temps.");
    expect(html).toContain("min-h-11");
    expect(html).not.toMatch(/\bmin\b(?!-)|minute|€/);
    expect(html).not.toContain('disabled=""');
  });

  it("pendant le travail : inactif, et annoncé", () => {
    const html = vue("en-cours");
    expect(html).toContain("Version complète en cours");
    expect(html).toContain('disabled=""');
    expect(html).toContain('aria-live="polite"');
  });

  it("échec : « Réessayer » et ce qui s'est passé", () => {
    const html = vue("echec", "Un souci est survenu.");
    expect(html).toContain("Réessayer</button>");
    expect(html).toContain("Un souci est survenu.");
  });

  it("l'état du travail est reçu : un échec libère le bouton", () => {
    const avec = (travail: TravailVersionComplete) => renderToStaticMarkup(createElement(VersionComplete, { retoucheSautee: true, demander: lancer, travail }));
    expect(avec({ id: "t-1", etat: "en-cours" })).toContain('disabled=""');
    const rate = avec({ id: "t-1", etat: "echec" });
    expect(rate).toContain("Réessayer</button>");
    expect(rate).not.toContain('disabled=""');
    expect(rate).toContain("Un souci est survenu.");
  });

  it("après le clic : seule la fin ou l'échec du travail demandé libère le bouton", () => {
    const clic = { etat: "en-cours" as const, travailId: "t-2" };
    expect(etatAffiche(clic, { id: "t-2", etat: "echec" }).etat).toBe("echec");
    expect(etatAffiche(clic, { id: "t-1", etat: "echec" }).etat).toBe("en-cours");
    expect(etatAffiche({ etat: "en-cours" }, { id: "t-1", etat: "echec" }).etat).toBe("en-cours");
    expect(etatAffiche(clic, null).etat).toBe("en-cours");
    expect(etatAffiche(clic, { id: "t-2", etat: "fini" }).etat).toBe("pret");
    expect(etatAffiche(clic, { id: "t-1", etat: "fini" }).etat).toBe("en-cours");
    expect(etatAffiche({ etat: "pret" }, { id: "t-1", etat: "fini" }).etat).toBe("pret");
  });

  it("le clic passe en cours, puis reste en cours ; un refus ou une panne propose de réessayer", async () => {
    const suivre = async (demander: Parameters<typeof demanderVersionComplete>[0]) => {
      const vus: [EtatVersionComplete, string | undefined][] = [];
      await demanderVersionComplete(demander, (etat, message) => vus.push([etat, message]));
      return vus;
    };
    const appel = vi.fn(lancer);
    expect(await suivre(appel)).toEqual([["en-cours", undefined]]);
    expect(appel).toHaveBeenCalledTimes(1);
    expect(await suivre(async () => ({ ok: false, message: "Cette vidéo est déjà complète." }))).toEqual([["en-cours", undefined], ["echec", "Cette vidéo est déjà complète."]]);
    expect(await suivre(async () => Promise.reject(new Error("réseau")))).toEqual([["en-cours", undefined], ["echec", "Un souci est survenu. Réessayez dans un instant."]]);
  });
});
