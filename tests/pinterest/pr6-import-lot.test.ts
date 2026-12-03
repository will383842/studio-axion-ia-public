/**
 * Pinterest, PR 6 : import en lot d'épingles, créneaux, « Valider ce lot ». Dépôts en mémoire, faux stockage, AUCUN client Zernio.
 * Données fictives (exemple.fr / axion-ia.com côté lien du site par défaut).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import { creerFauxClientZernio } from "../zernio/aides/faux-zernio";
import { lireLotEpingles } from "@/domaine/epingles/format-lot";
import { lireEnteteImage, raisonsImageEpingle } from "@/domaine/epingles/image";
import { alterner, planifierEpingles } from "@/domaine/epingles/planification";
import type { CanalPublication } from "@/fournisseurs/types";
import type { Visuel } from "@/domaine/visuels/visuel";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

const { reinitialiserDepots, depots, appliquerLot } = await import("@/donnees/memoire");
const { analyserLot, importerLot, resumeLot, validerLot, idVisuelEpingle, idCreneauEpingle, cleEpingle } = await import("@/services/epingles/import-lot");
const { validerParLeFondateur } = await import("@/components/visuels/BoutonProgrammerVisuel");
const pub = await import("@/services/publications");
const { listerCarrousels } = await import("@/visuels/services/vues");
const { sousVerrou } = await import("@/services/_commun");

/* --- Images factices : en-têtes PNG / JPEG / WebP --- */
function png(l: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, l);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
function jpeg(l: number, h: number): Uint8Array {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, l >> 8, l & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0, 0, 0]);
}
function webpVP8X(l: number, h: number): Uint8Array {
  const b = new Uint8Array(40);
  b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0, 0, 0, 0, 0]);
  const w = l - 1, hh = h - 1;
  b.set([w & 255, (w >> 8) & 255, (w >> 16) & 255, hh & 255, (hh >> 8) & 255, (hh >> 16) & 255], 24);
  return b;
}

describe("PR 6 · image : type réel et dimensions", () => {
  it("PNG 1000 × 1500 acceptée ; 1080 × 1350 refusée ; trop étroite refusée ; fichier non image refusé", () => {
    expect(raisonsImageEpingle(lireEnteteImage(png(1000, 1500)), 5000)).toEqual([]);
    expect(raisonsImageEpingle(lireEnteteImage(png(1080, 1350)), 5000).join()).toContain("2:3");
    expect(raisonsImageEpingle(lireEnteteImage(png(600, 900)), 5000).join()).toContain("1 000");
    expect(raisonsImageEpingle(lireEnteteImage(new Uint8Array([1, 2, 3])), 5)).toHaveLength(1);
    expect(raisonsImageEpingle(lireEnteteImage(png(1000, 1500)), 21 * 1024 * 1024).join()).toContain("20 Mo");
  });
  it("JPEG et WebP lus ; le type vient des octets, pas de l'extension", () => {
    expect(lireEnteteImage(jpeg(1000, 1500))).toEqual({ mime: "image/jpeg", largeur: 1000, hauteur: 1500 });
    expect(lireEnteteImage(webpVP8X(1000, 1500))).toEqual({ mime: "image/webp", largeur: 1000, hauteur: 1500 });
    expect(lireEnteteImage(png(1000, 1500))?.mime).toBe("image/png"); // même si le fichier s'appelle .jpg
  });
});

describe("PR 6 · format du lot", () => {
  const ligne = (p: Record<string, unknown> = {}) => ({ titre: "Titre", description: "Desc", url: "https://exemple.fr/p", tableau: "Idées", texteAlternatif: "Alt", contenuIA: false, image: "a.png", ...p });
  const lot = (...l: unknown[]) => JSON.stringify({ version: 1, epingles: l });
  it("une ligne fausse est refusée avec sa raison, les autres passent", () => {
    const r = lireLotEpingles(lot(ligne(), ligne({ contenuIA: undefined }), ligne({ url: "https://autre.fr/p" }), ligne({ image: "https://x.fr/a.png" }), ligne({ texteAlternatif: "a".repeat(501) })), "exemple.fr");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.lignes.map((l) => l.erreurs.length > 0)).toEqual([false, true, true, true, true]);
  });
  it("fichier de mauvaise forme : aucune ligne lue", () => {
    for (const brut of ["pas du json", "[]", JSON.stringify({ version: 2, epingles: [] }), JSON.stringify({ version: 1, epingles: [] })]) expect(lireLotEpingles(brut, "exemple.fr").ok).toBe(false);
    expect(lireLotEpingles(lot(...Array.from({ length: 501 }, () => ligne())), "exemple.fr").ok).toBe(false);
  });
  it("premierCommentaire : espaces de bord et multiples normalisés", () => {
    const r = lireLotEpingles(lot(ligne({ premierCommentaire: "  Nouveau   commentaire  " })), "exemple.fr");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.lignes[0].epingle?.premierCommentaire).toBe("Nouveau commentaire");
  });
  it("premierCommentaire : 2000 signes acceptés, 2001 refusés", () => {
    const r = lireLotEpingles(lot(ligne({ premierCommentaire: "a".repeat(2000) }), ligne({ premierCommentaire: "a".repeat(2001) })), "exemple.fr");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lignes[0].erreurs).toEqual([]);
      expect(r.lignes[1].erreurs).toContain("premier commentaire : 2000 signes au plus");
    }
  });
  it("premierCommentaire refusé : prix, mot interdit, valeur non-chaîne", () => {
    const montant = "Offre à 12" + " " + "€";
    const motInterdit = ["cert", "ifié"].join("");
    const r = lireLotEpingles(lot(
      ligne({ premierCommentaire: montant }),
      ligne({ premierCommentaire: `Un ${motInterdit} par nos soins` }),
      ligne({ premierCommentaire: 123 }),
    ), "exemple.fr");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lignes[0].erreurs).toContain("premier commentaire : prix interdit");
      expect(r.lignes[1].erreurs).toContain("premier commentaire : mot interdit");
      expect(r.lignes[2].erreurs.length).toBeGreaterThan(0);
    }
  });
});

