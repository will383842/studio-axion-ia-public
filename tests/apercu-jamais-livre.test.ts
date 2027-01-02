/**
 * X-22b : un aperçu (version de statut `maquette`) ne sort jamais du studio. Une porte = un essai, chacun avec son
 * pendant « version normale : résultat identique ». Dépôt en mémoire, données fictives, aucun appel réseau.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "./helpers/next-mocks";
import { exemplesCommeVraies } from "./helpers/videos-reelles";
import { preparerMotDePasse } from "./helpers/g1a";

delete process.env.BUFFER_API_KEY;
delete process.env.ZERNIO_API_KEY;
process.env.FOURNISSEUR_PUBLICATION = "simulation";
process.env.R2_ACCOUNT_ID = "compte-essai";
process.env.R2_ACCESS_KEY_ID = "ACCES-ESSAI";
process.env.R2_SECRET_ACCESS_KEY = "secret-essai";
process.env.R2_BUCKET = "seau-essai";
process.env.FOURNISSEUR_STOCKAGE = "r2";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("@/services/image-video-carte", () => ({ travailImageVideo: async () => null }));
// La « mère » d'une vidéo est lue par son moteur : doublure, pour observer si la version choisie est lue ou ignorée.
const mere = vi.hoisted(() => ({ lectures: 0 }));
vi.mock("@/moteurs", async (original) => ({
  ...(await original<typeof import("@/moteurs")>()),
  moteurDeCommande: () => ({ mereDeclinaison: () => { mere.lectures++; return { dureeSec: 10, segments: [], motsPrononces: [] }; } }),
}));
vi.mock("@/briques/declinaison", async (original) => ({
  ...(await original<typeof import("@/briques/declinaison")>()),
  debitMesure: () => 2.5,
}));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { exigerVersionFinale, estApercu } = await import("@/services/apercu-facecam");
const partages = await import("@/services/partages");
const tel = await import("@/services/telechargements");
const pub = await import("@/services/publications");
const { apresFabricationGenerateur } = await import("@/services/fabrication-reseaux");
const { construirePasseportDEssai } = await import("@/services/site-videos");

const MDP = "essai-apercu";
const NOW = "2026-11-08T10:00:00.000Z";
const VIDEO = "v-15";
const REFUS = { code: "APERCU_SEULEMENT", message: "C'est un aperçu, pas la vidéo finale." };
const base = { creeLe: NOW, modifieLe: NOW };

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  await exemplesCommeVraies(depots(), { plusExemples: true });
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  mere.lectures = 0;
});

/** Une vidéo prête et validée avec une version et une sortie 9:16 ; `statut` dit si la version choisie est un aperçu. */
async function semer(id: string, statut: "prete" | "maquette", extra: Record<string, unknown> = {}) {
  const d = depots();
  await d.videos.enregistrer({ ...base, id, titre: `Titre ${id}`, formatId: "f", versionChoisieId: `${id}-v`, statut: "prete", etapeEditoriale: "validee", ratios: ["9:16"], entrees: {}, styles: {}, distribution: [], dureeCibleSec: 30, reseau: "instagram", ...extra } as never);
  await d.versions.enregistrer({ ...base, id: `${id}-v`, videoId: id, numero: 1, statut, choisie: true, commande: {} } as never);
  await d.fichiers.enregistrer({ ...base, id: `f-${id}`, cleStockage: `studio/dev/video/${id}/v.mp4`, nom: "v.mp4", mime: "video/mp4", taille: 1, origine: "montage", statut: "pret" } as never);
  await d.sorties.enregistrer({ ...base, id: `s-${id}`, videoId: id, versionId: `${id}-v`, ratio: "9:16", resolution: "1x1", fichierId: `f-${id}`, vignetteFichierId: "", reseaux: ["tiktok"], dureeSec: 30, taille: 1 } as never);
}

/** Fait de la version choisie d'une vidéo d'exemple un aperçu. */
async function enApercu(videoId: string) {
  const video = await depots().videos.obtenir(videoId);
  await depots().versions.modifier(video!.versionChoisieId!, { statut: "maquette" });
}

