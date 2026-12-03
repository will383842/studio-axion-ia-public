/** St-3 · comparaison quotidienne avec la liste des images actives du site, et « Tout renvoyer ». Éteint par défaut ; aucun appel réel. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { calculerEcart } from "@/domaine/epingles/ecart";
import { creerClientEpingles } from "@/fournisseurs/site/epingles";
import { signatureValide } from "@/fournisseurs/site/signature";
import type { Visuel } from "@/domaine/visuels/visuel";
import { ALT, fauxSite } from "./fabrique-epingle";

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const f = await import("@/services/envois-epingles-site");
const b = await import("@/services/epingles/branchements-site");
const e = await import("@/services/epingles/ecart-site");

const T0 = Date.UTC(2026, 12 - 1, 3, 10, 0, 0);
const SHA = "b".repeat(64);
const SHA2 = "c".repeat(64);
const el = (id: string, sha = SHA, chemin = "/fr/roi") => ({ visuelId: id, index: 0, sha256: sha, chemin });
const site = (id: string, sha = SHA, chemin = "/fr/roi", fichierPresent = true) => ({ visuelId: id, index: 0, sha256: sha, chemin, fichierPresent });

describe("calculerEcart (pur)", () => {
  it("rien à faire quand les deux listes sont les mêmes", () => {
    expect(calculerEcart([site("vis_a")], [el("vis_a")])).toEqual({ aPublier: [], aRetirer: [] });
  });
  it("éligible mais absente du site (ligne perdue, volume restauré) : à publier", () => {
    expect(calculerEcart([], [el("vis_a")]).aPublier.map((x) => x.visuelId)).toEqual(["vis_a"]);
  });
  it("même clé, sha256 ou chemin différents : à publier", () => {
    expect(calculerEcart([site("vis_a", SHA2)], [el("vis_a")]).aPublier).toHaveLength(1);
    expect(calculerEcart([site("vis_a", SHA, "/fr/a-propos")], [el("vis_a")]).aPublier).toHaveLength(1);
  });
  it("fichier absent du volume du site : à publier", () => {
    expect(calculerEcart([site("vis_a", SHA, "/fr/roi", false)], [el("vis_a")]).aPublier).toHaveLength(1);
  });
  it("active sur le site mais plus éligible (corbeille, échec d'envoi, lien hors liste) : à retirer", () => {
    expect(calculerEcart([site("vis_z")], []).aRetirer.map((x) => x.visuelId)).toEqual(["vis_z"]);
  });
});

const visuel = (id: string, titre = "Cinq étapes pour préparer un agent conversationnel", sur: Partial<Visuel> = {}): Visuel => ({
  id, famille: "epingle", titre, entree: { type: "session" }, statut: "programme", modeTexte: "import", reseaux: ["pinterest"], versionSpec: 1, coutCentimes: 0,
  creeLe: "2026-12-03T09:00:00.000Z", modifieLe: "2026-12-03T09:00:00.000Z",
  epingle: { titre, lien: "https://axion-ia.com/fr/roi?utm_source=pinterest", texteAlternatif: ALT, contenuIA: false, cle: id.slice(4), image: { cle: `studio/t/epingle/${id}.png`, largeur: 1000, hauteur: 1500, mime: "image/png", sha256: SHA, taille: 400_000 } },
  ...sur,
});
async function poser(id: string, titre?: string, sur: Partial<Visuel> = {}) {
  const v = visuel(id, titre, sur);
  await depots().visuels.enregistrer(v);
  await depots().fichiers.enregistrer({ id: `fic-${id}`, cleStockage: v.epingle!.image.cle, nom: "x.png", mime: "image/png", taille: 400_000, sha256: SHA, largeur: 1000, hauteur: 1500, origine: "depot", statut: "pret", creeLe: v.creeLe, modifieLe: v.creeLe });
  await b.declarerPourLeSite(id, { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" });
}
type Notif = { titre: string; message?: string; email?: boolean };
let notifs: Notif[];
const notifier = async (n: Notif) => void notifs.push(n);
const etatSite = (images: unknown[]) => fauxSite({ statut: 200, corps: { ok: true, images } });
const clientDe = (fetch: typeof globalThis.fetch) => creerClientEpingles({ url: "https://axion-ia.com", secret: "s", fetch, maintenant: () => T0 });

beforeEach(async () => {
  await reinitialiserDepots();
  f.reinitialiserTourEpinglesSite();
  notifs = [];
});

describe("client : GET /api/interne/epingles/etat", () => {
  it("requête signée en GET sans corps, liste lue ; réponse illisible : erreur, jamais de liste inventée", async () => {
    const { fetch, appels } = etatSite([site("vis_a")]);
    const r = await clientDe(fetch).etat();
    expect(r).toEqual({ ok: true, images: [site("vis_a")] });
    const a = appels[0]!;
    expect(a.methode).toBe("GET");
    expect(a.url).toBe("https://axion-ia.com/api/interne/epingles/etat");
    expect(signatureValide("s", { methode: "GET", chemin: "/api/interne/epingles/etat", corps: "", horodatage: a.entetes["x-axion-horodatage"], nonce: a.entetes["x-axion-nonce"], signature: a.entetes["x-axion-signature"] })).toBe(true);
    expect(await clientDe(fauxSite({ statut: 503, corps: {} }).fetch).etat()).toMatchObject({ ok: false });
    expect(await clientDe(fauxSite({ statut: 200, corps: { images: "non" } }).fetch).etat()).toMatchObject({ ok: false });
  });
});

describe("comparaison quotidienne", () => {
  it("ÉTEINTE par défaut : aucun appel", async () => {
    await poser("vis_a");
    const s = etatSite([]);
    expect(await e.comparerAvecLeSite({ client: clientDe(s.fetch), notifier, maintenantMs: T0 })).toMatchObject({ saute: "eteint" });
    expect(s.appels).toHaveLength(0);
  });
  it("écart : une image manquante sur le site remet un publier en file ET alerte", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_a");
    const r = await e.comparerAvecLeSite({ client: clientDe(etatSite([]).fetch), notifier, maintenantMs: T0 });
    expect(r).toMatchObject({ aPublier: 1, aRetirer: 0 });
    expect(await f.lireEnvoiEpingle("vis_a", 0)).toMatchObject({ action: "publier", etat: "a_envoyer" });
    expect(notifs).toHaveLength(1);
    expect(notifs[0]!.message).toContain("1 écart");
    expect(notifs[0]!.email).toBeFalsy();
  });
  it("écart : une image active sur le site mais plus éligible remet un retirer en file", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_a", undefined, { corbeilleLe: "2026-12-03T08:00:00.000Z" });
    const autres = Array.from({ length: 9 }, (_, i) => `vis_ok${i}`);
    for (const id of autres) await poser(id);
    const r = await e.comparerAvecLeSite({ client: clientDe(etatSite([site("vis_a"), ...autres.map((id) => site(id))]).fetch), notifier, maintenantMs: T0 });
    expect(r).toMatchObject({ aPublier: 0, aRetirer: 1 });
    expect(await f.lireEnvoiEpingle("vis_a", 0)).toMatchObject({ action: "retirer", etat: "a_envoyer" });
  });
  it("plafond : plus de 5 retraits, aucun n'est mis en file, alerte e-mail ; les ajouts restent possibles", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_neuf");
    const anciens = Array.from({ length: 6 }, (_, i) => `vis_old${i}`);
    for (const id of anciens) await poser(id, undefined, { corbeilleLe: "2026-12-03T08:00:00.000Z" });
    const ok = Array.from({ length: 40 }, (_, i) => `vis_ok${i}`);
    for (const id of ok) await poser(id);
    const r = await e.comparerAvecLeSite({ client: clientDe(etatSite([...anciens, ...ok].map((id) => site(id))).fetch), notifier, maintenantMs: T0 });
    expect(r).toMatchObject({ aPublier: 1, aRetirer: 0 });
    for (const id of anciens) expect(await f.lireEnvoiEpingle(id, 0)).toBeNull();
    expect(await f.lireEnvoiEpingle("vis_neuf", 0)).toMatchObject({ action: "publier", etat: "a_envoyer" });
    const alerte = notifs.find((n) => /retrait/i.test(`${n.titre} ${n.message}`));
    expect(alerte).toBeTruthy();
    expect(alerte!.email).toBe(true);
  });
  it("plafond : plus de 20 % de la liste du site (3 sur 10), même sous 5 : aucun retrait en file, alerte", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    const anciens = ["vis_old0", "vis_old1", "vis_old2"];
    for (const id of anciens) await poser(id, undefined, { corbeilleLe: "2026-12-03T08:00:00.000Z" });
    const ok = Array.from({ length: 7 }, (_, i) => `vis_ok${i}`);
    for (const id of ok) await poser(id);
    const r = await e.comparerAvecLeSite({ client: clientDe(etatSite([...anciens, ...ok].map((id) => site(id))).fetch), notifier, maintenantMs: T0 });
    expect(r).toMatchObject({ aRetirer: 0 });
    for (const id of anciens) expect(await f.lireEnvoiEpingle(id, 0)).toBeNull();
    expect(notifs.some((n) => /retrait/i.test(`${n.titre} ${n.message}`))).toBe(true);
  });
  it("lecture de la déclaration impossible (Studio en panne) : l'erreur remonte, aucun retrait en file", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    for (const id of ["vis_a", "vis_b"]) await poser(id);
    const vraie = depots().parametres.obtenir.bind(depots().parametres);
    const espion = vi.spyOn(depots().parametres, "obtenir").mockImplementation(async (id: string) => {
      if (id.startsWith(b.PREFIXE_DECLARATION_SITE)) throw new Error("panne");
      return vraie(id);
    });
    await expect(e.comparerAvecLeSite({ client: clientDe(etatSite([site("vis_a"), site("vis_b")]).fetch), notifier, maintenantMs: T0 })).rejects.toThrow("panne");
    espion.mockRestore();
    expect(await f.lireEnvoiEpingle("vis_a", 0)).toBeNull();
    expect(await f.lireEnvoiEpingle("vis_b", 0)).toBeNull();
  });
  it("lecture du domaine impossible : l'erreur remonte aussi", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_a");
    const vraie = depots().parametres.obtenir.bind(depots().parametres);
    const espion = vi.spyOn(depots().parametres, "obtenir").mockImplementation(async (id: string) => {
      if (id === "site.domaine") throw new Error("panne");
      return vraie(id);
    });
    await expect(e.comparerAvecLeSite({ client: clientDe(etatSite([site("vis_a")]).fetch), notifier, maintenantMs: T0 })).rejects.toThrow("panne");
    espion.mockRestore();
  });
  it("plus de 5 écarts : l'alerte part aussi par e-mail (canal technique)", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    for (let i = 0; i < 6; i++) await poser(`vis_e${i}`);
    await e.comparerAvecLeSite({ client: clientDe(etatSite([]).fetch), notifier, maintenantMs: T0 });
    expect(notifs[0]!.email).toBe(true);
  });
  it("aucun écart : silence, rien en file", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_a");
    const r = await e.comparerAvecLeSite({ client: clientDe(etatSite([site("vis_a")]).fetch), notifier, maintenantMs: T0 });
    expect(r).toMatchObject({ aPublier: 0, aRetirer: 0 });
    expect(notifs).toHaveLength(0);
    expect(await f.lireEnvoiEpingle("vis_a", 0)).toBeNull();
  });
  it("site illisible : aucune file touchée, une alerte seulement", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_a");
    const r = await e.comparerAvecLeSite({ client: clientDe(fauxSite({ statut: 503, corps: {} }).fetch), notifier, maintenantMs: T0 });
    expect(r).toMatchObject({ saute: "site-illisible" });
    expect(await f.lireEnvoiEpingle("vis_a", 0)).toBeNull();
  });
  it("un texte refusé (prix) n'est jamais remis en file : alerte nommant la raison", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_a");
    await depots().visuels.enregistrer(visuel("vis_a", "Audit complet dès 990 € pour votre cabinet"));
    await e.comparerAvecLeSite({ client: clientDe(etatSite([]).fetch), notifier, maintenantMs: T0 });
    expect(await f.lireEnvoiEpingle("vis_a", 0)).toBeNull();
  });
});

describe("« Tout renvoyer »", () => {
  it("éteint : rien n'est mis en file", async () => {
    await poser("vis_a");
    expect(await e.toutRenvoyer({ notifier, maintenantMs: T0 })).toMatchObject({ saute: "eteint" });
    expect(await f.lireEnvoiEpingle("vis_a", 0)).toBeNull();
  });
  it("remet en file toutes les épingles éligibles, même celles déjà envoyées (le site répond deja-recu)", async () => {
    await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true);
    await poser("vis_a");
    await poser("vis_b");
    await poser("vis_c", undefined, { corbeilleLe: "2026-12-03T08:00:00.000Z" });
    await b.brancherValidation("vis_a", { maintenantMs: T0, notifier });
    const l = (await f.lireEnvoiEpingle("vis_a", 0))!;
    await depots().parametres.enregistrer({ id: f.PREFIXE_ENVOIS_EPINGLES + "vis_a:0", valeur: { ...l, etat: "envoye" }, creeLe: "x", modifieLe: "x" });
    const r = await e.toutRenvoyer({ notifier, maintenantMs: T0 + 1000 });
    expect(r).toMatchObject({ remis: 2 });
    expect((await f.lireEnvoiEpingle("vis_a", 0))!.etat).toBe("a_envoyer");
    expect((await f.lireEnvoiEpingle("vis_b", 0))!.etat).toBe("a_envoyer");
    expect(await f.lireEnvoiEpingle("vis_c", 0)).toBeNull();
  });
});