describe("PR 6 · planification", () => {
  const eps = (n: number) => Array.from({ length: n }, (_, i) => ({ cle: `e${i}`, tableau: i % 2 ? "B" : "A" }));
  const base = { jourDepart: "2026-12-10", heures: ["08:30", "12:30", "17:30", "21:00"], maintenant: Date.parse("2026-12-01T08:00:00Z") };
  it("10 épingles, 4 heures → J ×4, J+1 ×4, J+2 ×2", () => {
    const p = planifierEpingles({ ...base, epingles: eps(10) }).planning;
    const parJour = p.reduce<Record<string, number>>((a, x) => ({ ...a, [x.jour]: (a[x.jour] ?? 0) + 1 }), {});
    expect(parJour).toEqual({ "2026-12-10": 4, "2026-12-11": 4, "2026-12-12": 2 });
  });
  it("créneau occupé sauté ; jour exclu sauté", () => {
    const p = planifierEpingles({ ...base, epingles: eps(5), occupes: [{ jour: "2026-12-10", heure: "12:30" }], joursExclus: ["2026-12-11"] }).planning;
    expect(p.map((x) => `${x.jour} ${x.heure}`)).toEqual(["2026-12-10 08:30", "2026-12-10 17:30", "2026-12-10 21:00", "2026-12-12 08:30", "2026-12-12 12:30"]);
  });
  it("jamais à moins de 3 h de maintenant", () => {
    const p = planifierEpingles({ ...base, jourDepart: "2026-12-01", maintenant: Date.parse("2026-12-01T10:00:00Z"), epingles: eps(2) }).planning;
    expect(p[0].instant >= "2026-12-01T13:00:00Z").toBe(true); // 12:30 Paris = 11:30Z : trop proche
  });
  it("changements d'heure : dernier dimanche de mars et d'octobre (Paris)", () => {
    const mars = planifierEpingles({ ...base, jourDepart: "2027-03-28", maintenant: Date.parse("2027-03-01T00:00:00Z"), epingles: eps(2), heures: ["08:30"] }).planning;
    expect(mars.map((x) => x.instant)).toEqual(["2027-03-28T06:30:00.000Z", "2027-03-29T06:30:00.000Z"]); // 28/03/2027 : passage à l'heure d'été à 2 h
    const oct = planifierEpingles({ ...base, jourDepart: "2026-10-24", maintenant: Date.parse("2026-10-01T00:00:00Z"), epingles: eps(2), heures: ["08:30"] }).planning;
    expect(oct.map((x) => x.instant)).toEqual(["2026-10-24T06:30:00.000Z", "2026-10-25T07:30:00.000Z"]);
  });
  it("alternance des tableaux", () => {
    expect(alterner([{ tableau: "A", n: 1 }, { tableau: "A", n: 2 }, { tableau: "B", n: 3 }, { tableau: "B", n: 4 }]).map((x) => x.n)).toEqual([1, 3, 2, 4]);
  });
});

/* --- Service, avec les dépôts en mémoire --- */
const COMPTE = "compte-pin";
const CANAUX: CanalPublication[] = [
  { id: `${COMPTE}:pin:111`, organisationId: "zernio", nom: "Compte · Idées", service: "pinterest", genre: "tableau", deconnecte: false },
  { id: `${COMPTE}:pin:333`, organisationId: "zernio", nom: "Compte · Guides", service: "pinterest", genre: "tableau", deconnecte: false },
];
let images: Record<string, { cle: string; debut: Uint8Array; taille: number; sha256: string }>;
let echecApplication = false;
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
    appliquerLot: async (lot: Parameters<typeof appliquerLot>[0]) => { if (echecApplication) throw new Error("panne"); return appliquerLot(lot); },
    verrou: sousVerrou,
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}

/** Simule une épingle « à valider » déjà en base, sous la forme écrite par `importerLot` (visuel + créneau lié), avec une clé stable. */
async function enregistrerEnBase(e: { titre: string; description: string; url: string; texteAlternatif: string; contenuIA: boolean; image: string }, cle: string, premierCommentaire = "", compteCible = `${COMPTE}:pin:111`) {
  const img = images[e.image];
  const entete = lireEnteteImage(img.debut)!;
  const maintenant = "2098-12-01T08:00:00.000Z";
  const visuelId = idVisuelEpingle(cle);
  await depots().visuels.enregistrer({
    id: visuelId, famille: "epingle", titre: e.titre, entree: { type: "session" }, statut: "a_valider", modeTexte: "import", reseaux: ["pinterest"],
    versionSpec: 1, coutCentimes: 0, creeLe: maintenant, modifieLe: maintenant,
    epingle: { titre: e.titre, lien: e.url, texteAlternatif: e.texteAlternatif, contenuIA: e.contenuIA, cle, image: { cle: img.cle, largeur: entete.largeur, hauteur: entete.hauteur, mime: entete.mime, sha256: img.sha256, taille: img.taille } },
  });
  await depots().creneauxEditoriaux.enregistrer({
    id: idCreneauEpingle(cle), jourVise: "2099-01-05", heuresParReseau: { pinterest: "2099-01-05T08:30:00.000Z" }, compteCible, visuelId,
    textes: { pinterest: { texte: e.description, premierCommentaire } }, statut: "a_valider", decalages: 0, origine: "vous",
  });
}

