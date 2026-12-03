/**
 * St-4 · RATTRAPAGE `rattraperEpinglesSurSite` : mode ESSAI par défaut (aucune écriture, des listes), envoi réel seulement sur action
 * explicite ET interrupteur allumé. Données fictives, aucun réseau.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Visuel } from "@/domaine/visuels/visuel";
import { ALT } from "./fabrique-epingle";

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const f = await import("@/services/envois-epingles-site");
const b = await import("@/services/epingles/branchements-site");
const r = await import("@/services/epingles/rattrapage");

const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
const SHA = "b".repeat(64);
const LIEN_ROI = "https://axion-ia.com/fr/roi?utm_source=pinterest";
type Declaration = Parameters<typeof b.declarerPourLeSite>[1];
const MAISON: Declaration = { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" };

const visuel = (id: string, sur: Partial<NonNullable<Visuel["epingle"]>> | { sansImage: true } = {}): Visuel => {
  const sansImage = "sansImage" in sur;
  return {
    id, famille: "epingle", titre: `Épingle ${id}`, entree: { type: "session" }, statut: "programme", modeTexte: "import", reseaux: ["pinterest"], versionSpec: 1, coutCentimes: 0,
    creeLe: "2026-12-03T09:00:00.000Z", modifieLe: "2026-12-03T09:00:00.000Z",
    epingle: {
      titre: `Cinq étapes pour préparer un agent ${id}`, lien: LIEN_ROI, texteAlternatif: ALT, contenuIA: false, cle: id.slice(4),
      image: sansImage ? null : { cle: `studio/t/epingle/${id}.png`, largeur: 1000, hauteur: 1500, mime: "image/png", sha256: SHA, taille: 400_000 },
      ...(sansImage ? {} : sur),
    },
  } as unknown as Visuel;
};
async function poser(id: string, declaration: Declaration | null, sur: Parameters<typeof visuel>[1] = {}) {
  const v = visuel(id, sur);
  await depots().visuels.enregistrer(v);
  if (v.epingle!.image) await depots().fichiers.enregistrer({ id: `fic-${id}`, cleStockage: v.epingle!.image.cle, nom: "x.png", mime: "image/png", taille: 400_000, sha256: SHA, largeur: 1000, hauteur: 1500, origine: "depot", statut: "pret", creeLe: v.creeLe, modifieLe: v.creeLe });
  if (declaration) await b.declarerPourLeSite(id, declaration);
}
const ids = (l: Array<{ visuelId: string }>) => l.map((x) => x.visuelId).sort();
const etatDesParametres = async () => JSON.stringify(await depots().parametres.lister(() => true));

beforeEach(async () => {
  await reinitialiserDepots();
  f.reinitialiserTourEpinglesSite();
});

describe("mode essai (par défaut)", () => {
  it("trie les épingles en listes, sans rien écrire (même interrupteur allumé)", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_ep-maison", MAISON);
    await poser("vis_ep-williams", { surSite: true, sourceImage: "photo-williams", personne: "williams" });
    await poser("vis_ep-tiers-ok", { surSite: true, sourceImage: { genre: "tiers", photographe: "Ada Lovelace", urlPhoto: "https://unsplash.com/photos/abc", licence: "unsplash" }, personne: "aucune" });
    await poser("vis_ep-tiers-nu", { surSite: true, sourceImage: { genre: "tiers", photographe: "", urlPhoto: "", licence: "unsplash" }, personne: "aucune" });
    await poser("vis_ep-hors", MAISON, { lien: "https://axion-ia.com/fr/contact" });
    const avant = await etatDesParametres();

    const res = await r.rattraperEpinglesSurSite({ maintenantMs: T0 });

    expect(res.mode).toBe("essai");
    expect(ids(res.eligibles)).toEqual(["vis_ep-maison"]);
    // Photos : jamais éligibles, jamais mises en file (elles tombent dans « autres », avec leur motif).
    expect(res.photoWilliams).toEqual([]);
    expect(res.tiersAvecCredit).toEqual([]);
    expect(ids(res.autres)).toContain("vis_ep-williams");
    expect(ids(res.autres)).toContain("vis_ep-tiers-ok");
    expect(ids(res.tiersSansCredit)).toEqual(["vis_ep-tiers-nu"]);
    expect(ids(res.sansEmplacement)).toEqual(["vis_ep-hors"]);
    expect(await etatDesParametres()).toBe(avant);
    expect(await f.lireEnvoiEpingle("vis_ep-maison", 0)).toBeNull();
  });

  it("interrupteur éteint : l'essai fonctionne quand même et n'écrit rien", async () => {
    await poser("vis_ep-maison", MAISON);
    const res = await r.rattraperEpinglesSurSite();
    expect(res.mode).toBe("essai");
    expect(ids(res.eligibles)).toEqual(["vis_ep-maison"]);
    expect(await f.lireEnvoiEpingle("vis_ep-maison", 0)).toBeNull();
  });

  it("épingle rapatriée de Zernio, sans visuel : « exclue : pas d'image »", async () => {
    await poser("vis_ep2-rapatriee", MAISON, { sansImage: true } as never);
    const res = await r.rattraperEpinglesSurSite();
    expect(res.sansImage).toHaveLength(1);
    expect(res.sansImage[0]).toMatchObject({ visuelId: "vis_ep2-rapatriee" });
    expect(res.sansImage[0].motifs.join(" ")).toContain("exclue : pas d'image");
    expect(res.eligibles).toHaveLength(0);
  });

  it("sujet faible : « lien à vérifier d'abord » ; gardée : « Pinterest seulement » ; aucune des deux ne part", async () => {
    await poser("vis_ep2-verif", MAISON);
    await poser("vis_ep2-gardee", MAISON);
    await ecrireParametre(r.PARAM_SUJET_FAIBLE, { aVerifier: ["vis_ep2-verif"], gardees: ["vis_ep2-gardee"] });
    const res = await r.rattraperEpinglesSurSite();
    expect(ids(res.sujetFaibleAVerifier)).toEqual(["vis_ep2-verif"]);
    expect(res.sujetFaibleAVerifier[0].motifs.join(" ")).toContain("lien à vérifier d'abord");
    expect(ids(res.sujetFaibleGardee)).toEqual(["vis_ep2-gardee"]);
    expect(res.sujetFaibleGardee[0].motifs.join(" ")).toContain("Pinterest seulement");
    expect(res.eligibles).toHaveLength(0);

    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    const reel = await r.rattraperEpinglesSurSite({ reel: true, maintenantMs: T0 });
    expect(reel).toMatchObject({ mode: "reel", misEnFile: 0 });
    expect(await f.lireEnvoiEpingle("vis_ep2-verif", 0)).toBeNull();
    expect(await f.lireEnvoiEpingle("vis_ep2-gardee", 0)).toBeNull();
  });

  it("épingle en corbeille : ignorée", async () => {
    await poser("vis_ep-maison", MAISON);
    const v = (await depots().visuels.obtenir("vis_ep-maison"))!;
    await depots().visuels.enregistrer({ ...v, corbeilleLe: "2026-12-03T09:30:00.000Z" });
    const res = await r.rattraperEpinglesSurSite();
    expect(res.eligibles).toHaveLength(0);
  });
});

describe("envoi réel : action explicite ET interrupteur allumé", () => {
  it("sans `reel: true`, même interrupteur allumé : essai", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_ep-maison", MAISON);
    expect((await r.rattraperEpinglesSurSite({ maintenantMs: T0 })).mode).toBe("essai");
    expect(await f.lireEnvoiEpingle("vis_ep-maison", 0)).toBeNull();
  });

  it("`reel: true` mais interrupteur éteint : rien n'est écrit, « eteint »", async () => {
    await poser("vis_ep-maison", MAISON);
    const res = await r.rattraperEpinglesSurSite({ reel: true, maintenantMs: T0 });
    expect(res).toMatchObject({ mode: "reel", saute: "eteint", misEnFile: 0 });
    expect(await f.lireEnvoiEpingle("vis_ep-maison", 0)).toBeNull();
  });

  it("`reel: true` et interrupteur allumé : seules les éligibles « maison » sont mises en file", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_ep-maison", MAISON);
    await poser("vis_ep-williams", { surSite: true, sourceImage: "photo-williams", personne: "williams" });
    await poser("vis_ep-hors", MAISON, { lien: "https://axion-ia.com/fr/contact" });
    const res = await r.rattraperEpinglesSurSite({ reel: true, maintenantMs: T0 });
    expect(res).toMatchObject({ mode: "reel", misEnFile: 1 });
    expect(await f.lireEnvoiEpingle("vis_ep-maison", 0)).toMatchObject({ action: "publier", etat: "a_envoyer" });
    expect(await f.lireEnvoiEpingle("vis_ep-williams", 0)).toBeNull();
    expect(await f.lireEnvoiEpingle("vis_ep-hors", 0)).toBeNull();
  });
});

describe("lecture du réglage `epingles.sujetFaible` en panne", () => {
  it("l'erreur remonte et rien ne part (essai comme envoi réel) : les « à vérifier » et « gardées » ne passent pas pour éligibles", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await ecrireParametre(r.PARAM_SUJET_FAIBLE, { aVerifier: ["vis_ep-verif"], gardees: ["vis_ep-gardee"] });
    await poser("vis_ep-verif", MAISON);
    await poser("vis_ep-gardee", MAISON);
    const depotParametres = depots().parametres;
    const originale = depotParametres.obtenir.bind(depotParametres);
    const lecture = vi.spyOn(depotParametres, "obtenir").mockImplementation(async (id: string) => {
      if (id === r.PARAM_SUJET_FAIBLE) throw new Error("base indisponible");
      return originale(id);
    });
    try {
      await expect(r.rattraperEpinglesSurSite({ reel: true, maintenantMs: T0 })).rejects.toThrow("base indisponible");
      await expect(r.rattraperEpinglesSurSite({ maintenantMs: T0 })).rejects.toThrow("base indisponible");
    } finally {
      lecture.mockRestore();
    }
    expect(await f.lireEnvoiEpingle("vis_ep-verif", 0)).toBeNull();
    expect(await f.lireEnvoiEpingle("vis_ep-gardee", 0)).toBeNull();
  });
});
