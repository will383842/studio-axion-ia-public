/**
 * La comparaison quotidienne respecte `epingles.sujetFaible` comme le rattrapage : une épingle listée n'est pas mise en file pour envoi.
 * Rien n'est retiré ni déclaré en moins ; réglage absent ou vide = comportement inchangé. Données fictives, aucun réseau.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { creerClientEpingles } from "@/fournisseurs/site/epingles";
import type { Visuel } from "@/domaine/visuels/visuel";
import { ALT, fauxSite } from "./fabrique-epingle";

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const f = await import("@/services/envois-epingles-site");
const b = await import("@/services/epingles/branchements-site");
const e = await import("@/services/epingles/ecart-site");
const r = await import("@/services/epingles/rattrapage");

const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
const SHA = "b".repeat(64);

async function poser(id: string) {
  const v = {
    id, famille: "epingle", titre: `Épingle ${id}`, entree: { type: "session" }, statut: "programme", modeTexte: "import", reseaux: ["pinterest"], versionSpec: 1, coutCentimes: 0,
    creeLe: "2026-12-03T09:00:00.000Z", modifieLe: "2026-12-03T09:00:00.000Z",
    epingle: { titre: "Cinq étapes pour préparer un agent conversationnel", lien: "https://axion-ia.com/fr/roi?utm_source=pinterest", texteAlternatif: ALT, contenuIA: false, cle: id.slice(4), image: { cle: `studio/t/epingle/${id}.png`, largeur: 1000, hauteur: 1500, mime: "image/png", sha256: SHA, taille: 400_000 } },
  } as unknown as Visuel;
  await depots().visuels.enregistrer(v);
  await depots().fichiers.enregistrer({ id: `fic-${id}`, cleStockage: v.epingle!.image!.cle, nom: "x.png", mime: "image/png", taille: 400_000, sha256: SHA, largeur: 1000, hauteur: 1500, origine: "depot", statut: "pret", creeLe: v.creeLe, modifieLe: v.creeLe });
  await b.declarerPourLeSite(id, { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" });
}
const client = () => creerClientEpingles({ url: "https://axion-ia.com", secret: "s", fetch: fauxSite({ statut: 200, corps: { ok: true, images: [] } }).fetch, maintenant: () => T0 });
const comparer = () => e.comparerAvecLeSite({ client: client(), notifier: async () => {}, maintenantMs: T0 });

beforeEach(async () => {
  await reinitialiserDepots();
  f.reinitialiserTourEpinglesSite();
  await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
  await poser("vis_ep-faible");
  await poser("vis_ep-bonne");
});

describe("comparaison quotidienne et sujet faible", () => {
  it("(a) épingle « à vérifier » ou « gardée » : pas mise en file ; (b) l'autre épingle : mise en file", async () => {
    await poser("vis_ep-gardee");
    await ecrireParametre(r.PARAM_SUJET_FAIBLE, { aVerifier: ["vis_ep-faible"], gardees: ["vis_ep-gardee"] });
    const res = await comparer();
    expect(res).toMatchObject({ aPublier: 1, aRetirer: 0 });
    expect(await f.lireEnvoiEpingle("vis_ep-faible", 0)).toBeNull();
    expect(await f.lireEnvoiEpingle("vis_ep-gardee", 0)).toBeNull();
    expect(await f.lireEnvoiEpingle("vis_ep-bonne", 0)).toMatchObject({ action: "publier", etat: "a_envoyer" });
  });

  it("(c) réglage absent, vide ou mal formé : comportement inchangé, tout est mis en file", async () => {
    expect(await comparer()).toMatchObject({ aPublier: 2 });
    expect(await f.lireEnvoiEpingle("vis_ep-faible", 0)).toMatchObject({ action: "publier", etat: "a_envoyer" });
    await reinitialiserDepots();
    f.reinitialiserTourEpinglesSite();
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_ep-faible");
    await ecrireParametre(r.PARAM_SUJET_FAIBLE, { aVerifier: [], gardees: [] });
    expect(await comparer()).toMatchObject({ aPublier: 1 });
    expect(await f.lireEnvoiEpingle("vis_ep-faible", 0)).toMatchObject({ action: "publier" });
  });
});