beforeEach(() => {
  reinitialiserDepots();
  images = {};
  echecApplication = false;
  vi.stubGlobal("fetch", () => Promise.reject(new Error("aucun appel réel dans ce test")));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("PR 6 · import puis « Valider ce lot »", () => {
  it("avant validation : 2 créneaux « à valider », 2 visuels « à valider », aucune publication, aucun appel", async () => {
    deposer(1); deposer(2);
    const faux = creerFauxClientZernio();
    const r = await importerLot(deps(), saisie(json(ligne(1), ligne(2))));
    expect(r).toMatchObject({ crees: 2, dejaLa: 0, refusees: 0, enAttente: 0 });
    const cs = await depots().creneauxEditoriaux.lister();
    expect(cs).toHaveLength(2);
    expect(cs.every((c) => c.statut === "a_valider" && c.origine === "vous" && c.compteCible === `${COMPTE}:pin:111` && c.textes?.pinterest?.premierCommentaire === "")).toBe(true);
    const vs = await depots().visuels.lister((v) => v.famille === "epingle");
    expect(vs.every((v) => v.statut === "a_valider" && v.modeTexte === "import" && v.coutCentimes === 0 && v.reseaux?.[0] === "pinterest")).toBe(true);
    expect(vs.map((v) => v.epingle?.contenuIA).sort()).toEqual([false, true]);
    expect(await depots().publications.lister((p) => p.reseau === "pinterest")).toHaveLength(0);
    expect(faux.faux.appels).toHaveLength(0);
  });
  it("resumeLot donne le nombre d'épingles et la première et la dernière date du lot", async () => {
    deposer(1); deposer(2);
    const r = await importerLot(deps(), saisie(json(ligne(1), ligne(2))));
    const resume = await resumeLot(deps(), r.creneauIds);
    const jours = (await depots().creneauxEditoriaux.lister()).map((c) => c.jourVise).sort();
    expect(resume).toEqual({ nombre: 2, premier: jours[0], dernier: jours[1] });
  });
  it("« Valider ce lot » : 2 publications Pinterest au calendrier, créneaux et visuels « programme », aucun appel Zernio", async () => {
    deposer(1); deposer(2);
    const faux = creerFauxClientZernio();
    const r = await importerLot(deps(), saisie(json(ligne(1), ligne(2))));
    const v = await validerLot(deps(), r.creneauIds, validerParLeFondateur);
    expect(v).toMatchObject({ valides: 2, ignores: 0, erreurs: [] });
    expect((await depots().creneauxEditoriaux.lister()).every((c) => c.statut === "programme" && !!c.valideeLe)).toBe(true);
    expect((await depots().visuels.lister((x) => x.famille === "epingle")).every((x) => x.statut === "programme")).toBe(true);
    const jours = await pub.listerCalendrier("2099-01-01T00:00:00Z", "2099-02-01T00:00:00Z");
    expect(jours.flatMap((j) => j.publications).filter((p) => p.reseau === "pinterest")).toHaveLength(2);
    const manuelles = await depots().publications.lister((p) => p.reseau === "pinterest");
    expect(manuelles.every((p) => p.via === "manuel" && p.statut === "programmee")).toBe(true);
    expect(faux.faux.appels).toHaveLength(0);
    // Rejouer la validation ne refait rien.
    expect(await validerLot(deps(), r.creneauIds, validerParLeFondateur)).toMatchObject({ valides: 0, ignores: 2 });
  });
  it("réimport d'un lot « à valider » : la ligne « déjà là » est mise à jour (titre, textes, lien, contenu IA), image et date inchangées, id renvoyé", async () => {
    deposer(1);
    const cle = "cle-fixe";
    await enregistrerEnBase(ligne(1), cle);
    const d = deps();
    const horloge = "2098-12-02T08:00:00.000Z";
    d.maintenant = () => horloge;
    const avantVisuel = (await depots().visuels.lister((v) => v.famille === "epingle"))[0];
    const avantCreneau = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle(cle)))!;
    const r2 = await importerLot(d, saisie(json(ligne(1, {
      cle, titre: "Titre corrigé", description: "Description corrigée", texteAlternatif: "Alt corrigé",
      contenuIA: true, url: "https://axion-ia.com/page-1-corrigee",
    }))));
    expect(r2).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, creneauIds: [avantCreneau.id] });
    expect(r2.rapport.lignes[0].statut).toBe("mise-a-jour");
    const visuel = (await depots().visuels.obtenir(avantVisuel.id))!;
    expect(visuel).toMatchObject({ id: avantVisuel.id, titre: "Titre corrigé", statut: "a_valider", creeLe: avantVisuel.creeLe, modifieLe: "2098-12-02T08:00:00.000Z" });
    expect(visuel.epingle).toMatchObject({ titre: "Titre corrigé", texteAlternatif: "Alt corrigé", lien: "https://axion-ia.com/page-1-corrigee", contenuIA: true, cle: "cle-fixe" });
    expect(visuel.epingle?.image).toEqual(avantVisuel.epingle?.image); // image, largeur et empreinte inchangées
    const creneau = (await depots().creneauxEditoriaux.obtenir(avantCreneau.id))!;
    expect(creneau).toMatchObject({ id: avantCreneau.id, jourVise: avantCreneau.jourVise, heuresParReseau: avantCreneau.heuresParReseau, compteCible: avantCreneau.compteCible, statut: "a_valider" });
    expect(creneau.textes?.pinterest).toEqual({ texte: "Description corrigée", premierCommentaire: "" });
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(1);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(1);
  });
  it("réimport d'une épingle qui a déjà un premier commentaire : fourni dans le nouveau fichier, il remplace l'ancien", async () => {
    deposer(1);
    const cle = "cle-fixe";
    await enregistrerEnBase(ligne(1), cle, "Ancien premier commentaire");
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r2 = await importerLot(d, saisie(json(ligne(1, { cle, premierCommentaire: "Nouveau premier commentaire" }))));
    expect(r2).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0 });
    expect(r2.rapport.lignes[0].statut).toBe("mise-a-jour");
    const creneau = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle(cle)))!;
    expect(creneau.textes?.pinterest?.premierCommentaire).toBe("Nouveau premier commentaire");
  });
  it("réimport d'une épingle qui a déjà un premier commentaire : absent du nouveau fichier, l'ancien est conservé", async () => {
    deposer(1);
    const cle = "cle-fixe";
    await enregistrerEnBase(ligne(1), cle, "Ancien premier commentaire");
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r2 = await importerLot(d, saisie(json(ligne(1, { cle, titre: "Titre corrigé" }))));
    expect(r2).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0 });
    expect(r2.rapport.lignes[0].statut).toBe("mise-a-jour");
    const creneau = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle(cle)))!;
    expect(creneau.textes?.pinterest?.texte).toBe(ligne(1).description);
    expect(creneau.textes?.pinterest?.premierCommentaire).toBe("Ancien premier commentaire");
  });
  it("réimport : premierCommentaire vide dans le nouveau fichier, l'ancien est conservé", async () => {
    deposer(1);
    const cle = "cle-fixe";
    await enregistrerEnBase(ligne(1), cle, "Ancien premier commentaire");
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r2 = await importerLot(d, saisie(json(ligne(1, { cle, premierCommentaire: "" }))));
    expect(r2).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0 });
    expect(r2.rapport.lignes[0].statut).toBe("mise-a-jour");
    const creneau = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle(cle)))!;
    expect(creneau.textes?.pinterest?.premierCommentaire).toBe("Ancien premier commentaire");
  });
  it("import neuf d'une épingle avec un premier commentaire : il est enregistré", async () => {
    deposer(1);
    const r = await importerLot(deps(), saisie(json(ligne(1, { premierCommentaire: "Premier commentaire neuf" }))));
    expect(r).toMatchObject({ crees: 1, dejaLa: 0, refusees: 0 });
    const creneau = (await depots().creneauxEditoriaux.lister())[0];
    expect(creneau.textes?.pinterest?.premierCommentaire).toBe("Premier commentaire neuf");
  });
  it("refus de toucher un « validé » : la ligne reste « déjà là », rien n'est modifié", async () => {
    deposer(1);
    const r1 = await importerLot(deps(), saisie(json(ligne(1, { cle: "cle-fixe" }))));
    const visuelAvant = (await depots().visuels.lister((v) => v.famille === "epingle"))[0];
    const creneauAvant = (await depots().creneauxEditoriaux.obtenir(r1.creneauIds[0]))!;
    await depots().visuels.enregistrer({ ...visuelAvant, statut: "valide" });
    await depots().creneauxEditoriaux.enregistrer({ ...creneauAvant, statut: "valide" });
    const r2 = await importerLot(deps(), saisie(json(ligne(1, { cle: "cle-fixe", titre: "Titre corrigé", description: "Description corrigée", contenuIA: true }))));
    expect(r2).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 1, creneauIds: [] });
    expect(r2.rapport.lignes[0].statut).toBe("deja-la");
    const visuel = (await depots().visuels.obtenir(visuelAvant.id))!;
    expect(visuel).toMatchObject({ statut: "valide", titre: visuelAvant.titre });
    expect(visuel.epingle?.titre).toBe(visuelAvant.epingle?.titre);
    expect((await depots().creneauxEditoriaux.obtenir(creneauAvant.id))?.textes?.pinterest?.texte).toBe(creneauAvant.textes?.pinterest?.texte);
  });
  it("réimport avec URL en collision avec une autre épingle : refusé, rien n'est écrit", async () => {
    deposer(1); deposer(2);
    await enregistrerEnBase(ligne(1), "cle-a");
    await enregistrerEnBase(ligne(2), "cle-b");
    const avantCreneau = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle("cle-a")))!;
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { cle: "cle-a", titre: "Titre corrigé", url: ligne(2).url }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 0, refusees: 1 });
    expect(r.creneauIds).toEqual([]);
    expect(r.rapport.lignes[0].statut).toBe("refusee");
    expect(r.rapport.lignes[0].raisons).toEqual(["même lien et même tableau déjà programmés"]);
    const visuel = (await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!;
    expect(visuel.epingle?.lien).toBe(ligne(1).url); // rien écrit : lien et titre inchangés
    expect(visuel.titre).toBe(ligne(1).titre);
    expect(visuel.modifieLe).toBe("2098-12-01T08:00:00.000Z");
    const creneau = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle("cle-a")))!;
    expect(creneau).toEqual(avantCreneau); // rien écrit : textes, jour et heures inchangés
  });
  it("réimport avec son propre lien inchangé : mise à jour acceptée", async () => {
    deposer(1);
    await enregistrerEnBase(ligne(1), "cle-a");
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { cle: "cle-a", titre: "Titre corrigé" }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("mise-a-jour");
    const visuel = (await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!;
    expect(visuel.epingle?.lien).toBe(ligne(1).url);
    expect(visuel.titre).toBe("Titre corrigé");
  });
  it("réimport vers un lien équivalent (hôte/utm/barre finale) déjà pris : refusé", async () => {
    deposer(1); deposer(2);
    await enregistrerEnBase(ligne(1), "cle-a");
    await enregistrerEnBase(ligne(2), "cle-b");
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { cle: "cle-a", url: "https://AXION-IA.com/page-2/?utm_source=x#ancre" }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 0, refusees: 1 });
    expect(r.rapport.lignes[0].statut).toBe("refusee");
    expect(r.rapport.lignes[0].raisons).toEqual(["même lien et même tableau déjà programmés"]);
    expect((await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!.epingle?.lien).toBe(ligne(1).url);
  });
  it("réimport vers un lien déjà pris dans un AUTRE tableau : mise à jour acceptée", async () => {
    deposer(1); deposer(2);
    await enregistrerEnBase(ligne(1), "cle-a");
    await enregistrerEnBase(ligne(2), "cle-b", "", `${COMPTE}:pin:333`); // Guides, autre tableau
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { cle: "cle-a", titre: "Titre corrigé", url: ligne(2).url }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("mise-a-jour");
    const visuel = (await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!;
    expect(visuel.epingle?.lien).toBe(ligne(2).url);
    expect(visuel.titre).toBe("Titre corrigé");
  });
  it("collision au sein du même lot : seule la ligne en collision est refusée, les suivantes sont traitées", async () => {
    deposer(1); deposer(3);
    await enregistrerEnBase(ligne(1), "cle-a");
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    // Ligne 1 : mise à jour de cle-a vers le lien de la ligne 2 (nouvelle épingle du lot) → collision au sein du lot.
    const r = await importerLot(d, saisie(json(
      ligne(1, { cle: "cle-a", titre: "Titre corrigé", url: ligne(3).url }),
      ligne(3),
    )));
    expect(r).toMatchObject({ crees: 1, misesAJour: 0, dejaLa: 0, refusees: 1 });
    expect(r.rapport.lignes[0].statut).toBe("refusee");
    expect(r.rapport.lignes[0].raisons).toEqual(["même lien et même tableau déjà programmés"]);
    const visuelA = (await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!;
    expect(visuelA.epingle?.lien).toBe(ligne(1).url); // rien écrit sur la ligne refusée
    expect(visuelA.titre).toBe(ligne(1).titre);
    // La ligne suivante est bien créée : pas de double écriture du couple, pas d'arrêt du lot.
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(2);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(2);
  });
  it("même épingle deux fois dans le lot, lien inchangé : les deux lignes mises à jour (pas de collision avec soi-même)", async () => {
    deposer(1);
    await enregistrerEnBase(ligne(1), "cle-a");
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(
      ligne(1, { cle: "cle-a", titre: "Titre corrigé" }),
      ligne(1, { cle: "cle-a", titre: "Titre corrigé" }),
    )));
    expect(r).toMatchObject({ crees: 0, misesAJour: 2, dejaLa: 0, refusees: 0 });
    expect(r.rapport.lignes.map((l) => l.statut)).toEqual(["mise-a-jour", "mise-a-jour"]);
    expect((await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!.titre).toBe("Titre corrigé");
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(1);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(1);
  });
  it("lien pris par une épingle à la corbeille : mise à jour acceptée", async () => {
    deposer(1); deposer(2);
    await enregistrerEnBase(ligne(1), "cle-a");
    await enregistrerEnBase(ligne(2), "cle-b");
    await depots().visuels.modifier(idVisuelEpingle("cle-b"), { corbeilleLe: "2098-12-02T00:00:00.000Z" });
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { cle: "cle-a", titre: "Titre corrigé", url: ligne(2).url }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("mise-a-jour");
    const visuel = (await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!;
    expect(visuel.epingle?.lien).toBe(ligne(2).url);
    expect(visuel.titre).toBe("Titre corrigé");
  });
  it("créneau « archive » en base : le couple de A reste occupé, B qui l'adopte est refusée", async () => {
    deposer(1); deposer(2);
    await enregistrerEnBase(ligne(1), "cle-a");
    await enregistrerEnBase(ligne(2), "cle-b");
    await depots().creneauxEditoriaux.modifier(idCreneauEpingle("cle-a"), { statut: "archive" });
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    // L'ancien `obtenir` retrouvait le créneau archivé de A : son couple lien + tableau reste donc occupé, et B qui
    // l'adopte (A est présente « déjà là » dans le même lot) est refusée.
    const r = await importerLot(d, saisie(json(
      ligne(1, { cle: "cle-a" }),
      ligne(2, { cle: "cle-b", titre: "Titre corrigé", url: ligne(1).url }),
    )));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 1, refusees: 1 });
    expect(r.rapport.lignes.map((l) => l.statut)).toEqual(["deja-la", "refusee"]);
    expect(r.rapport.lignes[1].raisons).toEqual(["même lien et même tableau déjà programmés"]);
    // A et son créneau archivé restent intacts.
    const visuelA = (await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!;
    expect(visuelA.titre).toBe(ligne(1).titre);
    expect(visuelA.epingle?.lien).toBe(ligne(1).url);
    const creneauA = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle("cle-a")))!;
    expect(creneauA.statut).toBe("archive");
    // B n'a pas été écrite non plus.
    const visuelB = (await depots().visuels.obtenir(idVisuelEpingle("cle-b")))!;
    expect(visuelB.titre).toBe(ligne(2).titre);
    expect(visuelB.epingle?.lien).toBe(ligne(2).url);
    expect((await depots().creneauxEditoriaux.obtenir(idCreneauEpingle("cle-b")))?.textes?.pinterest?.texte).toBe(ligne(2).description);
  });
  it("visuel non-épingle (carrousel) portant l'id de l'épingle : la ligne est « déjà là », le carrousel n'est pas modifié", async () => {
    deposer(1);
    // La clé d'une ligne neuve se calcule sur le lien et l'empreinte de l'image : c'est celle que l'import cherchera.
    const cle = cleEpingle({ lien: ligne(1).url, imageSha256: images["img1.png"].sha256 });
    const carrousel: Visuel = {
      id: idVisuelEpingle(cle), famille: "carrousel", titre: "Carrousel existant", entree: { type: "sujet", sujet: "Un sujet" },
      statut: "valide", modeTexte: "simulation", versionSpec: 1, coutCentimes: 0,
      creeLe: "2098-12-01T08:00:00.000Z", modifieLe: "2098-12-01T08:00:00.000Z",
    };
    await depots().visuels.enregistrer(carrousel);
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { titre: "Titre corrigé" }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 1, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("deja-la");
    // Le carrousel garde son id : il n'est ni écrasé ni complété par l'épingle.
    expect(await depots().visuels.obtenir(idVisuelEpingle(cle))).toEqual(carrousel);
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(0);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("seul le créneau existe (visuel absent) : la ligne reste « déjà là », rien n'est écrit", async () => {
    deposer(1);
    // La clé d'une ligne neuve se calcule sur le lien et l'empreinte de l'image : c'est celle que l'import cherchera.
    const cle = cleEpingle({ lien: ligne(1).url, imageSha256: images["img1.png"].sha256 });
    await depots().creneauxEditoriaux.enregistrer({
      id: idCreneauEpingle(cle), jourVise: "2099-01-05", heuresParReseau: { pinterest: "2099-01-05T08:30:00.000Z" },
      compteCible: `${COMPTE}:pin:111`, visuelId: idVisuelEpingle(cle),
      textes: { pinterest: { texte: ligne(1).description, premierCommentaire: "" } }, statut: "a_valider", decalages: 0, origine: "vous",
    });
    const creneau = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle(cle)))!;
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { titre: "Titre corrigé" }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 1, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("deja-la");
    expect(await depots().visuels.lister()).toHaveLength(0);
    expect(await depots().creneauxEditoriaux.obtenir(idCreneauEpingle(cle))).toEqual(creneau);
  });
  it("seul le visuel existe (créneau absent) : la ligne reste « déjà là », rien n'est écrit", async () => {
    deposer(1);
    const cle = "cle-a";
    await enregistrerEnBase(ligne(1), cle);
    await depots().creneauxEditoriaux.supprimer(idCreneauEpingle(cle));
    const visuel = (await depots().visuels.obtenir(idVisuelEpingle(cle)))!;
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { cle, titre: "Titre corrigé" }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 1, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("deja-la");
    expect(await depots().visuels.obtenir(idVisuelEpingle(cle))).toEqual(visuel);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("créneau archivé d'une épingle ABSENTE du lot : il ne bloque pas B qui adopte son lien et son tableau (mise à jour acceptée)", async () => {
    deposer(1); deposer(2);
    await enregistrerEnBase(ligne(1), "cle-a");
    await enregistrerEnBase(ligne(2), "cle-b");
    await depots().creneauxEditoriaux.modifier(idCreneauEpingle("cle-a"), { statut: "archive" });
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    // A (et son créneau archivé) n'est PAS dans le lot : son couple lien + tableau n'occupe donc rien.
    const r = await importerLot(d, saisie(json(ligne(2, { cle: "cle-b", titre: "Titre corrigé", url: ligne(1).url }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, refusees: 0 });
    expect(r.rapport.lignes.map((l) => l.statut)).toEqual(["mise-a-jour"]);
    const visuelB = (await depots().visuels.obtenir(idVisuelEpingle("cle-b")))!;
    expect(visuelB.titre).toBe("Titre corrigé");
    expect(visuelB.epingle?.lien).toBe(ligne(1).url);
    // A, absente du lot, reste intacte et son créneau reste archivé.
    const visuelA = (await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!;
    expect(visuelA.titre).toBe(ligne(1).titre);
    expect(visuelA.epingle?.lien).toBe(ligne(1).url);
    expect((await depots().creneauxEditoriaux.obtenir(idCreneauEpingle("cle-a")))?.statut).toBe("archive");
  });
  it("visuel en corbeille + créneau archivé : réimport de la même ligne → déjà là, aucune écriture, créneau toujours archivé", async () => {
    deposer(1);
    expect((await importerLot(deps(), saisie(json(ligne(1))))).crees).toBe(1);
    const visuelAvant = (await depots().visuels.lister((v) => v.famille === "epingle"))[0];
    const creneauAvant = (await depots().creneauxEditoriaux.lister())[0];
    await depots().visuels.modifier(visuelAvant.id, { corbeilleLe: "2098-12-02T08:00:00.000Z" });
    await depots().creneauxEditoriaux.modifier(creneauAvant.id, { statut: "archive" });
    const visuelCorbeille = (await depots().visuels.obtenir(visuelAvant.id))!;
    const creneauArchive = (await depots().creneauxEditoriaux.obtenir(creneauAvant.id))!;
    const d = deps();
    d.maintenant = () => "2098-12-03T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 1, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("deja-la");
    // Aucune écriture : le visuel reste à la corbeille et le créneau archivé, à l'octet près.
    const visuel = (await depots().visuels.obtenir(visuelAvant.id))!;
    expect(visuel).toEqual(visuelCorbeille);
    expect(visuel.corbeilleLe).toBe("2098-12-02T08:00:00.000Z");
    expect(visuel.titre).toBe(ligne(1).titre);
    const creneau = (await depots().creneauxEditoriaux.obtenir(creneauAvant.id))!;
    expect(creneau).toEqual(creneauArchive);
    expect(creneau.statut).toBe("archive");
  });
  it("créneau au statut « programme » ou « valide » : son visuel est apparié par l'index (lien + tableau occupés)", async () => {
    for (const statut of ["programme", "valide"] as const) {
      reinitialiserDepots();
      images = {};
      deposer(1); deposer(2);
      await enregistrerEnBase(ligne(1), "cle-a");
      await enregistrerEnBase(ligne(2), "cle-b");
      await depots().creneauxEditoriaux.modifier(idCreneauEpingle("cle-a"), { statut });
      const d = deps();
      d.maintenant = () => "2098-12-02T08:00:00.000Z";
      // B adopte le lien de A dans le même tableau : le couple de A est dans l'index, donc B est refusée.
      const r = await importerLot(d, saisie(json(ligne(2, { cle: "cle-b", titre: "Titre corrigé", url: ligne(1).url }))));
      expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 0, refusees: 1 });
      expect(r.rapport.lignes[0].raisons).toEqual(["même lien et même tableau déjà programmés"]);
      // A et B restent intactes : rien n'est écrit pour la ligne refusée.
      expect((await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!.epingle?.lien).toBe(ligne(1).url);
      expect((await depots().visuels.obtenir(idVisuelEpingle("cle-b")))!.epingle?.lien).toBe(ligne(2).url);
    }
  });
  it("visuel à la corbeille sans créneau : l'index ne casse pas et ne l'apparie à personne", async () => {
    deposer(1); deposer(2);
    await enregistrerEnBase(ligne(1), "cle-a");
    await enregistrerEnBase(ligne(2), "cle-b");
    // A : à la corbeille et sans créneau → absente des deux listes qui composent l'index.
    await depots().creneauxEditoriaux.supprimer(idCreneauEpingle("cle-a"));
    await depots().visuels.modifier(idVisuelEpingle("cle-a"), { corbeilleLe: "2098-12-02T00:00:00.000Z" });
    const visuelA = (await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!;
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    // B adopte le lien de A : accepté, A n'occupant pas le couple.
    const r = await importerLot(d, saisie(json(ligne(2, { cle: "cle-b", titre: "Titre corrigé", url: ligne(1).url }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("mise-a-jour");
    const visuelB = (await depots().visuels.obtenir(idVisuelEpingle("cle-b")))!;
    expect(visuelB.titre).toBe("Titre corrigé");
    expect(visuelB.epingle?.lien).toBe(ligne(1).url);
    expect(await depots().visuels.obtenir(idVisuelEpingle("cle-a"))).toEqual(visuelA); // A intacte
    expect(await depots().creneauxEditoriaux.obtenir(idCreneauEpingle("cle-a"))).toBeNull();
  });
  it("créneau archivé sans visuel : l'index ne casse pas et ne bloque rien", async () => {
    deposer(1);
    await enregistrerEnBase(ligne(1), "cle-a");
    // Créneau archivé orphelin : son visuel n'existe pas.
    await depots().creneauxEditoriaux.enregistrer({
      id: "cre-orphelin", jourVise: "2099-01-05", heuresParReseau: { pinterest: "2099-01-05T12:30:00.000Z" },
      compteCible: `${COMPTE}:pin:111`, visuelId: idVisuelEpingle("cle-fantome"),
      textes: { pinterest: { texte: "Orphelin", premierCommentaire: "" } }, statut: "archive", decalages: 0, origine: "vous",
    });
    const orphelin = (await depots().creneauxEditoriaux.obtenir("cre-orphelin"))!;
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    // A est réimportée : mise à jour normale, le créneau orphelin ne fait rien échouer.
    const r = await importerLot(d, saisie(json(ligne(1, { cle: "cle-a", titre: "Titre corrigé" }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("mise-a-jour");
    expect((await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!.titre).toBe("Titre corrigé");
    expect(await depots().creneauxEditoriaux.obtenir("cre-orphelin")).toEqual(orphelin); // intact
  });
  it("deux créneaux non archivés sur le même visuel : le couple retenu est celui du premier de la liste", async () => {
    deposer(1); deposer(2); deposer(3);
    await enregistrerEnBase(ligne(1), "cle-a"); // premier créneau de A : Idées (111)
    // Second créneau du MÊME visuel A, dans un autre tableau (333), inséré après : il ne doit pas être retenu.
    await depots().creneauxEditoriaux.enregistrer({
      id: "cre-a-2", jourVise: "2099-01-05", heuresParReseau: { pinterest: "2099-01-05T12:30:00.000Z" },
      compteCible: `${COMPTE}:pin:333`, visuelId: idVisuelEpingle("cle-a"),
      textes: { pinterest: { texte: "Autre", premierCommentaire: "" } }, statut: "a_valider", decalages: 0, origine: "vous",
    });
    await enregistrerEnBase(ligne(2), "cle-b", "", `${COMPTE}:pin:333`);
    await enregistrerEnBase(ligne(3), "cle-c", "", `${COMPTE}:pin:111`);
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    // B (couple A · Guides) est acceptée ; C (couple A · Idées) est refusée : c'est le PREMIER créneau de A qui compte.
    const r = await importerLot(d, saisie(json(
      ligne(2, { cle: "cle-b", titre: "Titre corrigé", url: ligne(1).url }),
      ligne(3, { cle: "cle-c", titre: "Titre corrigé", url: ligne(1).url }),
    )));
    expect(r).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, refusees: 1 });
    expect(r.rapport.lignes.map((l) => l.statut)).toEqual(["mise-a-jour", "refusee"]);
    expect(r.rapport.lignes[1].raisons).toEqual(["même lien et même tableau déjà programmés"]);
    const visuelB = (await depots().visuels.obtenir(idVisuelEpingle("cle-b")))!;
    expect(visuelB.epingle?.lien).toBe(ligne(1).url);
    expect(visuelB.titre).toBe("Titre corrigé");
    const visuelC = (await depots().visuels.obtenir(idVisuelEpingle("cle-c")))!;
    expect(visuelC.epingle?.lien).toBe(ligne(3).url);
    expect(visuelC.titre).toBe(ligne(3).titre);
  });
  it("réimport après un vrai importerLot : titre modifié → mise à jour, sans refus ni doublon", async () => {
    deposer(1);
    const r1 = await importerLot(deps(), saisie(json(ligne(1))));
    expect(r1).toMatchObject({ crees: 1, refusees: 0, enAttente: 0 });
    const visuelAvant = (await depots().visuels.lister((v) => v.famille === "epingle"))[0];
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r2 = await importerLot(d, saisie(json(ligne(1, { titre: "Titre modifié" }))));
    expect(r2).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, refusees: 0 });
    expect(r2.rapport.lignes[0].statut).toBe("mise-a-jour");
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(1);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(1);
    const visuel = (await depots().visuels.obtenir(visuelAvant.id))!;
    expect(visuel.titre).toBe("Titre modifié");
  });
  it("lot mixte : une neuve et une déjà là → 1 créée, 1 mise à jour", async () => {
    deposer(1); deposer(2);
    await enregistrerEnBase(ligne(1), "cle-a");
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { cle: "cle-a", titre: "Titre corrigé" }), ligne(2))));
    expect(r).toMatchObject({ crees: 1, misesAJour: 1, dejaLa: 0, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("mise-a-jour");
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(2);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(2);
  });
  it("visuel en corbeille : non mis à jour, la ligne reste « déjà là »", async () => {
    deposer(1);
    expect((await importerLot(deps(), saisie(json(ligne(1))))).crees).toBe(1);
    const visuelAvant = (await depots().visuels.lister((v) => v.famille === "epingle"))[0];
    await depots().visuels.modifier(visuelAvant.id, { corbeilleLe: "2098-12-02T08:00:00.000Z" });
    const visuelCorbeille = (await depots().visuels.obtenir(visuelAvant.id))!;
    const d = deps();
    d.maintenant = () => "2098-12-03T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { titre: "Titre corrigé" }))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 1, refusees: 0 });
    expect(r.rapport.lignes[0].statut).toBe("deja-la");
    const visuel = (await depots().visuels.obtenir(visuelAvant.id))!;
    expect(visuel).toEqual(visuelCorbeille); // rien n'est écrasé
    expect(visuel.titre).toBe(ligne(1).titre);
    expect(visuel.corbeilleLe).toBe("2098-12-02T08:00:00.000Z");
  });
  it("raison exacte « mise à jour » sur une ligne mise à jour", async () => {
    deposer(1);
    await enregistrerEnBase(ligne(1), "cle-a");
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1, { cle: "cle-a", titre: "Titre corrigé" }))));
    expect(r.rapport.lignes[0].statut).toBe("mise-a-jour");
    expect(r.rapport.lignes[0].raisons).toEqual(["mise à jour"]);
  });
  it("idempotence : même fichier deux fois → 2 créés puis 0 créé, 2 mises à jour sans autre effet", async () => {
    deposer(1); deposer(2);
    const j = json(ligne(1), ligne(2));
    const r1 = await importerLot(deps(), saisie(j));
    expect(r1.crees).toBe(2);
    const avant = (await depots().visuels.lister((v) => v.famille === "epingle")).map((v) => ({ id: v.id, titre: v.titre, image: v.epingle?.image })).sort((a, b) => a.id.localeCompare(b.id));
    expect(await importerLot(deps(), saisie(j))).toMatchObject({ crees: 0, misesAJour: 2, dejaLa: 0, creneauIds: r1.creneauIds });
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(2);
    const apres = (await depots().visuels.lister((v) => v.famille === "epingle")).map((v) => ({ id: v.id, titre: v.titre, image: v.epingle?.image })).sort((a, b) => a.id.localeCompare(b.id));
    expect(apres).toEqual(avant);
  });
  it("anti-répétition : même image sous une autre clé refusée ; même lien + tableau refusé", async () => {
    deposer(1); deposer(2, { sha: String(1).padStart(64, "0") }); deposer(3);
    await importerLot(deps(), saisie(json(ligne(1))));
    const r = await analyserLot(deps(), saisie(json(ligne(2, { cle: "autre" }), ligne(3, { url: ligne(1).url, cle: "encore" }))));
    expect(r.lignes.map((l) => l.statut)).toEqual(["refusee", "refusee"]);
    expect(r.lignes[0].raisons.join()).toContain("même image");
    expect(r.lignes[1].raisons.join()).toContain("même lien");
  });
  it("tableau inconnu ou non public refusé, les autres passent ; image 1080 × 1350 refusée ; image manquante « en attente », jamais créée", async () => {
    deposer(1); deposer(2, { octets: png(1080, 1350) }); deposer(3);
    const r = await importerLot(deps(), saisie(json(ligne(1), ligne(2), ligne(3, { tableau: "Secret" }), ligne(4))));
    expect(r).toMatchObject({ crees: 1, refusees: 2, enAttente: 1 });
    expect(r.rapport.imagesAttendues).toEqual(["img4.png"]);
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(1);
  });
  it("format du fichier faux : rien n'est écrit", async () => {
    const r = await importerLot(deps(), saisie("pas du json"));
    expect(r.rapport.ok).toBe(false);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("appliquerLot qui échoue : aucun visuel ni créneau", async () => {
    deposer(1); deposer(2);
    echecApplication = true;
    await expect(importerLot(deps(), saisie(json(ligne(1), ligne(2))))).rejects.toThrow("panne");
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(0);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("créneau occupé du même compte sauté ; alternance des tableaux", async () => {
    deposer(1); deposer(2); deposer(3);
    await importerLot(deps(), saisie(json(ligne(1)), { heures: ["08:30"], jourDepart: "2099-01-05" }));
    const r = await analyserLot(deps(), saisie(json(ligne(2, { tableau: "Guides" }), ligne(3, { tableau: "Guides" })), { heures: ["08:30"], jourDepart: "2099-01-05" }));
    expect(r.lignes.map((l) => l.placement?.jour)).toEqual(["2099-01-06", "2099-01-07"]);
  });
  it("écran Carrousels : aucune épingle listée", async () => {
    deposer(1);
    await importerLot(deps(), saisie(json(ligne(1))));
    const liste = await listerCarrousels("tous", { depot: depots().visuels as never, urlLecture: async (c: string) => c, urlTelechargement: async (c: string) => c, allume: async () => true, maintenant: () => "2098-12-01T08:00:00.000Z" } as never);
    expect(liste).toEqual([]);
  });
  it("visuel à la corbeille et créneau supprimé : réimport de la MÊME ligne → « déjà là », visuel intact à la corbeille", async () => {
    deposer(1);
    expect((await importerLot(deps(), saisie(json(ligne(1))))).crees).toBe(1);
    const visuelAvant = (await depots().visuels.lister((v) => v.famille === "epingle"))[0];
    const creneauAvant = (await depots().creneauxEditoriaux.lister())[0];
    // Le créneau est supprimé et le visuel part à la corbeille : le visuel reste pourtant en base, avec son id.
    await depots().creneauxEditoriaux.supprimer(creneauAvant.id);
    await depots().visuels.modifier(visuelAvant.id, { corbeilleLe: "2098-12-02T08:00:00.000Z" });
    const visuelCorbeille = (await depots().visuels.obtenir(visuelAvant.id))!;
    const d = deps();
    d.maintenant = () => "2098-12-03T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 1, refusees: 0, creneauIds: [] });
    expect(r.rapport.lignes[0].statut).toBe("deja-la");
    // Le visuel à la corbeille est bien retrouvé par son id : rien n'est écrit, aucun doublon n'est créé.
    const visuel = (await depots().visuels.obtenir(visuelAvant.id))!;
    expect(visuel).toEqual(visuelCorbeille);
    expect(visuel.corbeilleLe).toBe("2098-12-02T08:00:00.000Z");
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(1);
    expect(await depots().creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("créneau canonique archivé sans visuel : réimport de la MÊME ligne → « déjà là », aucune écriture, créneau toujours archivé", async () => {
    deposer(1);
    // La clé d'une ligne neuve se calcule sur le lien et l'empreinte de l'image : c'est celle que l'import cherchera.
    const cle = cleEpingle({ lien: ligne(1).url, imageSha256: images["img1.png"].sha256 });
    await enregistrerEnBase(ligne(1), cle);
    await depots().visuels.supprimer(idVisuelEpingle(cle)); // le visuel disparaît, son créneau canonique reste
    await depots().creneauxEditoriaux.modifier(idCreneauEpingle(cle), { statut: "archive" });
    const creneauArchive = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle(cle)))!;
    const d = deps();
    d.maintenant = () => "2098-12-02T08:00:00.000Z";
    const r = await importerLot(d, saisie(json(ligne(1))));
    expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 1, refusees: 0, creneauIds: [] });
    expect(r.rapport.lignes[0].statut).toBe("deja-la");
    // Le visuel n'est pas recréé et le créneau archivé n'est pas touché.
    expect(await depots().visuels.lister()).toHaveLength(0);
    const creneau = (await depots().creneauxEditoriaux.obtenir(idCreneauEpingle(cle)))!;
    expect(creneau).toEqual(creneauArchive);
    expect(creneau.statut).toBe("archive");
  });
  it("créneau sans visuelId : l'import d'un lot normal ne casse pas et ne le rattache à aucun visuel", async () => {
    deposer(1); deposer(2);
    // Créneau orphelin : ni visuel, ni vidéo, aucun visuelId.
    await depots().creneauxEditoriaux.enregistrer({
      id: "cre-sans-visuel", jourVise: "2099-01-05", heuresParReseau: { pinterest: "2099-01-05T12:30:00.000Z" },
      compteCible: `${COMPTE}:pin:111`, textes: { pinterest: { texte: "Sans visuel", premierCommentaire: "" } },
      statut: "a_valider", decalages: 0, origine: "vous",
    });
    const orphelin = (await depots().creneauxEditoriaux.obtenir("cre-sans-visuel"))!;
    const r = await importerLot(deps(), saisie(json(ligne(1), ligne(2))));
    expect(r).toMatchObject({ crees: 2, misesAJour: 0, dejaLa: 0, refusees: 0, enAttente: 0 });
    expect(r.creneauIds).toHaveLength(2);
    expect(r.creneauIds).not.toContain("cre-sans-visuel");
    // Le créneau sans visuelId est intact : il n'est rattaché à aucun visuel, et les visuels créés ont leurs propres créneaux.
    const creneau = (await depots().creneauxEditoriaux.obtenir("cre-sans-visuel"))!;
    expect(creneau).toEqual(orphelin);
    expect(creneau.visuelId).toBeUndefined();
    const creneaux = await depots().creneauxEditoriaux.lister();
    expect(creneaux).toHaveLength(3);
    expect(creneaux.filter((c) => c.id !== "cre-sans-visuel").every((c) => !!c.visuelId)).toBe(true);
    expect(await depots().visuels.lister((v) => v.famille === "epingle")).toHaveLength(2);
  });
  it("créneau archivé puis créneau actif sur le même visuel : le couple retenu est celui du créneau actif", async () => {
    for (const tableau of ["333", "111"] as const) {
      reinitialiserDepots();
      images = {};
      deposer(1); deposer(2);
      // A : d'abord un créneau archivé dans le tableau 111 (Idées), PUIS un créneau actif dans le tableau 333 (Guides).
      await enregistrerEnBase(ligne(1), "cle-a");
      await depots().creneauxEditoriaux.modifier(idCreneauEpingle("cle-a"), { statut: "archive" });
      await depots().creneauxEditoriaux.enregistrer({
        id: "cre-a-333", jourVise: "2099-01-05", heuresParReseau: { pinterest: "2099-01-05T12:30:00.000Z" },
        compteCible: `${COMPTE}:pin:333`, visuelId: idVisuelEpingle("cle-a"),
        textes: { pinterest: { texte: "Autre", premierCommentaire: "" } }, statut: "a_valider", decalages: 0, origine: "vous",
      });
      await enregistrerEnBase(ligne(2), "cle-b", "", `${COMPTE}:pin:${tableau}`);
      const d = deps();
      d.maintenant = () => "2098-12-02T08:00:00.000Z";
      // B adopte le lien de A : seul le créneau ACTIF de A occupe son couple, l'archivé ne compte pas.
      const r = await importerLot(d, saisie(json(ligne(2, { cle: "cle-b", titre: "Titre corrigé", url: ligne(1).url }))));
      if (tableau === "333") {
        expect(r).toMatchObject({ crees: 0, misesAJour: 0, dejaLa: 0, refusees: 1 });
        expect(r.rapport.lignes[0].raisons).toEqual(["même lien et même tableau déjà programmés"]);
        // Rien n'est écrit pour la ligne refusée : B garde son titre et son lien.
        const visuelB = (await depots().visuels.obtenir(idVisuelEpingle("cle-b")))!;
        expect(visuelB.titre).toBe(ligne(2).titre);
        expect(visuelB.epingle?.lien).toBe(ligne(2).url);
      } else {
        expect(r).toMatchObject({ crees: 0, misesAJour: 1, dejaLa: 0, refusees: 0 });
        expect(r.rapport.lignes[0].statut).toBe("mise-a-jour");
        const visuelB = (await depots().visuels.obtenir(idVisuelEpingle("cle-b")))!;
        expect(visuelB.titre).toBe("Titre corrigé");
        expect(visuelB.epingle?.lien).toBe(ligne(1).url);
        // A et ses deux créneaux restent intacts.
        expect((await depots().visuels.obtenir(idVisuelEpingle("cle-a")))!.epingle?.lien).toBe(ligne(1).url);
        expect((await depots().creneauxEditoriaux.obtenir(idCreneauEpingle("cle-a")))?.statut).toBe("archive");
        expect((await depots().creneauxEditoriaux.obtenir("cre-a-333"))?.statut).toBe("a_valider");
      }
    }
  });
});

describe("St-3 · crochets de l'import et de la validation (rien n'est envoyé d'ici)", () => {
  const avecDeclaration = (...l: unknown[]) => JSON.stringify({ version: 1, surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune", epingles: l });
  it("la déclaration du lot est gardée pour chaque visuel créé ; sans déclaration, rien n'est gardé", async () => {
    deposer(1); deposer(2);
    const gardees: Array<[string, unknown]> = [];
    const d = { ...deps(), declarerSite: async (id: string, decl: unknown) => void gardees.push([id, decl]) };
    await importerLot(d, saisie(avecDeclaration(ligne(1), ligne(2))));
    expect(gardees).toHaveLength(2);
    expect(gardees[0]![1]).toEqual({ surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" });
    gardees.length = 0;
    deposer(3);
    await importerLot(d, saisie(json(ligne(3))));
    expect(gardees).toHaveLength(0);
  });
  it("« Valider ce lot » appelle le crochet pour chaque épingle validée, après la programmation ; une panne du crochet ne casse pas la validation", async () => {
    deposer(1); deposer(2);
    const r = await importerLot(deps(), saisie(json(ligne(1), ligne(2))));
    const vus: string[] = [];
    const v = await validerLot({ ...deps(), apresValidation: async (id: string) => { vus.push(id); if (vus.length === 1) throw new Error("panne du site"); } }, r.creneauIds, validerParLeFondateur);
    expect(v).toMatchObject({ valides: 2, erreurs: [] });
    expect(vus).toHaveLength(2);
    expect((await depots().visuels.obtenir(vus[0]!))?.statut).toBe("programme");
  });
});