const options = { dureeJours: null, telechargementAutorise: true };

describe("la garde", () => {
  it("refuse une version maquette", async () => {
    await semer("a", "maquette");
    await expect(exigerVersionFinale("a-v")).rejects.toMatchObject(REFUS);
    expect(await estApercu("a-v")).toBe(true);
  });
  it("laisse passer une version prête", async () => {
    await semer("a", "prete");
    await expect(exigerVersionFinale("a-v")).resolves.toBeUndefined();
    expect(await estApercu("a-v")).toBe(false);
  });
  it("ne lève pas pour une version introuvable ou absente", async () => {
    await expect(exigerVersionFinale("inconnue")).resolves.toBeUndefined();
    expect(await estApercu("inconnue")).toBe(false);
    expect(await estApercu(null)).toBe(false);
    expect(await estApercu(undefined)).toBe(false);
  });
});

describe("liens privés", () => {
  it("creerPartage refuse la sortie d'un aperçu, nommée ou choisie par défaut", async () => {
    await semer("a", "maquette");
    await expect(partages.creerPartage("a", { ...options, sortieId: "s-a" })).rejects.toMatchObject(REFUS);
    await expect(partages.creerPartage("a", options)).rejects.toMatchObject(REFUS);
    expect(await depots().partages.lister((p) => p.videoId === "a")).toHaveLength(0);
  });
  it("creerPartage : version normale inchangée", async () => {
    await semer("a", "prete");
    await expect(partages.creerPartage("a", { ...options, sortieId: "s-a" })).resolves.toMatchObject({ sortieId: "s-a" });
    await expect(partages.creerPartage("a", options)).resolves.toMatchObject({ sortieId: "s-a" });
  });
  it("creerPartage refuse une sortie inconnue ou celle d'une autre vidéo", async () => {
    await semer("a", "prete");
    await semer("b", "prete");
    await expect(partages.creerPartage("a", { ...options, sortieId: "s-b" })).rejects.toMatchObject({ code: "INTROUVABLE" });
    await expect(partages.creerPartage("a", { ...options, sortieId: "nulle" })).rejects.toMatchObject({ code: "INTROUVABLE" });
  });
  it("resoudrePartage : un ancien lien vers un aperçu est introuvable, sans vue comptée", async () => {
    await semer("a", "prete");
    const p = await partages.creerPartage("a", { ...options, sortieId: "s-a" });
    await expect(partages.resoudrePartage(p.code)).resolves.toMatchObject({ etat: "ok" });
    await depots().versions.modifier("a-v", { statut: "maquette" });
    await expect(partages.resoudrePartage(p.code)).resolves.toEqual({ etat: "introuvable" });
    expect((await depots().partages.obtenir(p.id))!.vues).toBe(1);
  });
});

describe("téléchargements", () => {
  it("reseauxDeVideoStockee : un aperçu compte comme sans aucune sortie", async () => {
    await semer("a", "prete", { reseau: undefined });
    const video = (await depots().videos.obtenir("a"))!;
    expect((await tel.reseauxDeVideoStockee(video, ["linkedin"])).reseaux).toEqual(["tiktok"]);
    await depots().versions.modifier("a-v", { statut: "maquette" });
    const apercu = await tel.reseauxDeVideoStockee(video, ["linkedin"]);
    await depots().sorties.supprimer("s-a");
    expect(apercu).toEqual(await tel.reseauxDeVideoStockee(video, ["linkedin"]));
  });
  it("contenuArchiveValidees saute l'aperçu et garde les autres", async () => {
    await semer("normale", "prete");
    await semer("apercu", "maquette");
    const noms = (await tel.contenuArchiveValidees("instagram")).entrees.map((e) => JSON.stringify(e));
    expect(noms.some((n) => n.includes("/normale/"))).toBe(true);
    expect(noms.some((n) => n.includes("/apercu/") || n.includes("Titre apercu"))).toBe(false);
  });
  it("les archives par réseau n'emportent aucune sortie d'aperçu (obtenirVideo les écarte)", async () => {
    await semer("normale", "prete");
    await semer("apercu", "maquette");
    for (const videoId of ["normale", "apercu"]) {
      await depots().publications.enregistrer({ ...base, id: `p-${videoId}`, videoId, reseau: "instagram", statut: "programmee", via: "manuel", date: NOW, texte: "t" } as never);
    }
    const contenu = await tel.contenuArchiveReseau("instagram", "2026-11-08", "2026-11-08");
    const urls = contenu.entrees.flatMap((e) => ("url" in e ? [e.url] : []));
    expect(urls.length).toBe(1);
    expect(urls[0]).toContain("/normale/");
  });
});

