/**
 * Règle : une épingle avec photo (banque d'images, portrait, personne) ne part JAMAIS sur le site. Seules les infographies maison,
 * sans photo ni personne, y vont. Refus côté serveur dans la déclaration, le rattrapage et l'envoi automatique. Données fictives.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Visuel } from "@/domaine/visuels/visuel";
import { ALT, entree } from "./fabrique-epingle";

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const f = await import("@/services/envois-epingles-site");
const b = await import("@/services/epingles/branchements-site");
const r = await import("@/services/epingles/rattrapage");
const d = await import("@/services/epingles/declaration-anciennes");
const { eligibleSurSite } = await import("@/domaine/epingles/eligible-site");
const { construireCorpsEpingle } = await import("@/domaine/epingles/corps-site");

const SHA = "c".repeat(64);
const LIEN = "https://axion-ia.com/fr/roi?utm_source=pinterest";
const TIERS = { genre: "tiers", photographe: "A. Photographe", urlPhoto: "https://unsplash.com/photos/abc", licence: "unsplash" } as const;

async function poser(id: string, sur: Partial<NonNullable<Visuel["epingle"]>> = {}) {
  const v = {
    id, famille: "epingle", titre: `Épingle ${id}`, entree: { type: "session" }, statut: "programme", modeTexte: "import", reseaux: ["pinterest"], versionSpec: 1, coutCentimes: 0,
    creeLe: "2026-12-03T09:00:00.000Z", modifieLe: "2026-12-03T09:00:00.000Z",
    epingle: { titre: `Cinq étapes pour préparer un agent ${id}`, lien: LIEN, texteAlternatif: ALT, contenuIA: false, cle: id.slice(4), image: { cle: `studio/t/epingle/${id}.png`, largeur: 1000, hauteur: 1500, mime: "image/png", sha256: SHA, taille: 400_000 }, ...sur },
  } as unknown as Visuel;
  await depots().visuels.enregistrer(v);
  await depots().fichiers.enregistrer({ id: `fic-${id}`, cleStockage: v.epingle!.image.cle, nom: "x.png", mime: "image/png", taille: 400_000, sha256: SHA, largeur: 1000, hauteur: 1500, origine: "depot", statut: "pret", creeLe: v.creeLe, modifieLe: v.creeLe } as never);
}
const visuel = (sur: Partial<NonNullable<Visuel["epingle"]>> = {}) => ({ id: "vis_x", famille: "epingle", statut: "programme", epingle: { titre: "Cinq étapes pour un agent", lien: LIEN, texteAlternatif: ALT, cle: "x", image: { cle: "k" }, ...sur } });

beforeEach(async () => {
  await reinitialiserDepots();
  f.reinitialiserTourEpinglesSite();
});

describe("éligibilité : photo jamais", () => {
  it("refuse photo de Williams, fond de banque d'images, personne williams", () => {
    for (const dec of [
      { surSite: true, sourceImage: "photo-williams", personne: "williams" },
      { surSite: true, sourceImage: TIERS, personne: "aucune" },
      { surSite: true, sourceImage: "maison", personne: "williams" },
    ] as const) {
      const res = eligibleSurSite(visuel() as never, dec as never, "axion-ia.com");
      expect(res.eligible).toBe(false);
      expect(res.motifs.join(" ")).toContain("photo");
    }
  });
  it("refuse un titre ou un texte alternatif qui évoque une photo ou une personne", () => {
    const dec = { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" } as const;
    expect(eligibleSurSite(visuel({ titre: "Photo d'une équipe au bureau" }) as never, dec, "axion-ia.com").eligible).toBe(false);
    expect(eligibleSurSite(visuel({ texteAlternatif: ALT + ", avec une femme souriante devant un ordinateur" }) as never, dec, "axion-ia.com").eligible).toBe(false);
  });
  it("accepte toujours l'infographie maison sans personne", () => {
    const dec = { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" } as const;
    expect(eligibleSurSite(visuel() as never, dec, "axion-ia.com").eligible).toBe(true);
  });
});

describe("dernier garde-fou de l'émetteur", () => {
  it("construireCorpsEpingle refuse photo de Williams, banque d'images, personne", () => {
    const url = "https://studio.axion-ia.com/api/medias-publics/controle/image.png";
    expect(construireCorpsEpingle(entree({ source: TIERS as never }), url).ok).toBe(false);
    expect(construireCorpsEpingle(entree({ source: "photo-williams", personne: "williams" }), url).ok).toBe(false);
  });
  it("mettreEnFileEpingle n'écrit jamais une ligne à envoyer pour une photo", async () => {
    const res = await f.mettreEnFileEpingle(entree({ source: TIERS as never }));
    expect(res.ok).toBe(false);
    expect((await f.lireEnvoiEpingle("vis_ep-abc123", 0))?.etat).toBe("refuse");
  });
});

describe("envoi automatique (epingles.surSite allumé)", () => {
  it("une épingle déclarée photo ou banque d'images n'est jamais mise en file", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_ep-wil");
    await poser("vis_ep-tiers");
    await b.declarerPourLeSite("vis_ep-wil", { surSite: true, sourceImage: "photo-williams", personne: "williams" });
    await b.declarerPourLeSite("vis_ep-tiers", { surSite: true, sourceImage: TIERS, personne: "aucune" });
    for (const id of ["vis_ep-wil", "vis_ep-tiers"]) expect((await b.brancherValidation(id)).action).not.toBe("mis-en-file");
    expect(await f.listerEnvoisEpingles()).toEqual([]);
  });
  it("une épingle maison dont le titre évoque une photo n'est pas mise en file", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_ep-titre", { titre: "Photo de bureau pour votre agent" });
    await b.declarerPourLeSite("vis_ep-titre", { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" });
    expect((await b.brancherValidation("vis_ep-titre")).action).not.toBe("mis-en-file");
  });
});

describe("rattrapage réel", () => {
  it("ne met en file aucune photo, même déclarée maison avec un titre de photo", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_ep-ok");
    await poser("vis_ep-photo", { titre: "Photo stock : équipe réunie" });
    await poser("vis_ep-wil");
    for (const id of ["vis_ep-ok", "vis_ep-photo"]) await b.declarerPourLeSite(id, { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" });
    await b.declarerPourLeSite("vis_ep-wil", { surSite: true, sourceImage: "photo-williams", personne: "williams" });
    const res = await r.rattraperEpinglesSurSite({ reel: true });
    expect(res.eligibles.map((x) => x.visuelId)).toEqual(["vis_ep-ok"]);
    expect(res.photoWilliams).toEqual([]);
    expect(res.misEnFile).toBe(1);
    expect((await f.listerEnvoisEpingles()).map((l) => l.visuelId)).toEqual(["vis_ep-ok"]);
  });
});

describe("déclaration des anciennes", () => {
  it("refuse avec un motif en français une épingle dont le texte alternatif décrit une personne ou une photo", async () => {
    await poser("vis_ep-ok");
    await poser("vis_ep-alt", { texteAlternatif: ALT + ", photo d'un homme devant un ordinateur" });
    const res = await d.declarerAnciennesEpingles();
    expect(res.declarables.map((x) => x.visuelId)).toEqual(["vis_ep-ok"]);
    expect(res.refusees.find((x) => x.visuelId === "vis_ep-alt")?.motifs.join(" ")).toMatch(/photo/);
  });
});
