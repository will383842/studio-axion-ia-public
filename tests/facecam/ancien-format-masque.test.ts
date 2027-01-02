/**
 * Fiche A-14b : masquer l'ancien format animé. Réglage réel (`formats.masques`), dépôts mémoire, vraies pages.
 * Masqué : l'ancienne adresse de création mène à la face caméra ; les vidéos déjà faites restent ouvrables,
 * retouchables et téléchargeables. Liste vide ou illisible : rien ne change.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanFacecamAnimee } from "@/domaine/facecam-animee/plan";
import type { CommandeFabrication, MotHorodate, Travail, Video } from "@/domaine/types";
import type { OutilsChaineV4 } from "@/moteurs/montage-facecam-animee/chaine-v4";
import { mockHeaders, mockNavigation, Redirection } from "../helpers/next-mocks";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "essai" }) }));
// Le gabarit et le dépôt sont des écrans clients : seul compte ici ce que la page décide.
vi.mock("@/components/creation/GabaritCreation", () => ({ GabaritCreation: ({ entete }: { entete: { titre: string } }) => createElement("h1", null, entete.titre) }));

const { remplacantDuFormat, JAMAIS_MASQUES } = await import("@/domaine/formats-masques");
const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { ecrireParametre } = await import("@/services/_commun");
const { adresseReprise, adresseCreationFormat } = await import("@/formats");
const { listerFormatsAvecCompteurs } = await import("@/services/formats");
const { listerVideos } = await import("@/services/videos");
const { rechercher } = await import("@/services/recherche");
const { creerNotification, listerNotifications } = await import("@/services/notifications");
const { listerEntrees } = await import("@/services/calendrier");
const { telechargementsVideo } = await import("@/services/publications");
const { proposerModification } = await import("@/services/modifications");
const { default: PageAncienne } = await import("../../src/app/(studio)/face-camera-animee/page");
const { default: PageAssistant } = await import("../../src/app/(studio)/nouvelle/[format]/page");
const { default: PageVideo } = await import("../../src/app/(studio)/videos/[id]/page");

const { creerMoteurMontageFacecamAnimee } = await import("@/moteurs/montage-facecam-animee");
const { EnCoursChaineV4 } = await import("@/moteurs/montage-facecam-animee/chaine-v4");
const { deposerFacecamAnimeeAction } = await import("../../src/app/(studio)/face-camera-animee/actions");

const ANIMEE = "facecam-animee";
const masquer = (valeur: unknown = [ANIMEE]) => ecrireParametre("formats.masques", valeur);

beforeEach(() => {
  reinitialiserDepots();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

/** Vers où la page renvoie ; `null` : elle s'affiche. */
async function renvoi(page: () => Promise<unknown>): Promise<string | null> {
  try {
    await page();
    return null;
  } catch (e) {
    if (e instanceof Redirection) return e.vers;
    throw e;
  }
}
const html = async () => renderToStaticMarkup(await PageAncienne());
const assistant = (format: string) => () => PageAssistant({ params: Promise.resolve({ format }), searchParams: Promise.resolve({}) });
const fiche = (id: string) => PageVideo({ params: Promise.resolve({ id }) });

/** v-03 (vidéo d'exemple prête) devient une vidéo de l'ancien format, dans l'état voulu. */
async function videoAnimee(statut: Video["statut"] = "prete"): Promise<string> {
  const v = (await depots().videos.obtenir("v-03"))!;
  const version = (await depots().versions.obtenir(v.versionChoisieId!))!;
  await depots().videos.modifier(v.id, { formatId: ANIMEE, statut, estDemo: false, titre: "Prise animée repère" });
  await depots().versions.modifier(version.id, { commande: { ...version.commande, formatId: ANIMEE }, estDemo: false });
  return v.id;
}

describe("A-14b · remplacantDuFormat", () => {
  it("masqué et connu de la table : la face caméra ; sinon null", () => {
    expect(remplacantDuFormat(ANIMEE, [ANIMEE])).toBe("/nouvelle/facecam");
    expect(remplacantDuFormat(ANIMEE, [])).toBeNull();
    expect(remplacantDuFormat(ANIMEE, ["avocat"])).toBeNull();
    expect(remplacantDuFormat("avocat", ["avocat"])).toBeNull();
    expect(remplacantDuFormat("constructor", ["constructor"])).toBeNull();
  });
  it("le remplaçant ne peut pas être masqué à son tour", () => {
    expect(JAMAIS_MASQUES).toContain("facecam");
  });
});

