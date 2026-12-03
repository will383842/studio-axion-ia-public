/** St-3 · branchements : validation, corbeille, changement de lien ou d'image. Éteint par défaut ; rien n'est jamais envoyé d'ici. */
import { beforeEach, describe, expect, it } from "vitest";
import type { Visuel } from "@/domaine/visuels/visuel";
import { ALT } from "./fabrique-epingle";

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const f = await import("@/services/envois-epingles-site");
const b = await import("@/services/epingles/branchements-site");

const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
const SHA = "b".repeat(64);
const visuel = (sur: Partial<Visuel> = {}, ep: Partial<NonNullable<Visuel["epingle"]>> = {}): Visuel => ({
  id: "vis_ep-abc123", famille: "epingle", titre: "Agent conversationnel pour comptable", entree: { type: "session" }, statut: "valide", modeTexte: "import", reseaux: ["pinterest"],
  versionSpec: 1, coutCentimes: 0, creeLe: "2026-12-03T09:00:00.000Z", modifieLe: "2026-12-03T09:00:00.000Z",
  epingle: { titre: "Cinq étapes pour préparer un agent conversationnel", lien: "https://axion-ia.com/fr/roi?utm_source=pinterest", texteAlternatif: ALT, contenuIA: false, cle: "ep-abc123", image: { cle: "studio/test/epingle/e1/fic-1.png", largeur: 1000, hauteur: 1500, mime: "image/png", sha256: SHA, taille: 400_000 }, ...ep },
  ...sur,
});
const declaration = { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" } as const;
type Notif = { titre: string; message?: string };
let notifs: Notif[];
const opts = () => ({ maintenantMs: T0, notifier: async (n: Notif) => void notifs.push(n) });

async function poser(v: Visuel = visuel(), avecDeclaration = true) {
  const d = depots();
  await d.visuels.enregistrer(v);
  await d.fichiers.enregistrer({ id: "fic-1", cleStockage: v.epingle!.image.cle, nom: "e1.png", mime: "image/png", taille: 400_000, sha256: SHA, largeur: 1000, hauteur: 1500, origine: "depot", statut: "pret", creeLe: "2026-12-03T09:00:00.000Z", modifieLe: "2026-12-03T09:00:00.000Z" });
  if (avecDeclaration) await b.declarerPourLeSite(v.id, declaration);
}
const ligne = () => f.lireEnvoiEpingle("vis_ep-abc123", 0);

beforeEach(async () => {
  await reinitialiserDepots();
  f.reinitialiserTourEpinglesSite();
  notifs = [];
});

describe("interrupteur éteint (par défaut)", () => {
  it("validation, changement et retrait : rien n'est écrit dans la file", async () => {
    await poser();
    expect(await b.brancherValidation("vis_ep-abc123", opts())).toMatchObject({ action: "saute", raison: "eteint" });
    expect(await b.brancherRetrait("vis_ep-abc123", opts())).toMatchObject({ action: "saute", raison: "eteint" });
    expect(await ligne()).toBeNull();
  });
});

describe("à la validation", () => {
  beforeEach(async () => void (await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true)));
  it("épingle éligible : mise en file avec le lien de la fiche, le chemin et l'image", async () => {
    await poser();
    expect(await b.brancherValidation("vis_ep-abc123", opts())).toMatchObject({ action: "mis-en-file", chemin: "/fr/roi", origine: "epingle" });
    expect(await ligne()).toMatchObject({ action: "publier", etat: "a_envoyer", sha256: SHA, chemin: "/fr/roi", entree: { image: { fichierId: "fic-1" }, source: "maison", personne: "aucune", lienZernio: "https://axion-ia.com/fr/roi?utm_source=pinterest" } });
  });
  it("lot non déclaré pour le site : rien ne part, motifs rendus", async () => {
    await poser(visuel(), false);
    const r = await b.brancherValidation("vis_ep-abc123", opts());
    expect(r).toMatchObject({ action: "saute", raison: "non-eligible" });
    expect(JSON.stringify(r)).toContain("lot non déclaré");
    expect(await ligne()).toBeNull();
  });
  it("le lien de la publication du Studio (déjà chez Zernio) passe avant le lien corrigé dans la fiche", async () => {
    await poser(visuel({}, { lien: "https://axion-ia.com/fr/a-propos" }));
    await depots().publications.enregistrer({ id: "pub-1", visuelId: "vis_ep-abc123", reseau: "pinterest", epingle: { titre: "x", lien: "https://axion-ia.com/fr/roi?utm_source=pinterest" } } as never);
    expect(await b.brancherValidation("vis_ep-abc123", opts())).toMatchObject({ action: "mis-en-file", chemin: "/fr/roi", origine: "publication" });
  });
  it("texte avec un prix : refusé, jamais envoyé, alerte qui nomme la raison", async () => {
    await poser(visuel({}, { titre: "Audit à partir de 990 € pour comptable" }));
    expect(await b.brancherValidation("vis_ep-abc123", opts())).toMatchObject({ action: "saute", raison: "non-eligible" });
    expect(await ligne()).toBeNull();
  });
  it("légende (titre) trop courte ou à prix, texte d'infographie : l'émetteur refuse et alerte", async () => {
    await poser(visuel({}, { titre: "Court" }));
    const r = await b.brancherValidation("vis_ep-abc123", opts());
    expect(r.action).toBe("refuse");
    expect((await ligne())!.etat).toBe("refuse");
    expect(notifs[0]!.message).toContain("legende");
  });
  it("jamais d'envoi réseau d'ici : seule la file est écrite", async () => {
    await poser();
    await b.brancherValidation("vis_ep-abc123", opts());
    expect((await ligne())!.essais).toBe(0);
  });
});