describe("publication", () => {
  it("envoyerVersBuffer et envoyerReel refusent un aperçu, sans rien enregistrer", async () => {
    const avant = (await depots().publications.lister()).length;
    await enApercu(VIDEO);
    await expect(pub.envoyerVersBuffer(VIDEO, ["instagram"], "2027-02-01T10:00:00.000Z")).rejects.toMatchObject(REFUS);
    await expect(pub.envoyerReel("zernio", {} as never, { videoId: VIDEO, reseaux: [] } as never, ["instagram"], "2027-02-01T10:00:00.000Z", {}, {}, false)).rejects.toMatchObject(REFUS);
    expect(await depots().publications.lister()).toHaveLength(avant);
  });
  it("obtenirKit ne propose aucun fichier à envoyer pour un aperçu ; version normale inchangée", async () => {
    const normal = await pub.obtenirKit(VIDEO);
    expect(normal!.reseaux.some((r) => r.sortieConseillee)).toBe(true);
    await enApercu(VIDEO);
    // Une version prête NON choisie, avec son fichier : obtenirVideo se rabat sur elle, la garde seule doit l'écarter.
    const d = depots();
    await d.versions.enregistrer({ ...base, id: "ver-nc", videoId: VIDEO, numero: 99, statut: "prete", choisie: false, commande: {} } as never);
    await d.fichiers.enregistrer({ ...base, id: "f-nc", cleStockage: "studio/dev/video/nc/v.mp4", nom: "v.mp4", mime: "video/mp4", taille: 1, origine: "montage", statut: "pret" } as never);
    await d.sorties.enregistrer({ ...base, id: "s-nc", videoId: VIDEO, versionId: "ver-nc", ratio: "9:16", resolution: "1x1", fichierId: "f-nc", vignetteFichierId: "", reseaux: ["tiktok"], dureeSec: 30, taille: 1 } as never);
    const apercu = await pub.obtenirKit(VIDEO);
    expect(apercu!.reseaux.every((r) => !r.sortieConseillee)).toBe(true);
    expect(apercu!.reseaux.map((r) => r.texte)).toEqual(normal!.reseaux.map((r) => r.texte));
  });
  it("telechargementsVideo ne donne rien pour un aperçu ; version normale inchangée", async () => {
    await expect(pub.telechargementsVideo(VIDEO)).resolves.toMatchObject({ sorties: expect.any(Array) });
    await enApercu(VIDEO);
    await expect(pub.telechargementsVideo(VIDEO)).resolves.toBeNull();
  });
  it("telechargementsVideo : aperçu choisi à côté d'une version normale = rien ; la normale choisie = ses fichiers", async () => {
    await semer("a", "maquette");
    const d = depots();
    await d.versions.enregistrer({ ...base, id: "a-n", videoId: "a", numero: 2, statut: "prete", choisie: false, commande: {} } as never);
    await d.fichiers.enregistrer({ ...base, id: "f-n", cleStockage: "studio/dev/video/a/normale.mp4", nom: "normale.mp4", mime: "video/mp4", taille: 1, origine: "montage", statut: "pret" } as never);
    await d.sorties.enregistrer({ ...base, id: "s-n", videoId: "a", versionId: "a-n", ratio: "9:16", resolution: "1x1", fichierId: "f-n", vignetteFichierId: "", reseaux: ["tiktok"], dureeSec: 30, taille: 1 } as never);
    await expect(pub.telechargementsVideo("a")).resolves.toBeNull();
    await d.videos.modifier("a", { versionChoisieId: "a-n" });
    const liens = await pub.telechargementsVideo("a");
    expect(liens!.sorties).toHaveLength(1);
    expect(liens!.sorties[0].url).toContain("normale.mp4");
  });
});