describe("A-14b · l'ancienne adresse", () => {
  it("masqué : redirection vers /nouvelle/facecam, qui s'affiche", async () => {
    await masquer();
    expect(await renvoi(PageAncienne)).toBe("/nouvelle/facecam");
    expect(await renvoi(assistant("facecam"))).toBeNull();
  });
  it("par /nouvelle/facecam-animee : deux pas, sans boucle", async () => {
    await masquer();
    expect(await renvoi(assistant(ANIMEE))).toBe("/face-camera-animee");
    expect(await renvoi(PageAncienne)).toBe("/nouvelle/facecam");
    expect(await renvoi(assistant("facecam"))).toBeNull();
  });
  it.each([
    ["liste vide", []],
    ["illisible", "facecam-animee"],
    ["autre format masqué", ["avocat"]],
  ])("%s : page d'aujourd'hui, HTML identique", async (_nom, valeur) => {
    const reference = await html();
    expect(reference).toContain("Face caméra animée");
    await masquer(valeur);
    expect(await html()).toBe(reference);
  });
});

describe("A-14b · une seule entrée au menu", () => {
  const famille = async () => (await listerFormatsAvecCompteurs()).map((f) => f.id).filter((id) => id.startsWith("facecam"));
  it("aujourd'hui deux ; masqué : la face caméra seule", async () => {
    expect(await famille()).toEqual(expect.arrayContaining(["facecam", ANIMEE]));
    await masquer();
    expect(await famille()).toEqual(["facecam"]);
    expect(adresseCreationFormat({ id: "facecam" })).toBe("/nouvelle/facecam");
  });
});

describe("A-14b · les anciennes vidéos restent ouvertes, format masqué", () => {
  it.each(["prete", "echec", "en_fabrication"] as const)("vidéo animée « %s » : sa fiche s'ouvre, aucune redirection", async (statut) => {
    const id = await videoAnimee(statut);
    await masquer();
    expect(await renvoi(() => fiche(id))).toBeNull();
  });
  it("brouillon : comme aujourd'hui, on recommence (écran sans reprise), donc sur la face caméra", async () => {
    const id = await videoAnimee("brouillon");
    await masquer();
    expect(await renvoi(() => fiche(id))).toBe("/face-camera-animee");
    expect(adresseReprise(ANIMEE, id)).toBe("/face-camera-animee");
    expect(await renvoi(PageAncienne)).toBe("/nouvelle/facecam");
    expect((await depots().videos.obtenir(id))!.statut).toBe("brouillon");
  });
  it("lecteur, téléchargement, recherche, liste, calendrier et notification : identiques", async () => {
    const id = await videoAnimee();
    await depots().publications.enregistrer({ id: "pub-a14b", videoId: id, reseau: "linkedin", statut: "programmee", via: "manuel", date: "2027-01-15T09:00:00Z", texte: "t", creeLe: "2027-01-01T00:00:00Z", modifieLe: "2027-01-01T00:00:00Z" } as never);
    await creerNotification({ type: "video-prete", titre: "Vidéo prête", message: "Prête.", lien: `/videos/${id}` } as never);
    const lire = async () => ({
      telechargements: await telechargementsVideo(id),
      liste: (await listerVideos({ formatId: ANIMEE })).map((v) => v.id),
      recherche: await rechercher("Prise animée repère"),
      calendrier: await listerEntrees({ publications: depots().publications, creneaux: depots().creneauxEditoriaux, videos: depots().videos, visuels: depots().visuels } as never, "2027-01-01", "2027-01-31"),
      notifications: await listerNotifications(),
    });
    const avant = await lire();
    expect(avant.telechargements!.sorties.length).toBeGreaterThan(0);
    expect(avant.liste).toContain(id);
    expect(JSON.stringify(avant.recherche)).toContain(id);
    expect(avant.calendrier.map((e) => e.mediaId)).toContain(id);
    expect(avant.notifications.map((n) => n.lien)).toContain(`/videos/${id}`);
    await masquer();
    expect(await lire()).toEqual(avant);
    const page = JSON.stringify(await fiche(id));
    for (const s of avant.telechargements!.sorties) expect(page).toContain(s.url);
  });
  it("« Demander une modification » part", async () => {
    const id = await videoAnimee();
    await masquer();
    const p = await proposerModification(id, "Enlever le plan 2");
    expect(p.demande).toBe("Enlever le plan 2");
    expect((await depots().videos.obtenir(id))!.formatId).toBe(ANIMEE);
  });
});