describe("à la corbeille ou à l'échec d'envoi définitif (retrait)", () => {
  beforeEach(async () => void (await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true)));
  it("jamais envoyée : rien à retirer", async () => {
    await poser();
    expect(await b.brancherRetrait("vis_ep-abc123", opts())).toMatchObject({ action: "saute", raison: "rien-a-retirer" });
    expect(await ligne()).toBeNull();
  });
  it("déjà en file ou envoyée : un retrait est mis en file", async () => {
    await poser();
    await b.brancherValidation("vis_ep-abc123", opts());
    expect(await b.brancherRetrait("vis_ep-abc123", opts())).toMatchObject({ action: "retrait-mis-en-file" });
    expect(await ligne()).toMatchObject({ action: "retirer", etat: "a_envoyer" });
  });
});

describe("modification du lien ou de l'image", () => {
  beforeEach(async () => void (await ecrireParametre(f.PARAM_EPINGLES_SUR_SITE, true)));
  it("lien corrigé dans la fiche : la ligne repart avec le nouveau chemin", async () => {
    await poser();
    await b.brancherValidation("vis_ep-abc123", opts());
    const v = visuel({}, { lien: "https://axion-ia.com/fr/a-propos" });
    await depots().visuels.enregistrer(v);
    expect(await b.brancherChangement("vis_ep-abc123", opts())).toMatchObject({ action: "mis-en-file", chemin: "/fr/a-propos" });
    expect(await ligne()).toMatchObject({ action: "publier", chemin: "/fr/a-propos", etat: "a_envoyer" });
  });
  it("le lien sort de la liste des pages : l'image déjà en file est retirée", async () => {
    await poser();
    await b.brancherValidation("vis_ep-abc123", opts());
    await depots().visuels.enregistrer(visuel({}, { lien: "https://axion-ia.com/fr/contact" }));
    expect(await b.brancherChangement("vis_ep-abc123", opts())).toMatchObject({ action: "retrait-mis-en-file" });
    expect(await ligne()).toMatchObject({ action: "retirer" });
  });
  it("visuel à la corbeille : plus éligible, retiré", async () => {
    await poser();
    await b.brancherValidation("vis_ep-abc123", opts());
    await depots().visuels.modifier("vis_ep-abc123", { corbeilleLe: "2026-12-03T10:00:00.000Z" });
    expect(await b.brancherChangement("vis_ep-abc123", opts())).toMatchObject({ action: "retrait-mis-en-file" });
  });
});
