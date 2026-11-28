/**
 * Pinterest, K1 : une seule clé de doublon par épingle (article ou import). Clé unique « image neuve = épingle neuve » :
 * lien normalisé + empreinte de l'image ; les anciennes clés (titre|url|tableau|image, ou clé fournie) restent reconnues.
 * Dépôts en mémoire, faux stockage, AUCUN appel réseau. Données fictives (exemple.fr / axion-ia.com).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import { lireEnteteImage } from "@/domaine/epingles/image";
import type { CanalPublication } from "@/fournisseurs/types";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots, appliquerLot } = await import("@/donnees/memoire");
const { analyserLot, importerLot, cleDeLEpingle, idVisuelEpingle, idCreneauEpingle } = await import("@/services/epingles/import-lot");
const { cleEpingle, normaliserLienEpingle, clesConnuesDuVisuel } = await import("@/services/epingles/cle-epingle");
const { sousVerrou } = await import("@/services/_commun");

/* --- Image factice : en-tête PNG valide --- */
function png(l: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, l);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

const COMPTE = "compte-pin";
const CANAUX: CanalPublication[] = [
  { id: `${COMPTE}:pin:111`, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false },
  { id: `${COMPTE}:pin:333`, organisationId: "zernio", nom: "Compte · Guides", service: "pinterest", genre: "tableau", deconnecte: false },
];
let images: Record<string, { cle: string; debut: Uint8Array; taille: number; sha256: string }>;
const ligne = (n: number, p: Record<string, unknown> = {}) => ({ titre: `Titre ${n}`, description: `Description ${n}`, url: `https://axion-ia.com/page-${n}`, tableau: "Idées", texteAlternatif: `Alt ${n}`, contenuIA: n % 2 === 0, image: `img${n}.png`, ...p });
const json = (...l: unknown[]) => JSON.stringify({ version: 1, epingles: l });
const deposer = (n: number, p: { sha?: string; octets?: Uint8Array } = {}) => { images[`img${n}.png`] = { cle: `epingles/pinterest/2x3/img${n}.png`, debut: p.octets ?? png(1000, 1500), taille: 4000, sha256: p.sha ?? String(n).padStart(64, "0") }; };
const saisie = (j: string, p: Record<string, unknown> = {}) => ({ json: j, compte: COMPTE, jourDepart: "2099-01-05", heures: ["08:30", "12:30", "17:30", "21:00"], ...p });