describe("déclinaisons et site", () => {
  const decl = { role: "mere", scriptMaitreId: "m", operationId: "o" };
  it("apresFabricationGenerateur ne lit pas la mère d'un aperçu", async () => {
    await semer("a", "maquette", { varianteId: "var", entrees: { declinaison: decl } });
    await apresFabricationGenerateur("a");
    expect(mere.lectures).toBe(0);
    expect(await depots().parametres.obtenir("debit.f.avatar")).toBeNull();
  });
  it("apresFabricationGenerateur : version normale inchangée", async () => {
    await semer("a", "prete", { varianteId: "var", entrees: { declinaison: decl } });
    await apresFabricationGenerateur("a");
    expect(mere.lectures).toBeGreaterThan(0);
    expect(await depots().parametres.obtenir("debit.f.avatar")).not.toBeNull();
  });
  it("le passeport du site ignore un aperçu choisi et prend la dernière version normale", async () => {
    await depots().scripts.enregistrer({ ...base, id: "scr", blocs: [] } as never);
    const video = { ...(await depots().videos.obtenir(VIDEO))!, scriptId: "scr" };
    const normale = (await construirePasseportDEssai(video, []))?.sortieId;
    expect(normale).toBeTruthy();
    await depots().versions.enregistrer({ ...base, id: "apercu", videoId: VIDEO, numero: 0, statut: "maquette", choisie: false, commande: {} } as never);
    const sortie = (await depots().sorties.obtenir(normale!))!;
    await depots().sorties.enregistrer({ ...sortie, id: "s-apercu", versionId: "apercu", taille: sortie.taille + 1 });
    expect((await construirePasseportDEssai({ ...video, versionChoisieId: "apercu" }, []))?.sortieId).toBe(normale);
  });
});

/**
 * X-22e : un aperçu FINI (version `maquette` numéro 0, sa sortie et ses fichiers) à côté de la vraie vidéo choisie.
 * Chaque porte donne la vraie vidéo ou refuse.
 */
describe("un aperçu fini à côté de la vidéo choisie", () => {
  async function avecApercu() {
    await semer("a", "prete", { formatId: "facecam" });
    const d = depots();
    await d.versions.modifier("a-v", { commande: { formatId: "facecam" } } as never);
    await d.versions.enregistrer({ ...base, id: "a-ap", videoId: "a", numero: 0, statut: "maquette", choisie: false, parentVersionId: "a-v", commande: { formatId: "facecam" } } as never);
    await d.fichiers.enregistrer({ ...base, id: "f-ap", cleStockage: "studio/dev/video/a/apercu-v.mp4", nom: "apercu-v.mp4", mime: "video/mp4", taille: 2, origine: "fabrication", statut: "pret" } as never);
    await d.sorties.enregistrer({ ...base, id: "s-ap", videoId: "a", versionId: "a-ap", ratio: "9:16", resolution: "540x960", fichierId: "f-ap", vignetteFichierId: "", reseaux: ["tiktok"], dureeSec: 30, taille: 2 } as never);
  }
  it("partage : refus de la sortie de l'aperçu ; par défaut, la vraie", async () => {
    await avecApercu();
    await expect(partages.creerPartage("a", { ...options, sortieId: "s-ap" })).rejects.toMatchObject(REFUS);
    await expect(partages.creerPartage("a", options)).resolves.toMatchObject({ sortieId: "s-a" });
  });
  it("téléchargements : seulement la vraie", async () => {
    await avecApercu();
    const liens = await pub.telechargementsVideo("a");
    expect(liens!.sorties.map((x) => x.url).join()).not.toContain("apercu-v.mp4");
    expect(liens!.sorties).toHaveLength(1);
  });
  it("versions : absente de la liste, ni choisie ni regardée comme une version", async () => {
    await avecApercu();
    const versions = await import("@/services/versions-facecam");
    expect((await versions.versionsDeLaVideo("a")).lignes.map((l) => l.id)).toEqual(["a-v"]);
    const { choisirVersion } = await import("@/services/videos");
    await expect(choisirVersion("a", "a-ap")).rejects.toMatchObject({ code: "VERSION_NON_PRETE" });
    await expect(versions.lectureDeLaVersion("a", "a-ap")).rejects.toThrow();
  });
});