/** Étape 4 de la fiche : ce qui est déjà lancé finit, et l'action de dépôt n'est pas fermée. */
describe("A-14b · format masqué : la fabrication finit et l'onglet ancien envoie", () => {
  it("une vidéo animée en cours de fabrication finit normalement (outils doubles)", async () => {
    let attentes = 2;
    const plan = JSON.parse(readFileSync(join(process.cwd(), "docs/facecam-animee-v4/repetition-generale/plan-realisateur.json"), "utf8")) as PlanFacecamAnimee;
    const brut = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/img7747-v2-montage-reel.json"), "utf8")) as { mots: MotHorodate[] };
    const script = /const SCRIPT =\s*"([^"]+)"/.exec(readFileSync(join(process.cwd(), "tests/facecam-reprise-cartes.test.ts"), "utf8"))![1];
    const outils: OutilsChaineV4 = {
      transcrire: async () => ({ mots: brut.mots, dureeSec: 130.732 }),
      plafondClaudeAtteint: async () => false,
      appelerRealisateur: async () => ({ ok: true, donnees: { cartes: [], fenetres: [], calques: [], zooms: [], motions: [], elementsV4: plan.elementsV4, motsForts: [] } }),
      rendre: async (d) => {
        if (attentes-- > 0) throw new EnCoursChaineV4("Le montage");
        return { cle: "studio/dev/facecam-animee/v/fa4.mp4", vignetteCle: "studio/dev/facecam-animee/v/fa4.jpg", dureeSec: d.plan.duree, taille: 1 };
      },
    };
    const moteur = creerMoteurMontageFacecamAnimee({ outils: async () => outils });
    const commande = { videoId: "v", formatId: ANIMEE, moteurId: "montage-facecam-animee", ratios: ["9:16"], briques: {}, distribution: [], entrees: { facecamAnimee: { priseCle: "studio/dev/entree/facecam-animee/f-1.mov", fichierId: "f-1", texteValide: script, accordEssaiReel: true } } } as unknown as CommandeFabrication;
    let travail: Travail = await moteur.lancer(commande, { travailId: "t-a14b", versionId: "ver-a14b", titre: "Essai" });
    travail = (await moteur.avancer(travail, commande)).travail;
    expect(travail.statut).toBe("en_cours");
    await masquer();
    let resultat;
    for (let k = 0; k < 12 && travail.statut !== "termine"; k++) {
      const r = await moteur.avancer(travail, commande);
      travail = r.travail;
      resultat = r.resultat;
      expect(travail.statut, travail.erreur?.detailTechnique).not.toBe("echec");
    }
    expect(travail.statut).toBe("termine");
    expect(resultat?.sorties).toHaveLength(1);
  });

  it("l'onglet resté ouvert sur l'ancien écran envoie encore sa prise", async () => {
    await masquer();
    const maintenant = "2027-01-01T00:00:00.000Z";
    await depots().fichiers.enregistrer({ id: "f-a14b", cleStockage: "studio/dev/entree/facecam-animee/f-a14b.mov", nom: "prise.mov", mime: "video/quicktime", taille: 1000, origine: "depot", statut: "pret", creeLe: maintenant, modifieLe: maintenant } as never);
    const r = await deposerFacecamAnimeeAction({ fichierId: "f-a14b", dureeSec: 30, accordEssai: true });
    expect(r).toMatchObject({ ok: true, donnees: { statut: "lancee" } });
  });
});