function deps() {
  const d = depots();
  return {
    maintenant: () => "2098-12-01T08:00:00.000Z",
    domaineSite: async () => "axion-ia.com",
    canaux: async () => CANAUX,
    heuresCadence: async () => ({ heures: ["08:30", "12:30", "17:30", "21:00"], ecartMinMinutes: 210 }),
    image: async (nom: string) => images[nom] ?? null,
    appliquerLot,
    verrou: sousVerrou,
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}

beforeEach(() => {
  reinitialiserDepots();
  images = {};
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test")));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** Simule une épingle DÉJÀ en base, sous la forme écrite par `importerLot` (visuel + créneau lié). */
async function enregistrerEpingleEnBase(
  e: { titre: string; description: string; url: string; texteAlternatif: string; contenuIA: boolean; image: string },
  cle: string,
) {
  const img = images[e.image];
  const entete = lireEnteteImage(img.debut) ?? ({ mime: "image/png", largeur: 1000, hauteur: 1500 } as const);
  const visuelId = idVisuelEpingle(cle);
  const maintenant = "2098-12-01T08:00:00.000Z";
  await depots().visuels.enregistrer({
    id: visuelId, famille: "epingle", titre: e.titre, entree: { type: "session" }, statut: "a_valider", modeTexte: "import", reseaux: ["pinterest"],
    versionSpec: 1, coutCentimes: 0, creeLe: maintenant, modifieLe: maintenant,
    epingle: { titre: e.titre, lien: e.url, texteAlternatif: e.texteAlternatif, contenuIA: e.contenuIA, cle, image: { cle: img.cle, largeur: entete.largeur, hauteur: entete.hauteur, mime: entete.mime, sha256: img.sha256, taille: img.taille } },
  });
  await depots().creneauxEditoriaux.enregistrer({
    id: idCreneauEpingle(cle), jourVise: "2099-01-05", heuresParReseau: { pinterest: "2099-01-05T08:30:00.000Z" }, compteCible: `${COMPTE}:pin:111`, visuelId,
    textes: { pinterest: { texte: e.description, premierCommentaire: "" } }, statut: "a_valider", decalages: 0, origine: "vous",
  });
}

describe("K1 · normaliserLienEpingle", () => {
  it("hôte en minuscules, fragment et utm_* retirés, barre finale du chemin retirée", () => {
    expect(normaliserLienEpingle("https://EXAMPLE.com/Chemin/?utm_source=x&a=1#ancre")).toBe("https://example.com/Chemin?a=1");
    expect(normaliserLienEpingle("https://example.com/chemin/")).toBe("https://example.com/chemin");
    expect(normaliserLienEpingle("https://example.com/")).toBe("https://example.com/");
  });
  it("URL illisible → url.trim(), ne lève jamais", () => {
    expect(normaliserLienEpingle("  pas une url  ")).toBe("pas une url");
    expect(normaliserLienEpingle("")).toBe("");
  });
  it("espace « %20 » : même lien avec ou sans utm_* (la requête est réécrite pareil dans les deux cas)", () => {
    const avecUtm = normaliserLienEpingle("https://a.fr/p?q=a%20b&utm_source=x");
    const sansUtm = normaliserLienEpingle("https://a.fr/p?q=a%20b");
    expect(avecUtm).toBe(sansUtm);
    expect(cleEpingle({ lien: "https://a.fr/p?q=a%20b&utm_source=x", imageSha256: "abc" })).toBe(cleEpingle({ lien: "https://a.fr/p?q=a%20b", imageSha256: "abc" }));
  });
  it("« ? » final vide retiré", () => {
    expect(normaliserLienEpingle("https://a.fr/p?")).toBe("https://a.fr/p");
    expect(normaliserLienEpingle("https://a.fr/p?utm_source=x")).toBe("https://a.fr/p");
  });
});

describe("K1 · cleEpingle", () => {
  it("forme ep2- + 16 hexadécimaux, stable", () => {
    const cle = cleEpingle({ lien: "https://exemple.fr/p", imageSha256: "ABC" });
    expect(cle).toMatch(/^ep2-[0-9a-f]{16}$/);
    expect(cleEpingle({ lien: "https://exemple.fr/p", imageSha256: "ABC" })).toBe(cle);
  });
  it("lien normalisé (utm/ancre/barre finale/hôte majuscules) → même clé que le lien propre", () => {
    const propre = cleEpingle({ lien: "https://example.com/Chemin?a=1", imageSha256: "abc" });
    expect(cleEpingle({ lien: "https://EXAMPLE.com/Chemin/?utm_source=x&a=1#ancre", imageSha256: "ABC" })).toBe(propre);
  });
  it("même lien + image différente → clé différente ; même image + lien différent → clé différente", () => {
    expect(cleEpingle({ lien: "https://exemple.fr/p", imageSha256: "a" })).not.toBe(cleEpingle({ lien: "https://exemple.fr/p", imageSha256: "b" }));
    expect(cleEpingle({ lien: "https://exemple.fr/p", imageSha256: "a" })).not.toBe(cleEpingle({ lien: "https://exemple.fr/q", imageSha256: "a" }));
  });
});

describe("K1 · clesConnuesDuVisuel", () => {
  it("clé rangée + clé unique recalculée, sans doublon", () => {
    const unique = cleEpingle({ lien: "https://exemple.fr/p", imageSha256: "abc" });
    expect(clesConnuesDuVisuel({ epingle: { cle: "article-12-a", lien: "https://exemple.fr/p", image: { sha256: "abc" } } })).toEqual(["article-12-a", unique]);
    expect(clesConnuesDuVisuel({ epingle: { cle: unique, lien: "https://exemple.fr/p", image: { sha256: "abc" } } })).toEqual([unique]);
  });
  it("donnée mal formée → ignorée sans lever", () => {
    expect(clesConnuesDuVisuel({})).toEqual([]);
    expect(clesConnuesDuVisuel({ epingle: { cle: "" } })).toEqual([]);
    expect(clesConnuesDuVisuel({ epingle: { lien: "https://exemple.fr/p" } })).toEqual([]);
    expect(clesConnuesDuVisuel({ epingle: { lien: "https://exemple.fr/p", image: {} } })).toEqual([]);
    expect(clesConnuesDuVisuel({ epingle: { cle: "x", lien: "https://exemple.fr/p", image: { sha256: "" } } })).toEqual(["x"]);
  });
});

describe("K1 · analyserLot", () => {
  it("ancienne clé ep-… en base : même ligne → deja-la ; titre retouché (même lien + image) → deja-la", async () => {
    deposer(1);
    const e = { titre: "Titre 1", description: "Description 1", url: "https://axion-ia.com/page-1", tableau: "Idées", texteAlternatif: "Alt 1", contenuIA: false, image: "img1.png" };
    const ancienne = cleDeLEpingle(e);
    expect(ancienne).toMatch(/^ep-[0-9a-f]{16}$/);
    await enregistrerEpingleEnBase(e, ancienne);
    expect((await analyserLot(deps(), saisie(json(ligne(1))))).lignes[0].statut).toBe("deja-la");
    expect((await analyserLot(deps(), saisie(json(ligne(1, { titre: "Titre retouché" }))))).lignes[0].statut).toBe("deja-la");
  });

  it("clé fournie en base : même lien + image, sans clé ou avec une autre clé → deja-la", async () => {
    deposer(1);
    await enregistrerEpingleEnBase(ligne(1), "article-12-a");
    expect((await analyserLot(deps(), saisie(json(ligne(1))))).lignes[0].statut).toBe("deja-la");
    expect((await analyserLot(deps(), saisie(json(ligne(1, { cle: "autre-cle" }))))).lignes[0].statut).toBe("deja-la");
  });

  it("même image + lien différent → refus « même image » (inchangé)", async () => {
    deposer(1); deposer(2, { sha: String(1).padStart(64, "0") });
    await importerLot(deps(), saisie(json(ligne(1))));
    const r = await analyserLot(deps(), saisie(json(ligne(2))));
    expect(r.lignes[0].statut).toBe("refusee");
    expect(r.lignes[0].raisons.join()).toContain("même image");
  });

  it("deux lignes du même fichier, même lien + image, titres différents → 2e « même clé qu'une ligne précédente »", async () => {
    deposer(1); deposer(2, { sha: String(1).padStart(64, "0") });
    const r = await analyserLot(deps(), saisie(json(ligne(1), ligne(2, { url: ligne(1).url, titre: "Titre autre" }))));
    expect(r.lignes[0].statut).toBe("pret");
    expect(r.lignes[1].statut).toBe("refusee");
    expect(r.lignes[1].raisons.join()).toContain("même clé qu'une ligne précédente du fichier");
  });

  it("nouvelle épingle : id « vis_ » + cleEpingle, epingle.cle = clé unique ; réimport immédiat → 0 créée, toutes deja-la", async () => {
    deposer(1);
    const attendue = cleEpingle({ lien: ligne(1).url, imageSha256: images["img1.png"].sha256 });
    expect((await importerLot(deps(), saisie(json(ligne(1))))).crees).toBe(1);
    const visuels = await depots().visuels.lister((v) => v.famille === "epingle");
    expect(visuels).toHaveLength(1);
    expect(visuels[0].id).toBe(`vis_${attendue}`);
    expect(visuels[0].epingle?.cle).toBe(attendue);
    expect(await importerLot(deps(), saisie(json(ligne(1))))).toMatchObject({ crees: 0, dejaLa: 1 });
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(1);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(1);
  });

  it("même tableau : lien avec et sans barre finale → 2e ligne refusée « même lien et même tableau »", async () => {
    deposer(1); deposer(2, { sha: String(2).padStart(64, "0") });
    const r = await analyserLot(deps(), saisie(json(
      ligne(1, { url: "https://axion-ia.com/blog/x/" }),
      ligne(2, { url: "https://axion-ia.com/blog/x" }),
    )));
    expect(r.lignes[0].statut).toBe("pret");
    expect(r.lignes[1].statut).toBe("refusee");
    expect(r.lignes[1].raisons.join()).toContain("même lien et même tableau");
  });

  it("réimport d'une épingle dont le visuel est à la corbeille → rien n'est écrasé, ligne « déjà là »", async () => {
    deposer(1);
    expect((await importerLot(deps(), saisie(json(ligne(1))))).crees).toBe(1);
    const cle = cleEpingle({ lien: ligne(1).url, imageSha256: images["img1.png"].sha256 });
    const visuelId = idVisuelEpingle(cle);
    const creneauId = idCreneauEpingle(cle);
    await depots().visuels.modifier(visuelId, { corbeilleLe: "2098-12-02T00:00:00.000Z" });
    const visuelCorbeille = (await depots().visuels.obtenir(visuelId))!;
    const creneauAvant = (await depots().creneauxEditoriaux.obtenir(creneauId))!;
    expect(visuelCorbeille.corbeilleLe).toBe("2098-12-02T00:00:00.000Z");

    const r = await importerLot(deps(), saisie(json(ligne(1))));
    expect(r).toMatchObject({ crees: 0, dejaLa: 1 });
    expect(await depots().visuels.obtenir(visuelId)).toEqual(visuelCorbeille);
    expect(await depots().creneauxEditoriaux.obtenir(creneauId)).toEqual(creneauAvant);
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(1);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(1);
  });

  it("donnée en base mal formée (epingle sans image, sha256 absent) → ignorée sans lever", async () => {
    deposer(1);
    const m = "2098-12-01T08:00:00.000Z";
    await depots().visuels.enregistrer({
      id: "vis_sans_image", famille: "epingle", titre: "Sans image", entree: { type: "session" }, statut: "a_valider", modeTexte: "import", reseaux: ["pinterest"],
      versionSpec: 1, coutCentimes: 0, creeLe: m, modifieLe: m,
      epingle: { titre: "Sans image", lien: "https://axion-ia.com/casse", texteAlternatif: "Alt", contenuIA: false, cle: "casse", image: undefined },
    } as never);
    await depots().visuels.enregistrer({
      id: "vis_sans_sha", famille: "epingle", titre: "Sans sha", entree: { type: "session" }, statut: "a_valider", modeTexte: "import", reseaux: ["pinterest"],
      versionSpec: 1, coutCentimes: 0, creeLe: m, modifieLe: m,
      epingle: { titre: "Sans sha", lien: "https://axion-ia.com/casse-2", texteAlternatif: "Alt", contenuIA: false, cle: "casse2", image: { cle: "x", largeur: 1000, hauteur: 1500, mime: "image/png", sha256: undefined, taille: 4000 } },
    } as never);
    const r = await analyserLot(deps(), saisie(json(ligne(1))));
    expect(r.ok).toBe(true);
    expect(r.lignes[0].statut).toBe("pret");
  });
});