/**
 * Balayage : tout service qui lit des sorties appelle la garde, ou figure ici avec sa raison. Un fichier neuf oublié
 * fait échouer l'essai.
 */
const EXCEPTIONS: Record<string, string> = {
  "archive-extraits.ts": "Inscrit une fiche d'archive interne (interrupteurs éteints) ; ne livre aucun fichier.",
  "garde-prise-facecam.ts": "Vérifie que le film de la version choisie (jamais un aperçu) est rangé avant de libérer la prise ; aucune adresse rendue.",
  "formats-facecam.ts": "Pastilles de formats : lit les ratios faits, ne rend aucune adresse ; le face caméra ne fait pas de maquette.",
  "import-buffer/lire-publies.ts": "Archive privée de publications déjà parties ; rien n'est diffusé.",
  "jaquettes-reseau.ts": "Fabrique des images de couverture rangées dans le studio, jamais choisies d'office.",
  "miniatures.ts": "Fabrique des images de couverture rangées dans le studio.",
  "presentation.ts": "Cartes des écrans du studio, session exigée par les pages.",
  "recherche.ts": "Vignette d'un résultat de recherche dans le studio.",
  "scenes-gardees.ts": "Lecture d'une scène à l'écran du studio, session exigée ; aucun envoi.",
  "suppression-video.ts": "Liste les sorties pour les effacer.",
  "tableau-tracabilite.ts": "Historique de fabrication : des faits, aucun fichier.",
  "tableau-vue.ts": "Écran du tableau animé seulement, moteur sans maquette : aucune version maquette n'y arrive.",
  "telechargement-video.ts": "Écarte déjà les maquettes à la lecture des versions.",
  "telephone-extrait-v4.ts": "Lit la sortie désignée par une fiche d'archive pour un montage interne.",
  "travaux.ts": "Enregistre les fichiers fabriqués et montre une vignette de travail dans le studio.",
  "videos.ts": "La fiche écarte déjà les maquettes ; le reste est interne (modèle, vignette).",
};

const fichiersTs = (dossier: string): string[] =>
  readdirSync(dossier, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fichiersTs(join(dossier, e.name)) : e.name.endsWith(".ts") ? [join(dossier, e.name)] : []));

describe("balayage des services", () => {
  const racine = join(process.cwd(), "src/services");
  const lecteurs = fichiersTs(racine)
    .map((f) => ({ nom: relative(racine, f).replaceAll("\\", "/"), code: readFileSync(f, "utf8") }))
    .filter((f) => /sorties\.(obtenir|lister|trouver)/.test(f.code));
  const gardes = (code: string) => /(exigerVersionFinale|estApercu)\(/.test(code);

  it("chaque lecteur de sorties appelle la garde ou a une raison écrite", () => {
    expect(lecteurs.filter((f) => !gardes(f.code) && !EXCEPTIONS[f.nom]).map((f) => f.nom)).toEqual([]);
  });
  it("aucune exception périmée", () => {
    const utiles = new Set(lecteurs.filter((f) => !gardes(f.code)).map((f) => f.nom));
    expect(Object.keys(EXCEPTIONS).filter((nom) => !utiles.has(nom))).toEqual([]);
  });
});
