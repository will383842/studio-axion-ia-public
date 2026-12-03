/**
 * Déclaration VOLONTAIRE des anciennes épingles (lot St-3 absent à l'import) : essai par défaut sans écriture, jamais automatique,
 * éligibilité du plan appliquée (personne, vidéo, sujet faible, lien, alt). Données fictives, aucun réseau.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Visuel } from "@/domaine/visuels/visuel";
import { ALT } from "./fabrique-epingle";

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const f = await import("@/services/envois-epingles-site");
const b = await import("@/services/epingles/branchements-site");
const r = await import("@/services/epingles/rattrapage");
const d = await import("@/services/epingles/declaration-anciennes");

const SHA = "b".repeat(64);
const LIEN_ROI = "https://axion-ia.com/fr/roi?utm_source=pinterest";
type Sur = Partial<NonNullable<Visuel["epingle"]>>;

async function poser(id: string, sur: Sur = {}, statut = "programme") {
  const v = {
    id, famille: "epingle", titre: `Épingle ${id}`, entree: { type: "session" }, statut, modeTexte: "import", reseaux: ["pinterest"], versionSpec: 1, coutCentimes: 0,
    creeLe: "2026-12-03T09:00:00.000Z", modifieLe: "2026-12-03T09:00:00.000Z",
    epingle: { titre: `Cinq étapes pour préparer un agent ${id}`, lien: LIEN_ROI, texteAlternatif: ALT, contenuIA: false, cle: id.slice(4), image: { cle: `studio/t/epingle/${id}.png`, largeur: 1000, hauteur: 1500, mime: "image/png", sha256: SHA, taille: 400_000 }, ...sur },
  } as unknown as Visuel;
  await depots().visuels.enregistrer(v);
  await depots().fichiers.enregistrer({ id: `fic-${id}`, cleStockage: v.epingle!.image!.cle, nom: "x.png", mime: "image/png", taille: 400_000, sha256: SHA, largeur: 1000, hauteur: 1500, origine: "depot", statut: "pret", creeLe: v.creeLe, modifieLe: v.creeLe } as never);
}
const lisible = async () => true;
const etat = async () => JSON.stringify(await depots().parametres.lister(() => true));
const ids = (l: Array<{ visuelId: string }>) => l.map((x) => x.visuelId).sort();

beforeEach(async () => {
  await reinitialiserDepots();
  f.reinitialiserTourEpinglesSite();
});

describe("essai (par défaut)", () => {
  it("liste les déclarables et les refusés, sans rien écrire", async () => {
    await poser("vis_ep-ok");
    await poser("vis_ep-portrait", { titre: "Photo de Williams Jullin au bureau" });
    await poser("vis_ep-video", { video: { cle: "v" } as never });
    await poser("vis_ep-hors", { lien: "https://axion-ia.com/fr/contact" });
    await poser("vis_ep-faible");
    await poser("vis_ep-corbeille");
    await depots().visuels.enregistrer({ ...(await depots().visuels.obtenir("vis_ep-corbeille"))!, corbeilleLe: "2026-12-03T09:30:00.000Z" } as Visuel);
    await ecrireParametre(r.PARAM_SUJET_FAIBLE, { aVerifier: ["vis_ep-faible"], gardees: [] });
    const avant = await etat();

    const res = await d.declarerAnciennesEpingles();

    expect(res.mode).toBe("essai");
    expect(ids(res.declarables)).toEqual(["vis_ep-ok"]);
    expect(ids(res.refusees)).toEqual(["vis_ep-faible", "vis_ep-hors", "vis_ep-portrait", "vis_ep-video"]);
    expect(res.declarees).toEqual([]);
    expect(await etat()).toBe(avant);
  });

  it("ignore une épingle déjà déclarée (jamais d'écrasement)", async () => {
    await poser("vis_ep-deja");
    await b.declarerPourLeSite("vis_ep-deja", { surSite: true, sourceImage: "photo-williams", personne: "williams" });
    const res = await d.declarerAnciennesEpingles();
    expect([...res.declarables, ...res.refusees]).toEqual([]);
  });
});

describe("déclaration réelle", () => {
  it("refuse sans attestation ou sans identifiants : rien n'est écrit", async () => {
    await poser("vis_ep-ok");
    const avant = await etat();
    expect((await d.declarerAnciennesEpingles({ reel: true, visuelIds: ["vis_ep-ok"], imageLisible: lisible })).refus).toMatch(/attestation/);
    expect((await d.declarerAnciennesEpingles({ reel: true, attestation: true })).refus).toMatch(/aucune épingle/);
    expect(await etat()).toBe(avant);
  });

  it("ne déclare que les identifiants choisis ET déclarables, en maison sans personne", async () => {
    await poser("vis_ep-ok");
    await poser("vis_ep-autre");
    await poser("vis_ep-portrait", { titre: "Portrait du fondateur" });
    const res = await d.declarerAnciennesEpingles({ reel: true, attestation: true, visuelIds: ["vis_ep-ok", "vis_ep-portrait", "vis_inconnu"], imageLisible: lisible });
    expect(res.mode).toBe("reel");
    expect(res.declarees).toEqual(["vis_ep-ok"]);
    expect(await b.declarationDuSite("vis_ep-ok")).toEqual({ surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" });
    expect(await b.declarationDuSite("vis_ep-autre")).toBeUndefined();
    expect(await b.declarationDuSite("vis_ep-portrait")).toBeUndefined();
  });

  it("ne met rien en file et n'allume rien ; le rattrapage la voit ensuite éligible", async () => {
    await poser("vis_ep-ok");
    await d.declarerAnciennesEpingles({ reel: true, attestation: true, visuelIds: ["vis_ep-ok"], imageLisible: lisible });
    expect(await b.interrupteurAllume()).toBe(false);
    expect(await f.lireEnvoiEpingle("vis_ep-ok", 0)).toBeFalsy();
    const essai = await r.rattraperEpinglesSurSite();
    expect(ids(essai.eligibles)).toEqual(["vis_ep-ok"]);
    expect(essai.misEnFile).toBe(0);
  });
});

describe("relecture sévère : doute = refus, interrupteur, revérification", () => {
  it("refuse les formulations qui désignent une personne représentée (titre, alt, texte de publication)", async () => {
    await poser("vis_ep-ok");
    const titres = [["vis_ep-w", "Williams"], ["vis_ep-j", "Jullin"], ["vis_ep-po", "portrait"], ["vis_ep-pd", "photo de l'équipe"], ["vis_ep-ph", "photo"], ["vis_ep-ep", "formateur en photo"]] as const;
    for (const [id, mot] of titres) {
      await poser(id);
      await depots().visuels.enregistrer({ ...(await depots().visuels.obtenir(id))!, titre: `Visuel ${mot} du jour` } as Visuel);
    }
    for (const [id, alt] of [["vis_ep-a1", "Une femme devant un tableau"], ["vis_ep-a2", "Un homme souriant"], ["vis_ep-a3", "Des gens autour d'une table"], ["vis_ep-a4", "Le visage d'un expert"], ["vis_ep-a5", "L'équipe réunie autour d'un écran"], ["vis_ep-a6", "Une personne qui présente cinq étapes pour préparer un agent conversationnel"]] as const) await poser(id, { texteAlternatif: alt });
    for (const [id, texte] of [["vis_ep-p1", "Venez voir l'atelier avec Williams"], ["vis_ep-p2", "Sur la photo de notre formateur"], ["vis_ep-p3", "Notre collaborateur en photo"]] as const) {
      await poser(id);
      await depots().publications.enregistrer({ id: `pub-${id}`, visuelId: id, reseau: "pinterest", texte, modifieLe: "2026-12-03T09:00:00.000Z" } as never);
    }
    const res = await d.declarerAnciennesEpingles();
    expect(ids(res.declarables)).toEqual(["vis_ep-ok"]);
    expect(res.refusees).toHaveLength(titres.length + 6 + 3);
  });

  it("ne refuse pas des infographies réelles : équipes, données personnelles, atelier, photo dans un texte de publication", async () => {
    const reels = [
      ["vis_ep-r1", { titre: "Former vos équipes à l'IA à Lyon" }, undefined],
      ["vis_ep-r2", { titre: "Protéger les données personnelles de vos clients" }, undefined],
      ["vis_ep-r3", { titre: "Cinq étapes pour votre équipe" }, "Un atelier pratique pour le personnel de votre cabinet"],
      ["vis_ep-r4", {}, "Atelier IA : photo-réaliste ou non, voyez la méthode en cinq étapes"],
      ["vis_ep-r5", { texteAlternatif: "Infographie sur les données personnelles et la formation du personnel en cinq étapes pour un cabinet comptable" }, undefined],
    ] as const;
    for (const [id, sur, pub] of reels) {
      await poser(id, sur as Sur);
      if (pub) await depots().publications.enregistrer({ id: `pub-${id}`, visuelId: id, reseau: "pinterest", texte: pub, modifieLe: "2026-12-03T09:00:00.000Z" } as never);
    }
    const res = await d.declarerAnciennesEpingles();
    expect(ids(res.refusees)).toEqual([]);
    expect(ids(res.declarables)).toEqual(reels.map((x) => x[0]).sort());
  });

  it("serveur : sans image lisible dans le stockage, la déclaration réelle n'écrit rien", async () => {
    await poser("vis_ep-ok");
    await poser("vis_ep-sans");
    const res = await d.declarerAnciennesEpingles({ reel: true, attestation: true, visuelIds: ["vis_ep-ok", "vis_ep-sans"], imageLisible: async (id) => id === "vis_ep-ok" });
    expect(res.declarees).toEqual(["vis_ep-ok"]);
    expect(res.sansImage).toEqual(["vis_ep-sans"]);
    expect(await b.declarationDuSite("vis_ep-sans")).toBeUndefined();
    const sans = await d.declarerAnciennesEpingles({ reel: true, attestation: true, visuelIds: ["vis_ep-sans"] });
    expect(sans.declarees).toEqual([]);
  });

  it("refuse la déclaration réelle tant que l'interrupteur du site est allumé, sans rien écrire", async () => {
    await poser("vis_ep-ok");
    await ecrireParametre("epingles.surSite", true);
    const avant = await etat();
    const res = await d.declarerAnciennesEpingles({ reel: true, attestation: true, visuelIds: ["vis_ep-ok"], imageLisible: lisible });
    expect(res.refus).toMatch(/interrupteur/);
    expect(res.declarees).toEqual([]);
    expect(await etat()).toBe(avant);
  });

  it("revérifie : une déclaration existante n'est jamais écrasée", async () => {
    await poser("vis_ep-ok");
    const autre = { surSite: true, sourceImage: "photo-williams", personne: "williams" } as never;
    await b.declarerPourLeSite("vis_ep-ok", autre);
    const res = await d.declarerAnciennesEpingles({ reel: true, attestation: true, visuelIds: ["vis_ep-ok"], imageLisible: lisible });
    expect(res.declarees).toEqual([]);
    expect(await b.declarationDuSite("vis_ep-ok")).toEqual(autre);
  });
});
